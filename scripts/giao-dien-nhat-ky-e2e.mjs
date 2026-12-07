import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { expect } from '@playwright/test'

// Called only by the runner after identity verification of its disposable DB.
export async function giaoDienNhatKyE2E({ page, pool, origin, ok }) {
  await page.goto(origin + '/cai-dat')
  const panel = page.locator('[data-panel="settings"]')
  const original = await panel.getByLabel('Giao diện nhật ký', { exact: true }).inputValue()
  const originalDefault = (await pool.query('select id from nhat_ky_giao_dien where id=$1 and la_mac_dinh', [original])).rows[0]
  assert.ok(originalDefault)
  // Every current financial column is available, including recently introduced ones.
  for (const name of ['Dư tiền CQ trả thẳng', 'Dư Chi tiếp khách thực tế', 'Lấy quỹ chị Thúy', 'Tổng lấy quỹ chị Thúy', 'Dư Hiệp đang cầm', 'Đưa tiền CQ trả thẳng cho Chị Thúy']) {
    await expect(panel.getByRole('checkbox', { name, exact: true })).toHaveCount(1)
  }
  await panel.getByRole('checkbox', { name: 'Dư Chi tiếp khách thực tế', exact: true }).uncheck()
  await panel.getByRole('checkbox', { name: 'Tổng tiền', exact: true }).check()
  // Renaming only metadata must preserve the unsaved column draft used by Save as new.
  const originalName = (await pool.query('select ten from nhat_ky_giao_dien where id=$1', [original])).rows[0].ten
  await panel.getByRole('button', { name: 'Đổi tên giao diện', exact: true }).click()
  await panel.getByLabel('Tên giao diện', { exact: true }).fill(originalName)
  await panel.getByRole('button', { name: 'Lưu tên giao diện', exact: true }).click()
  await expect(panel.getByLabel('Tên giao diện', { exact: true })).toHaveCount(0)
  await expect(panel.getByRole('checkbox', { name: 'Dư Chi tiếp khách thực tế', exact: true })).not.toBeChecked()
  await panel.getByRole('button', { name: 'Lưu thành giao diện mới', exact: true }).click()
  await panel.getByLabel('Tên giao diện', { exact: true }).fill('E2E Compact Journal')
  await panel.getByRole('button', { name: 'Lưu tên giao diện', exact: true }).click()
  await expect(panel.getByRole('option', { name: 'E2E Compact Journal', exact: true })).toHaveCount(1)
  const compact = await panel.getByLabel('Giao diện nhật ký', { exact: true }).inputValue()
  assert.notEqual(compact, original)
  await expect(panel.getByRole('checkbox', { name: 'Dư Chi tiếp khách thực tế', exact: true })).not.toBeChecked()
  await panel.getByRole('button', { name: 'Đặt làm mặc định', exact: true }).click()
  await expect.poll(async () => (await pool.query('select id from nhat_ky_giao_dien where nguoi_dung_id=(select nguoi_dung_id from nhat_ky_giao_dien where id=$1) and la_mac_dinh', [compact])).rows.map(row => row.id)).toEqual([compact])
  await page.reload()
  await expect(panel.getByLabel('Giao diện nhật ký', { exact: true })).toHaveValue(compact)
  await panel.getByRole('button', { name: 'Đổi tên giao diện', exact: true }).click()
  await panel.getByLabel('Tên giao diện', { exact: true }).fill('E2E Named Journal')
  await panel.getByRole('button', { name: 'Lưu tên giao diện', exact: true }).click()
  await expect(panel.getByRole('option', { name: 'E2E Named Journal (mặc định)', exact: true })).toHaveCount(1)

  await page.goto(origin + '/giao-dich')
  await expect(page.getByLabel('Giao diện nhật ký', { exact: true })).toHaveValue(compact)
  await expect(page.getByRole('columnheader', { name: /Dư Chi tiếp khách thực tế/ })).toHaveCount(0)
  // Use a non-default view and verify it controls the export rather than the default.
  await page.getByLabel('Giao diện nhật ký', { exact: true }).selectOption(original)
  const hiddenInOriginal = (await pool.query('select tuy_chon from nhat_ky_giao_dien where id=$1', [original])).rows[0].tuy_chon
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất Excel', exact: true }).click()
  const download = await downloadPromise
  const zip = await JSZip.loadAsync(await (await import('node:fs/promises')).readFile(await download.path()))
  const workbookPath = Object.keys(zip.files).find(name => name.endsWith('.xlsx'))
  assert.ok(workbookPath)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await zip.file(workbookPath).async('nodebuffer'))
  assert.equal(workbook.getWorksheet('Tính toán toàn sổ'), undefined)
  const journal = workbook.getWorksheet('Nhật ký giao dịch')
  assert.ok(journal)
  const headers = journal.getRow(1).values
  const dateColumn = headers.indexOf('Ngày')
  assert.equal(journal.getColumn(dateColumn).hidden, hiddenInOriginal.an.includes('ngay'))
  assert.equal(headers[1], 'Nội dung') // Original settings test moved this column first.
  const theoretical = headers.indexOf('Dư TƯ lý thuyết')
  const formulas = []
  for (let n = 2; n <= 5; n++) if (journal.getRow(n).getCell(theoretical).formula) formulas.push(journal.getRow(n).getCell(theoretical).formula)
  assert.ok(formulas.some(formula => /[+\-]/.test(formula)))
  assert.ok(formulas.every(formula => !formula.includes('Tính toán toàn sổ')))
  ok('named journal views: create/rename/default/reload, all columns selectable and non-default view drives same-sheet Excel hidden columns')

  // Preserve pre-test state and remove our test-only view through actual controls.
  await page.getByRole('button', { name: 'Đặt làm mặc định', exact: true }).click()
  await expect.poll(async () => (await pool.query('select la_mac_dinh from nhat_ky_giao_dien where id=$1', [original])).rows[0].la_mac_dinh).toBe(true)
  await page.getByLabel('Giao diện nhật ký', { exact: true }).selectOption(compact)
  await page.getByRole('button', { name: 'Xóa giao diện', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận xóa giao diện', exact: true }).click()
  await expect(page.getByRole('option', { name: 'E2E Named Journal', exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Giao diện nhật ký', { exact: true })).toHaveValue(original)
  ok('named journal views: protected default and safe deletion of a non-default view')
}
