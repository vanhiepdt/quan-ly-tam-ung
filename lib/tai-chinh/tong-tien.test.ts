import { describe, expect, it } from 'vitest'
import { HINH_THUC } from './kieu'
import { chuanHoaTongTien } from './tong-tien'

describe('chuẩn hóa Tổng tiền', () => {
  it.each([
    [HINH_THUC.TAM_UNG_THEM, 'tamUngTuCq'],
    [HINH_THUC.GIAO_CHI_THUY, 'giaoTienChiThuy'],
    [HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY, 'duaTienCqTraThangChoChiThuy'],
    [HINH_THUC.NOP_HOAN_CQ, 'hoanUngTienMat'],
  ] as const)('bù Tổng tiền cũ bằng 0 từ %s', (hinhThuc, field) => {
    const row = { hinhThuc, tongTien: 0, tamUngTuCq: 0, giaoTienChiThuy: 0, duaTienCqTraThangChoChiThuy: 0, hoanUngTienMat: 0, [field]: 123 }
    const normalized = chuanHoaTongTien(row)
    expect(normalized.tongTien).toBe(123)
    expect(chuanHoaTongTien(normalized)).toEqual(normalized)
    expect(row.tongTien).toBe(0)
  })
  it('không ghi đè tổng hợp lệ hoặc dòng nhiều nguồn', () => {
    expect(chuanHoaTongTien({ hinhThuc: HINH_THUC.TAM_UNG_THEM, tongTien: 50, tamUngTuCq: 123, giaoTienChiThuy: 0, duaTienCqTraThangChoChiThuy: 0, hoanUngTienMat: 0 }).tongTien).toBe(50)
    expect(chuanHoaTongTien({ hinhThuc: HINH_THUC.TAM_UNG_THEM, tongTien: 0, tamUngTuCq: 123, giaoTienChiThuy: 456, duaTienCqTraThangChoChiThuy: 0, hoanUngTienMat: 0 }).tongTien).toBe(0)
  })
  it('không tự suy đoán hình thức có hóa đơn', () => {
    expect(chuanHoaTongTien({ hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 0, tamUngTuCq: 0, giaoTienChiThuy: 0, duaTienCqTraThangChoChiThuy: 0, hoanUngTienMat: 0 }).tongTien).toBe(0)
  })
})
