import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CO_SO_TINH_PHI, HINH_THUC, NGUON_BU, TRANG_THAI, type GiaoDichTho, type GiaoDichTinh } from '@/lib/tai-chinh/kieu'
import { tinhToan } from '@/lib/tai-chinh/tinh-toan'
import { gomHoiNghi } from '@/lib/tai-chinh/gom-hoi-nghi'
import { COT_SO_DU, cacMauTacDong, coSoDuTruoc, mauArgb } from '@/lib/tai-chinh/tac-dong-nhat-ky'
import { COT_TINH, chuCot, diaChi, lienKetO, taoSoTinh } from './xuat-nhat-ky-excel-formulas'
import { cotNhatKy, resolveCotNhatKy, type TuyChonCot } from './cot-nhat-ky'
import { cotXuatNhatKy, taoWorkbookNhatKy } from './xuat-nhat-ky-excel'
import { taoWorkbookNhatKyServer, TEN_SHEET_NHAT_KY } from './xuat-nhat-ky-excel-server'

const params = { tyLePhiChung: 0.137, tyLeTheoNguoi: { person: 0.071 } }
function raw(i: number, fields: Partial<GiaoDichTho> = {}): GiaoDichTho {
  return {
    id: 'row-' + i, ngay: '2026-09-05', soThuTu: i, taoLuc: '2026-09-05T00:00:00Z', noiDung: 'Fixture ' + i,
    kyHieuHd: null, soHd: null, loaiHd: null, trangThaiHd: TRANG_THAI.HOP_LE,
    hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 123457, tienRuouBia: 12345,
    tamUngTuCq: 0, giaoTienChiThuy: 0, hoanUngTienMat: 0,
    nguoiDeNghiId: null, nguoiDeNghiTen: null, nguoiLayHdId: null, nguoiLayHdTen: null,
    phiLayHdGhiDe: null, coTinhPhi: true, trangThaiTtPhi: 'Chưa thanh toán', ghiChu: null,
    donViId: null, donViTen: null, hinhThucThanhToan: null, taiKhoanNhan: null,
    coHoaDon: false, coChuyenKhoan: false, ...fields,
  }
}
function fixtures() {
  const rows = [
    raw(0, { hinhThuc: HINH_THUC.TAM_UNG_THEM, tongTien: 0, tamUngTuCq: 2000000 }),
    raw(1, { hinhThuc: HINH_THUC.GIAO_CHI_THUY, tongTien: 0, giaoTienChiThuy: 25000 }),
    raw(2, { hinhThuc: HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY, tongTien: 0, duaTienCqTraThangChoChiThuy: 35000 }),
    raw(3, { hinhThuc: HINH_THUC.NOP_HOAN_CQ, tongTien: 0, hoanUngTienMat: 45000 }),
    raw(4, { hinhThuc: HINH_THUC.HOI_NGHI, coTinhPhi: false }),
  ]
  let i = rows.length
  for (const hinhThuc of [HINH_THUC.HOAN_TAM_UNG, HINH_THUC.CQ_TRA_THANG]) {
    for (const chiThucTe of [false, true]) for (const nguonBuChiThucTe of Object.values(NGUON_BU)) {
      for (const paid of [false, true]) for (const fund of [false, true]) {
        rows.push(raw(i++, { hinhThuc, chiThucTe, nguonBuChiThucTe,
          trangThaiTtPhi: paid ? TRANG_THAI.PHI_DA_TRA : 'Chưa thanh toán',
          hoiNghiNguonPhi: fund ? NGUON_BU.QUY_CHI_THUY : NGUON_BU.SO_DU,
          hoiNghiId: fund ? 'conference-a' : undefined, hoiNghiTen: fund ? 'Hội nghị A' : undefined,
          coSoTinhPhi: paid ? CO_SO_TINH_PHI.TIEN_DUOC_THANH_TOAN : CO_SO_TINH_PHI.TONG_TIEN,
          nguoiLayHdId: paid ? 'person' : null,
          tienDuocThanhToanGoc: paid ? 109876 : null, tienDuocThanhToan: paid ? 99999 : null,
          lamTronXuongHangNghin: paid,
        }))
      }
    }
  }
  rows.push(raw(i++, { phiLayHdGhiDe: 7654, chiThucTe: true, hoiNghiId: 'conference-b', hoiNghiTen: 'Hội nghị B' }))
  rows.push(raw(i++, { trangThaiHd: 'Không hợp lệ', hinhThuc: HINH_THUC.CQ_TRA_THANG, chiThucTe: true }))
  rows.push(raw(i++, { trangThaiHd: TRANG_THAI.CHO_HD }))
  rows.push(raw(i++, { coTinhPhi: false, tienDuocThanhToan: 93001, lamTronXuongHangNghin: true }))
  rows.push(raw(i++, { tienRuouBia: 200000, coTinhPhi: false }))
  rows.push(raw(i++, { hoiNghiId: 'conference-b', hoiNghiTen: 'Hội nghị B', hinhThuc: HINH_THUC.CQ_TRA_THANG }))
  return rows
}

