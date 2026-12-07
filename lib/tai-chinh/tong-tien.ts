import { HINH_THUC, type GiaoDichTho } from './kieu'

export const NGUON_TONG_TIEN = {
  [HINH_THUC.TAM_UNG_THEM]: 'tamUngTuCq',
  [HINH_THUC.GIAO_CHI_THUY]: 'giaoTienChiThuy',
  [HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY]: 'duaTienCqTraThangChoChiThuy',
  [HINH_THUC.NOP_HOAN_CQ]: 'hoanUngTienMat',
} as const
export const NGUON_TONG_TIEN_DB = {
  [HINH_THUC.TAM_UNG_THEM]: 'tam_ung_tu_cq',
  [HINH_THUC.GIAO_CHI_THUY]: 'giao_tien_chi_thuy',
  [HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY]: 'dua_tien_cq_tra_thang_cho_chi_thuy',
  [HINH_THUC.NOP_HOAN_CQ]: 'hoan_ung_tien_mat',
} as const
export function nguonTongTienDb(hinhThuc: string) {
  return NGUON_TONG_TIEN_DB[hinhThuc as keyof typeof NGUON_TONG_TIEN_DB]
}
export function nguonTongTien(hinhThuc: string) {
  return NGUON_TONG_TIEN[hinhThuc as keyof typeof NGUON_TONG_TIEN]
}
// Dữ liệu đọc cũ: chỉ bù Tổng tiền = 0, không tự quyết định dòng mâu thuẫn/nhiều nguồn.
export function chuanHoaTongTien<T extends Pick<GiaoDichTho,
  'hinhThuc' | 'tongTien' | 'tamUngTuCq' | 'giaoTienChiThuy' | 'duaTienCqTraThangChoChiThuy' | 'hoanUngTienMat'>>(row: T): T {
  const nguon = nguonTongTien(row.hinhThuc)
  const cacNguon = [row.tamUngTuCq, row.giaoTienChiThuy, row.duaTienCqTraThangChoChiThuy ?? 0, row.hoanUngTienMat]
  if (!nguon || row.tongTien !== 0 || cacNguon.filter(n => n !== 0).length !== 1) return row
  return { ...row, tongTien: row[nguon] ?? 0 }
}
