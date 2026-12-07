// Synthetic workbook desktop verification. Generate fixtures with:
// EXCEL_FIXTURES=1 npx vitest run app/giao-dich/xuat-nhat-ky-excel-formulas.test.ts
// Then: node scripts/kiem-tra-excel-desktop.mjs <printed fixture directory>
// Opens read-only, never saves, disables macros/links, quits only its own Excel instance.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import ExcelJS from 'exceljs'

assert.equal(process.platform, 'win32', 'Requires desktop Excel on Windows')
assert.ok(process.argv[2], 'Pass the synthetic fixture directory printed by the generator')
const folder = path.resolve(process.argv[2])
const fixtures = ['all', 'filtered-sorted', 'empty'].map(name => ({
  name, path: path.join(folder, name + '.xlsx'),
  expected: JSON.parse(readFileSync(path.join(folder, name + '-expected.json'), 'utf8')),
}))
const workbook = new ExcelJS.Workbook()
await workbook.xlsx.readFile(fixtures[0].path)
const journal = workbook.getWorksheet('Nhật ký giao dịch')
assert.ok(journal)
assert.equal(workbook.getWorksheet('Tính toán toàn sổ'), undefined, 'Calculation sheet must no longer exist')
const technicalHeader = journal.getRow(1).values.findIndex(value => value === 'tamUngTuCq')
assert.ok(technicalHeader > 0)
const source = journal.getRow(2).getCell(technicalHeader).value
assert.ok(source && typeof source === 'object' && 'formula' in source)
const sourceAddress = /!([A-Z]+\d+)$/.exec(source.formula)?.[1]
assert.ok(sourceAddress, 'First synthetic advance must link to editable main-sheet source')
const sourceRow = /\d+$/.exec(sourceAddress)[0]
const color = workbook.worksheets[0].getCell(sourceAddress).fill
assert.ok(color.type === 'pattern' && color.fgColor?.argb)
const rgb = color.fgColor.argb.slice(-6)
const oleColor = parseInt(rgb.slice(0, 2), 16) + 256 * parseInt(rgb.slice(2, 4), 16) + 65536 * parseInt(rgb.slice(4, 6), 16)
const payload = Buffer.from(JSON.stringify({ fixtures, sourceAddress, sourceRow, oleColor, noteLabels: ['Trước:', 'Tác động:', 'Sau:'] })).toString('base64')
const script = `
$ErrorActionPreference='Stop'
$data=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')))
$excel=$null
try {
  $excel=New-Object -ComObject Excel.Application
  $excel.Visible=$false; $excel.DisplayAlerts=$false; $excel.AskToUpdateLinks=$false; $excel.AutomationSecurity=3
  foreach($fixture in $data.fixtures) {
    $wb=$excel.Workbooks.Open($fixture.path,0,$true)
    try {
      $excel.CalculateFullRebuild(); $sheet=$wb.Worksheets.Item(1); $checked=0
      foreach($row in $fixture.expected) { foreach($p in $row.values.PSObject.Properties) {
        $got=$sheet.Range($p.Name).Value2
        if($got -is [string] -and $got.StartsWith('#')) { throw ('Excel error '+$p.Name+': '+$got) }
        if([Math]::Abs([double]$got-[double]$p.Value) -gt 0.001) { throw ('Mismatch '+$p.Name+' expected '+$p.Value+' actual '+$got) }
        $checked++
      } }
      $notes=0; $formulas=0
      foreach($sh in $wb.Worksheets) { $notes+=$sh.Comments.Count
        foreach($note in $sh.Comments) { foreach($label in $data.noteLabels) { if(-not $note.Text().Contains($label)) { throw 'Incomplete impact note' } }; $note.Visible=$true; if(-not $note.Visible){throw 'Cannot open note'}; $note.Visible=$false }
        foreach($cell in $sh.UsedRange.Cells) {
        if($cell.HasFormula) { $formulas++; if($cell.Text -match '^#(REF!|VALUE!|DIV/0!|NAME\\?|NUM!|N/A|SPILL!|CALC!)') { throw ('Formula error at '+$cell.Address()) } }
      } }
      [Console]::WriteLine(('PASS Excel '+$fixture.name+' checked='+$checked+' formulas='+$formulas+' sheets='+$wb.Worksheets.Count+' comments='+$notes))
      if($fixture.name -eq 'all') {
        if([double]$sheet.Range($data.sourceAddress).Interior.Color -ne [double]$data.oleColor) { throw 'Impact fill color differs from workbook definition' }
        if($sheet.Hyperlinks.Count -lt 2) { throw 'Missing conference navigation links' }
        $inputCell=$sheet.Range($data.sourceAddress); $inputCell.Value2=[double]$inputCell.Value2+1000
        $excel.CalculateFullRebuild()
        foreach($row in $fixture.expected) { foreach($p in $row.values.PSObject.Properties) {
          $expected=[double]$p.Value
          if($p.Name -match '^(X|Y|Z|AA)[0-9]+$' -or $p.Name -eq ('J'+$data.sourceRow) -or $p.Name -eq $data.sourceAddress) { $expected+=1000 }
          $actual=[double]$sheet.Range($p.Name).Value2
          if([Math]::Abs($actual-$expected) -gt 0.001) { throw ('Source edit recalc mismatch '+$p.Name+' expected '+$expected+' actual '+$actual) }
        } }
        [Console]::WriteLine('PASS Excel source edit +1000 recalculates all four advance balances without changing direct-payment balance')
      }
    } finally { $wb.Close($false) }
  }
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
finally { if($excel) { $excel.Quit(); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($excel) } }
`
// stdin avoids Windows command-length limits with the expected-value payload.
const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
  input: script.replace(/\r?\n/g, '\r\n') + '\r\n', encoding: 'utf8', timeout: 180000,
})
if (result.stdout) process.stdout.write(result.stdout)
if (result.stderr) process.stderr.write(result.stderr)
if (result.error) throw result.error
assert.equal(result.status, 0, 'Desktop Excel verification failed')
assert.equal((result.stdout.match(/PASS Excel/g) ?? []).length, 4, 'Desktop verification did not finish all cases')