// Recalculate the serialized formulas rather than trusting ExcelJS cached results.
// The tiny evaluator accepts only the generated arithmetic grammar, and detects cycles.
function evaluator(book: ExcelJS.Workbook) {
  const stack = new Set<string>()
  const cache = new Map<string, number>()
  function cell(sheetName: string, address: string): number {
    const key = sheetName + '!' + address
    if (cache.has(key)) return cache.get(key)!
    if (stack.has(key)) throw new Error('Circular reference: ' + key)
    stack.add(key)
    const value = book.getWorksheet(sheetName)!.getCell(address).value
    let result: number
    if (typeof value === 'number') result = value
    else if (value && typeof value === 'object' && 'formula' in value) {
      let formula = String(value.formula)
      formula = formula.replace(/SUMIF\('([^']+)'!([A-Z]+)(\d+):[A-Z]+(\d+),(\d+),'([^']+)'!([A-Z]+)\d+:[A-Z]+\d+\)/g,
        (_, groupSheet: string, groupCol: string, start: string, end: string, group: string, valueSheet: string, valueCol: string) => {
          let sum = 0
          for (let n = Number(start); n <= Number(end); n++) if (cell(groupSheet, groupCol + n) === Number(group)) sum += cell(valueSheet, valueCol + n)
          return String(sum)
        })
      formula = formula.replace(/SUM\(([A-Z]+)(\d+):[A-Z]+(\d+)\)/g, (_, col: string, start: string, end: string) => {
        let sum = 0
        for (let n = Number(start); n <= Number(end); n++) sum += cell(sheetName, col + n)
        return String(sum)
      })
      formula = formula.replace(/'((?:[^']|'')+)'!([A-Z]+[1-9][0-9]*)/g, (_, sheet: string, ref: string) => String(cell(sheet.replace(/''/g, "'"), ref)))
      formula = formula.replace(/\b([A-Z]+[1-9][0-9]*)\b/g, ref => String(cell(sheetName, ref)))
      formula = formula.replace(/MAX\(/g, 'max(').replace(/ROUNDDOWN\(/g, 'down(').replace(/ROUND\(/g, 'round(')
      if (!/^[0-9eE+\-*/().,\smaxdownru]+$/.test(formula)) throw new Error('Unexpected formula: ' + formula)
      result = Function('max', 'down', 'round', 'return ' + formula)(Math.max, (n: number) => Math.trunc(n), Math.round) as number
    } else throw new Error('Non-numeric dependency: ' + key)
    stack.delete(key)
    cache.set(key, result)
    return result
  }
  return cell
}
async function load(buffer: Buffer) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(buffer as unknown as Parameters<typeof book.xlsx.load>[0])
  return book
}
function children(rows: readonly GiaoDichTinh[]) {
  const result = new Map<string, GiaoDichTinh[]>()
  for (const r of rows) if (r.hoiNghiId) result.set(r.hoiNghiId, [...(result.get(r.hoiNghiId) ?? []), r])
  return result
}
const technical = (id: typeof COT_TINH[number], n: number) => chuCot(cotXuatNhatKy.length + 1 + COT_TINH.indexOf(id)) + n
const visible = (id: string, n: number, cols = cotXuatNhatKy) => diaChi(id, n, cols)

