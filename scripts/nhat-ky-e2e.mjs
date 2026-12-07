import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect } from '@playwright/test'

// Runner phải xác minh DB/container dùng một lần trước khi gọi. Không đọc .env.
export async function nhatKyE2E({ page, pool, origin, openForm, ok }) {
  const cases = [
    ['Tạm ứng thêm', 'tam_ung_tu_cq', 5_000_000],
    ['Giao tiền chị Thúy', 'giao_tien_chi_thuy', 100_000],
    ['Đưa tiền CQ trả thẳng cho Chị Thúy', 'dua_tien_cq_tra_thang_cho_chi_thuy', 50_000],
    ['Nộp hoàn CQ', 'hoan_ung_tien_mat', 20_000],
  ]
  const ids = []
  for (const [type, source, amount] of cases) {
    await page.goto(origin + '/giao-dich')
    const dialog = await openForm(type, 'Journal E2E ' + type)
    await dialog.locator('[name="hinh_thuc"]').selectOption(type)
    await dialog.locator('[name="ghi_chu"]').fill('Journal E2E ' + type)
    await dialog.locator('[name="ngay"]').fill('2026-09-25')
    const labels = {
      tam_ung_tu_cq: 'Tạm ứng từ cơ quan (VND)',
      giao_tien_chi_thuy: 'Giao tiền TƯ cho Chị Thúy (VND)',
      dua_tien_cq_tra_thang_cho_chi_thuy: 'Đưa tiền CQ trả thẳng cho Chị Thúy (VND)',
      hoan_ung_tien_mat: 'Hoàn tiền mặt cho CQ (VND)',
    }
    await dialog.getByLabel(labels[source], { exact: false }).fill(String(amount))
    await dialog.getByRole('button', { name: 'Lưu giao dịch', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    const rows = (await pool.query('select * from giao_dich where ghi_chu=$1 and not da_xoa', ['Journal E2E ' + type])).rows
    assert.equal(rows.length, 1)
    const row = rows[0]; ids.push(row.id)
    assert.equal(Number(row.tong_tien), amount)
    for (const [, key] of cases) assert.equal(Number(row[key]), key === source ? amount : 0)
  }
  ok('journal: all four internal create forms persist synchronized totals with exactly one source')
  // Hai hình thức hóa đơn phải vẫn giữ Tổng tiền độc lập nguồn nội bộ.
  for (const [type, invoice] of [['Hoàn tạm ứng', 'JOURNAL-HOAN'], ['Cơ quan trả thẳng', 'JOURNAL-CQ']]) {
    await page.goto(origin + '/giao-dich')
    const dialog = await openForm(type, '')
    await dialog.locator('[name="ngay"]').fill('2026-09-25')
    await dialog.getByLabel('Tổng tiền (VND)', { exact: false }).fill('10000')
    await dialog.locator('[name="so_hd"]').fill(invoice)
    await dialog.getByRole('button', { name: 'Lưu giao dịch', exact: true }).click()
    const warning = page.getByRole('dialog', { name: /Xác nhận/ })
    if (await warning.count()) await warning.getByRole('button', { name: /Tiếp tục/ }).click()
    await expect(dialog).toHaveCount(0)
    const row = (await pool.query('select * from giao_dich where so_hd=$1 and not da_xoa', [invoice])).rows[0]
    assert.ok(row)
    assert.equal(Number(row.tong_tien), 10000)
    ids.push(row.id)
  }
  ok('journal: reimbursement and direct-payment invoice forms preserve invoice totals')
  // Kiểm tra sheet/table hiện thật, bất kể bố cục đã ẩn Ngày ở test trước.
  await page.goto(origin + '/giao-dich')
  await expect(page.getByRole('columnheader', { name: /Trạng thái hóa đơn/ })).toHaveCount(0)
  const returnRow = page.locator('tbody tr').filter({ hasText: 'Journal E2E Nộp hoàn CQ' })
  await expect(returnRow).toHaveCount(1)
  const impact = returnRow.locator('[tabindex="0"][aria-label^="duDangCam:"]')
  await impact.focus()
  await expect(page.getByRole('tooltip')).toContainText('Tác động: -20.000')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  // Sửa dòng tiền: số tiền nguồn và Tổng tiền phải đổi trong cùng audit UPDATE.
  await returnRow.getByRole('button', { name: 'Sửa', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa giao dịch', exact: true })
  await edit.getByLabel('Trường cần sửa').selectOption('hoan_ung_tien_mat')
  await edit.getByRole('textbox').fill('25000')
  await edit.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
  await expect.poll(async () => Number((await pool.query('select tong_tien from giao_dich where id=$1', [ids[3]])).rows[0].tong_tien)).toBe(25000)
  const lastAudit = (await pool.query("select gia_tri_cu,gia_tri_moi from lich_su where bang='giao_dich' and ban_ghi_id=$1 and hanh_dong='UPDATE' order by tao_luc desc limit 1", [ids[3]])).rows[0]
  assert.equal(Number(lastAudit.gia_tri_cu.tong_tien), 20000)
  assert.equal(Number(lastAudit.gia_tri_moi.tong_tien), 25000)
  assert.equal(Number(lastAudit.gia_tri_moi.hoan_ung_tien_mat), 25000)
  ok('journal: real keyboard tooltip and synchronized edit audit for return-to-agency transaction')
  await page.goto(origin + '/giao-dich')
  const deleteRow = page.locator('tbody tr').filter({ hasText: 'Journal E2E Nộp hoàn CQ' })
  page.once('dialog', dialog => dialog.accept())
  await deleteRow.getByRole('button', { name: 'Xóa', exact: true }).click()
  await expect.poll(async () => (await pool.query('select da_xoa from giao_dich where id=$1', [ids[3]])).rows[0].da_xoa).toBe(true)
  await expect(page.locator('tbody tr').filter({ hasText: 'Journal E2E Nộp hoàn CQ' })).toHaveCount(0)
  ok('journal: soft delete removes return transaction from recalculated journal')
  await page.goto(origin + '/giao-dich')
  await page.getByRole('button', { name: '+ Thêm giao dịch', exact: true }).click()
  const conferenceForm = page.getByRole('dialog', { name: 'Thêm giao dịch', exact: true })
  await conferenceForm.locator('[name="hinh_thuc"]').selectOption('Hội nghị')
  await conferenceForm.locator('[name="ngay"]').fill('2026-09-26')
  await conferenceForm.locator('[name="noi_dung"]').fill('Journal E2E Conference')
  await conferenceForm.locator('[name="ghi_chu"]').fill('Synthetic journal conference')
  await conferenceForm.getByRole('button', { name: 'Lưu giao dịch', exact: true }).click()
  await expect(conferenceForm).toHaveCount(0)
  const conference = (await pool.query('select id from hoi_nghi where ten=$1 and not da_xoa', ['Journal E2E Conference'])).rows[0]
  assert.ok(conference)
  await page.goto(origin + '/giao-dich/theo-doi#hoi-nghi-' + conference.id)
  const detail = page.getByRole('dialog', { name: 'Hội nghị Journal E2E Conference', exact: true })
  await expect(detail).toBeVisible()
  await detail.locator('select[name="hinh_thuc"]').selectOption('Cơ quan trả thẳng')
  await detail.locator('[name="ngay"]').fill('2026-09-26')
  await detail.locator('[name="noi_dung"]').fill('Journal E2E Conference Child')
  await detail.getByLabel('Tổng tiền (VND)', { exact: false }).fill('12000')
  await detail.getByRole('checkbox', { name: 'Tính phí hóa đơn cho giao dịch con' }).uncheck()
  await detail.getByRole('button', { name: 'Lưu giao dịch con', exact: true }).click()
  await expect.poll(async () => (await pool.query('select count(*)::int n from giao_dich where hoi_nghi_id=$1 and not da_xoa', [conference.id])).rows[0].n).toBe(1)
  await page.goto(origin + '/giao-dich')
  const aggregate = page.locator('tbody tr').filter({ hasText: 'Journal E2E Conference' })
  await expect(aggregate).toHaveCount(1)
  await expect(aggregate).toContainText('12.000')
  await expect(aggregate.locator('[tabindex="0"][aria-label^="tongTien:"]')).toHaveCount(0)
  await aggregate.locator('[tabindex="0"][aria-label^="duTienCqTraThang:"]').focus()
  await expect(page.getByRole('tooltip')).toContainText('Tác động: +12.000')
  const screenshot = path.join(tmpdir(), 'journal-e2e-' + randomUUID() + '.png')
  await page.screenshot({ path: screenshot })
  console.log('Journal E2E screenshot: ' + screenshot)
  await page.keyboard.press('Escape')
  ok('journal: conference and child created through real forms, grouped amount/color/tooltip preserved')
  // Mô phỏng bố cục được lưu trước khi bỏ cột; chỉ DB dùng một lần của runner.
  const preferences = (await pool.query('select nguoi_dung_id, tuy_chon from tuy_chon_cot_nhat_ky')).rows
  assert.ok(preferences.length > 0)
  try {
    for (const pref of preferences) {
      const legacy = { ...pref.tuy_chon, an: [...(pref.tuy_chon.an ?? []), 'trangThaiHd'], thuTu: ['trangThaiHd', ...(pref.tuy_chon.thuTu ?? [])], rong: { ...pref.tuy_chon.rong, trangThaiHd: 150 } }
      await pool.query('update tuy_chon_cot_nhat_ky set tuy_chon=$1 where nguoi_dung_id=$2', [JSON.stringify(legacy), pref.nguoi_dung_id])
    }
    await page.reload()
    await expect(page.getByRole('columnheader', { name: /Trạng thái hóa đơn/ })).toHaveCount(0)
    await expect(page.locator('tbody tr').filter({ hasText: 'Journal E2E Conference' })).toHaveCount(1)
    await expect(page.getByText('Không tải được dữ liệu', { exact: false })).toHaveCount(0)
    ok('journal: persisted legacy invoice-status column order, width and visibility load safely')
  } finally {
    for (const pref of preferences) await pool.query('update tuy_chon_cot_nhat_ky set tuy_chon=$1 where nguoi_dung_id=$2', [JSON.stringify(pref.tuy_chon), pref.nguoi_dung_id])
  }
}