describe('real source-linked Excel business formulas', () => {
  it('recalculates all forms, fee bases/overrides/rates, paid fees, actual expenses, funding, rounding and legacy states exactly like tinhToan', async () => {
    const calculated = tinhToan(fixtures(), params)
    const buffer = await taoWorkbookNhatKyServer(calculated, new Map(), new Map(), calculated, params)
    const book = await load(buffer)
    const evaluate = evaluator(book)
    calculated.forEach((r, i) => COT_TINH.filter(id => id in r).forEach(id => {
      expect(evaluate(TEN_SHEET_NHAT_KY, visible(id, i + 2)), `${r.id} ${id}`).toBe(r[id as keyof GiaoDichTinh])
    }))
    const zip = await JSZip.loadAsync(buffer)
    expect(await zip.file('xl/workbook.xml')!.async('string')).toContain('fullCalcOnLoad="1"')
    expect(book.getWorksheet('Tính toán toàn sổ')).toBeUndefined()
    expect(book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(technical('tongTien', 1)).value).toBe('tongTien')
    expect(book.getWorksheet(TEN_SHEET_NHAT_KY)!.getColumn(cotXuatNhatKy.length + 2).hidden).toBe(true)
    expect(book.getWorksheet(TEN_SHEET_NHAT_KY)!.getRow(1).values).not.toContain('Trạng thái hóa đơn')
  })

  it('updates downstream balances when visible sources are edited (not snapshot deltas), including Nộp hoàn CQ', async () => {
    const data = fixtures()
    const calculated = tinhToan(data, params)
    const book = await load(await taoWorkbookNhatKyServer(calculated, new Map(), new Map(), calculated, params))
    book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('tamUngTuCq', 2)).value = 3000000
    book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('hoanUngTienMat', 5)).value = 55000
    book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('tongTien', 7)).value = 234567
    data[0].tamUngTuCq = 3000000
    data[3].hoanUngTienMat = 55000
    data[5].tongTien = 234567
    const expected = tinhToan(data, params)
    const evaluate = evaluator(book)
    expected.forEach((r, i) => [...COT_SO_DU, 'tongTien', 'hoanTamUng', 'cqTraThang', 'phiLayHd'].forEach(id => {
      expect(evaluate(TEN_SHEET_NHAT_KY, visible(id, i + 2)), `${r.id} ${id}`).toBe(r[id as keyof GiaoDichTinh])
    }))
  })

  it('keeps full history for filtered reverse-sorted selections and first visible row; omitted amounts remain linked in hidden history', async () => {
    const history = tinhToan(fixtures(), params)
    const selected = [history[40], history[3], history[0]]
    const book = await load(await taoWorkbookNhatKyServer(selected, new Map(), new Map(), history, params))
    const evaluate = evaluator(book)
    selected.forEach((r, i) => COT_SO_DU.forEach(id => expect(evaluate(TEN_SHEET_NHAT_KY, visible(id, i + 2))).toBe(r[id])))
    expect(book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('noiDung', 2)).value).toBe(selected[0].noiDung)
    book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(technical('giaoTienChiThuy', 3)).value = 35000
    expect(evaluator(book)(TEN_SHEET_NHAT_KY, visible('duDangCam', 2))).toBe(selected[0].duDangCam - 10000)
  })

  it('aggregates interleaved conferences, links to last chronological child balance, preserves notes/colors/attachments and source edits', async () => {
    const history = tinhToan(fixtures(), params)
    const grouped = gomHoiNghi(history).reverse()
    const con = children(history)
    const files = new Map([[history[5].id, [{ id: 'f', giaoDichId: history[5].id, loai: 'Hóa đơn', tenGoc: '=unsafe.pdf', mime: 'application/pdf', duongDan: '', zipPath: 'tep-dinh-kem/test.pdf', tonTai: true }]]])
    const book = await load(await taoWorkbookNhatKyServer(grouped, files, con, history, params))
    const evaluate = evaluator(book)
    grouped.forEach((r, i) => cotXuatNhatKy.filter(c => c.kieu === 'so').forEach(c => {
      expect(evaluate(TEN_SHEET_NHAT_KY, visible(c.id, i + 2)), `${r.id} ${c.id}`).toBe(r[c.id as keyof GiaoDichTinh])
      const impact = r.tacDong?.[c.id as keyof NonNullable<GiaoDichTinh['tacDong']>]
      const cell = book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible(c.id, i + 2))
      const colors = cacMauTacDong(impact)
      if (colors.length === 1) expect(cell.fill).toMatchObject({ fgColor: { argb: mauArgb(colors[0]) } })
      else if (colors.length > 1) {
        expect(cell.fill).toMatchObject({ type: 'gradient' })
        expect((cell.fill as ExcelJS.FillGradientAngle).stops.map(stop => stop.color.argb))
          .toEqual(colors.flatMap(color => [mauArgb(color), mauArgb(color)]))
      } else expect(cell.fill).not.toMatchObject({ fgColor: { argb: mauArgb(impact?.mau ?? '#000000') } })
      if (coSoDuTruoc(impact)) {
        expect(cell.note).toContain('Trước:')
        expect(cell.note).toContain('Tác động:')
        expect(cell.note).toContain('Sau:')
        for (const item of impact.khoan ?? []) expect(cell.note).toContain(`(${item.ten})`)
      } else expect(cell.note).toBeUndefined()
    }))
    const conferenceIndex = grouped.findIndex(r => r.gopHoiNghi?.hoiNghiId === 'conference-a')
    const link = book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('noiDung', conferenceIndex + 2)).value as ExcelJS.CellHyperlinkValue
    const name = link.hyperlink.match(/^#'([^']+)'!/)![1]
    const sheet = book.getWorksheet(name)!
    expect(sheet.getCell('A3').value).toMatchObject({ hyperlink: `#'${TEN_SHEET_NHAT_KY}'!A${conferenceIndex + 2}` })
    const cols = cotXuatNhatKy.filter(c => c.id !== 'hoiNghi')
    const firstChild = con.get('conference-a')![0]
    con.get('conference-a')!.forEach((child, i) => cols.filter(c => c.kieu === 'so').forEach(c => {
      expect(evaluate(name, diaChi(c.id, i + 5, cols)), `${child.id} ${c.id}`).toBe(child[c.id as keyof GiaoDichTinh])
    }))
    const totalRow = con.get('conference-a')!.length + 5
    for (const c of cols.filter(c => c.kieu === 'so' && c.congDon)) {
      expect(evaluate(name, diaChi(c.id, totalRow, cols))).toBe(con.get('conference-a')!.reduce((sum, child) => sum + Number(child[c.id as keyof GiaoDichTinh]), 0))
    }
    for (const id of COT_SO_DU) expect(sheet.getCell(diaChi(id, totalRow, cols)).value).toBe('')
    sheet.getCell(diaChi('tongTien', 5, cols)).value = firstChild.tongTien + 10000
    expect(evaluator(book)(name, diaChi('tongTien', totalRow, cols))).toBe(grouped[conferenceIndex].tongTien + 10000)
    expect(evaluator(book)(TEN_SHEET_NHAT_KY, visible('tongTien', conferenceIndex + 2))).toBe(grouped[conferenceIndex].tongTien + 10000)
  })

  it('supports first/empty rows and does not inject formulas from text', async () => {
    for (const prefix of ['=', '+', '-', '@']) {
      const rows = tinhToan([raw(0, { noiDung: prefix + 'SUM(A1:A2)', nguoiLayHdTen: prefix + 'bad', phiLayHdGhiDe: 0 })], params)
      const book = await load(await taoWorkbookNhatKyServer(rows, new Map(), new Map(), rows, params))
      expect(book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(visible('noiDung', 2)).type).toBe(ExcelJS.ValueType.String)
      expect(evaluator(book)(TEN_SHEET_NHAT_KY, visible('duThucTe', 2))).toBe(rows[0].duThucTe)
    }
    const empty = await load(await taoWorkbookNhatKyServer([], new Map()))
    expect(empty.getWorksheet(TEN_SHEET_NHAT_KY)!.rowCount).toBe(1)
    expect(empty.getWorksheet('Tính toán toàn sổ')).toBeUndefined()
  })

  it('preserves inconsistent legacy internal totals instead of silently rewriting them', async () => {
    const rows = tinhToan([raw(0, { hinhThuc: HINH_THUC.TAM_UNG_THEM, tongTien: 123, tamUngTuCq: 456 })], params)
    const book = await load(await taoWorkbookNhatKyServer(rows, new Map(), new Map(), rows, params))
    expect(evaluator(book)(TEN_SHEET_NHAT_KY, visible('tongTien', 2))).toBe(123)
  })

  it('uses the same formulas in the legacy SheetJS builder and retains hidden full history', () => {
    const history = tinhToan(fixtures(), params)
    const selected = [history[30], history[3]]
    const book = taoWorkbookNhatKy(XLSX, selected, history, params)
    expect(book.SheetNames).toEqual([TEN_SHEET_NHAT_KY])
    const sheet = book.Sheets[TEN_SHEET_NHAT_KY]
    expect(sheet[visible('duLyThuyet', 2)].f).toContain('+')
    expect(sheet[visible('duLyThuyet', 2)].f).not.toContain('Tính toán toàn sổ')
    expect(sheet[technical('duLyThuyet', 2)].f).toContain(lienKetO(TEN_SHEET_NHAT_KY, technical('tamUngTuCq', 2)))
    expect(sheet['!cols']![cotXuatNhatKy.length + 1].hidden).toBe(true)
  })

  it('recalculates serialized server and SheetJS exports with reordered, resized and hidden source columns', async () => {
    const history = tinhToan(fixtures(), params)
    const selected = [history[30], history[3], history[0]]
    const layout: TuyChonCot = { thuTu: [...cotNhatKy].reverse().map(c => c.id), an: ['tamUngTuCq', 'tongTien'], rong: { tongTien: 210 } }
    const cols = resolveCotNhatKy(layout).ordered.filter(c => c.id !== 'thaoTac') as typeof cotXuatNhatKy
    const client = taoWorkbookNhatKy(XLSX, selected, history, params, layout)
    const clientSheet = client.Sheets[TEN_SHEET_NHAT_KY]
    expect(clientSheet['!cols']![cols.findIndex(c => c.id === 'tongTien')]).toMatchObject({ hidden: true, wch: 26 })
    const buffers = [
      await taoWorkbookNhatKyServer(selected, new Map(), new Map(), history, params, layout),
      XLSX.write(client, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    ]
    for (const buffer of buffers) {
      const book = await load(buffer)
      const sheet = book.getWorksheet(TEN_SHEET_NHAT_KY)!
      expect(book.getWorksheet('Tính toán toàn sổ')).toBeUndefined()
      expect(sheet.getColumn(cols.findIndex(c => c.id === 'tamUngTuCq') + 1).hidden).toBe(true)
      const evaluate = evaluator(book)
      selected.forEach((r, i) => cols.filter(c => c.kieu === 'so').forEach(c => {
        const cell = sheet.getCell(diaChi(c.id, i + 2, cols))
        expect(evaluate(TEN_SHEET_NHAT_KY, cell.address), c.id).toBe(r[c.id as keyof GiaoDichTinh])
        expect(cell.formula ? cell.result : cell.value).toBe(r[c.id as keyof GiaoDichTinh])
      }))
      const balance = sheet.getCell(diaChi('duLyThuyet', 2, cols))
      expect(balance.formula).toContain('+')
      expect(balance.formula).not.toContain('Tính toán toàn sổ')
      // A hidden source is still an editable actual source, not a deleted snapshot.
      sheet.getCell(diaChi('tamUngTuCq', 4, cols)).value = history[0].tamUngTuCq + 50000
      expect(evaluator(book)(TEN_SHEET_NHAT_KY, balance.address)).toBe(selected[0].duLyThuyet + 50000)
      const xml = await (await JSZip.loadAsync(buffer)).file('xl/worksheets/sheet1.xml')!.async('string')
      expect(xml).toContain('<f>')
      expect(xml).not.toContain('Tính toán toàn sổ')
    }
  })

  it('keeps interleaved conference formulas valid under a nondefault journal layout', async () => {
    const history = tinhToan(fixtures(), params)
    const grouped = gomHoiNghi(history).reverse()
    const layout: TuyChonCot = { thuTu: [...cotNhatKy].reverse().map(c => c.id), an: ['tongTien'], rong: {} }
    const cols = resolveCotNhatKy(layout).ordered.filter(c => c.id !== 'thaoTac') as typeof cotXuatNhatKy
    const book = await load(await taoWorkbookNhatKyServer(grouped, new Map(), children(history), history, params, layout))
    const evaluate = evaluator(book)
    grouped.forEach((r, i) => cols.filter(c => c.kieu === 'so').forEach(c => {
      expect(evaluate(TEN_SHEET_NHAT_KY, diaChi(c.id, i + 2, cols)), `${r.id} ${c.id}`).toBe(r[c.id as keyof GiaoDichTinh])
    }))
    const i = grouped.findIndex(r => r.gopHoiNghi?.hoiNghiId === 'conference-a')
    const link = book.getWorksheet(TEN_SHEET_NHAT_KY)!.getCell(diaChi('noiDung', i + 2, cols)).value as ExcelJS.CellHyperlinkValue
    const detail = book.getWorksheet(link.hyperlink.match(/^#'([^']+)'!/)![1])!
    const detailCols = cotXuatNhatKy.filter(c => c.id !== 'hoiNghi')
    const first = detail.getCell(diaChi('tongTien', 5, detailCols))
    first.value = Number(first.value) + 10000
    expect(evaluator(book)(TEN_SHEET_NHAT_KY, diaChi('tongTien', i + 2, cols))).toBe(grouped[i].tongTien + 10000)
  })

  it('bounds formula length for large interleaved conferences and rejects incomplete/duplicate histories', () => {
    const history = tinhToan(Array.from({ length: 600 }, (_, i) => raw(i, { hoiNghiId: i % 2 ? 'a' : 'b' })), params)
    const model = taoSoTinh(history, () => undefined, params)
    for (const r of gomHoiNghi(history)) {
      const formula = model.formula(r, 'tongTien')!
      expect(formula).toMatch(/^SUMIF\(/)
      expect(formula.length).toBeLessThan(200)
    }
    expect(() => taoSoTinh([history[0], history[0]], () => undefined, params)).toThrow('Trùng giao dịch')
    expect(() => taoSoTinh([], () => undefined, params).formula(history[0], 'duDangCam')).toThrow('Thiếu lịch sử')
    expect(lienKetO("Sheet ' quoted", 'A2')).toBe("'Sheet '' quoted'!A2")
  })

  it.skipIf(!process.env.EXCEL_FIXTURES)('writes synthetic fixtures for real Excel recalculation (no database)', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'excel-formula-fixtures-'))
    const history = tinhToan(fixtures(), params)
    const grouped = gomHoiNghi(history).reverse()
    const con = children(history)
    const files = new Map([[history[5].id, [{ id: 'f', giaoDichId: history[5].id, loai: 'Hóa đơn', tenGoc: 'fixture.pdf', mime: 'application/pdf', duongDan: '', zipPath: 'tep-dinh-kem/fixture.pdf', tonTai: true }]]])
    for (const [name, rows] of [['all', grouped], ['filtered-sorted', [grouped[0], grouped[4], grouped[2]]], ['empty', []]] as const) {
      await writeFile(path.join(folder, name + '.xlsx'), await taoWorkbookNhatKyServer(rows, files, con, history, params))
      await writeFile(path.join(folder, name + '-expected.json'), JSON.stringify(rows.map((r, i) => ({ row: i + 2, values: Object.fromEntries(cotXuatNhatKy.filter(c => c.kieu === 'so').map(c => [visible(c.id, i + 2), r[c.id as keyof GiaoDichTinh]])) })), null, 2))
    }
    console.log('EXCEL_FIXTURES=' + folder)
  })
})
