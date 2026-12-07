import { HINH_THUC, NGUON_BU, TRANG_THAI, type GiaoDichTinh } from './kieu'

export const COT_PHAT_SINH = [
  'tongTien', 'tienRuouBia', 'hoanTamUng', 'cqTraThang', 'duaTienCqTraThangChoChiThuy',
  'layQuyChiThuy', 'phiLayHd', 'tamUngTuCq', 'giaoTienChiThuy', 'tongTienDuaChiThuy', 'hoanUngTienMat',
] as const
export const COT_SO_DU = [
  'duTienCqTraThang', 'duChiTiepKhachThucTe', 'tongLayQuyChiThuy',
  'duLyThuyet', 'duThucTe', 'duDangCam', 'duHiepDangCam',
] as const
export type CotTien = typeof COT_PHAT_SINH[number] | typeof COT_SO_DU[number]
export type KhoanTacDong = { ten: string; tacDong: number; mau: string }
export type TacDongTien = {
  cot: CotTien; truoc: number; tacDong: number; sau: number; hinhThuc: string
  loai: 'tang' | 'giam' | 'phatSinh'; luyKe: boolean; mau: string
  khoan?: readonly KhoanTacDong[]
}
export type TacDongNhatKy = Partial<Record<CotTien, TacDongTien>>

// Nền nhạt cho chữ đen; cùng mã RGB được dùng trên web và trong workbook.
export const MAU_HINH_THUC: Readonly<Record<typeof HINH_THUC[keyof typeof HINH_THUC], string>> = {
  [HINH_THUC.TAM_UNG_THEM]: '#DBEAFE',
  [HINH_THUC.GIAO_CHI_THUY]: '#EDE9FE',
  [HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY]: '#CFFAFE',
  [HINH_THUC.HOAN_TAM_UNG]: '#FEF3C7',
  [HINH_THUC.CQ_TRA_THANG]: '#FCE7F3',
  [HINH_THUC.NOP_HOAN_CQ]: '#FFEDD5',
  [HINH_THUC.HOI_NGHI]: '#E0E7FF',
}
export function mauHinhThuc(hinhThuc: string): string {
  return MAU_HINH_THUC[hinhThuc as keyof typeof MAU_HINH_THUC] ?? MAU_HINH_THUC[HINH_THUC.HOI_NGHI]
}
export function mauArgb(mau: string): string { return 'FF' + mau.replace('#', '').toUpperCase() }

// Ba khoản phát sinh có màu riêng, kể cả khi nằm chung một dòng Hội nghị.
export const MAU_KHOAN_TIEN = {
  phiLayHd: '#DCFCE7',
  hoanTamUng: MAU_HINH_THUC[HINH_THUC.HOAN_TAM_UNG],
  cqTraThang: MAU_HINH_THUC[HINH_THUC.CQ_TRA_THANG],
} as const
export function mauNenTacDong(t?: TacDongTien): string | undefined {
  if (!t || t.sau === 0 || t.tacDong === 0 || t.cot === 'tongTien' || t.cot === 'tienRuouBia') return undefined
  return MAU_KHOAN_TIEN[t.cot as keyof typeof MAU_KHOAN_TIEN] ?? t.mau
}
export function cacMauTacDong(t?: TacDongTien): string[] {
  if (!t || t.sau === 0 || t.tacDong === 0 || t.cot === 'tongTien' || t.cot === 'tienRuouBia') return []
  if (!t.luyKe) return [mauNenTacDong(t)!]
  const colors = t.khoan?.map(item => item.mau) ?? []
  return [...new Set(colors.length ? colors : [mauNenTacDong(t)].filter((m): m is string => Boolean(m)))]
}
export function nenNhieuMau(t?: TacDongTien): string | undefined {
  const colors = cacMauTacDong(t)
  if (!colors.length) return undefined
  if (colors.length === 1) return colors[0]
  const step = 100 / colors.length
  return `linear-gradient(135deg, ${colors.map((color, i) => `${color} ${i * step}%, ${color} ${(i + 1) * step}%`).join(', ')})`
}
// Khoản phát sinh không có số dư trước; chỉ số dư lũy kế có tooltip/note.
// Số dư trước bằng 0 vẫn là một số dư hợp lệ, không phải thiếu dữ liệu.
export function coSoDuTruoc(t?: TacDongTien): t is TacDongTien {
  return t?.luyKe === true
}

function tenKhoan(cot: CotTien): string {
  return ({
    tongTien: 'Tổng tiền', tienRuouBia: 'Tiền không được thanh toán', hoanTamUng: 'Hoàn ứng', cqTraThang: 'Cơ quan trả thẳng',
    duaTienCqTraThangChoChiThuy: 'Đưa tiền CQ trả thẳng cho Chị Thúy', layQuyChiThuy: 'Lấy quỹ Chị Thúy', phiLayHd: 'Phí hóa đơn',
    tamUngTuCq: 'Tạm ứng từ cơ quan', giaoTienChiThuy: 'Giao tiền chị Thúy', tongTienDuaChiThuy: 'Tổng tiền đưa Chị Thúy', hoanUngTienMat: 'Nộp hoàn CQ',
    duTienCqTraThang: 'Dư tiền CQ trả thẳng', duChiTiepKhachThucTe: 'Dư chi tiếp khách thực tế', tongLayQuyChiThuy: 'Tổng lấy quỹ Chị Thúy',
    duLyThuyet: 'Dư TƯ lý thuyết', duThucTe: 'Dư TƯ thực tế', duDangCam: 'Dư TƯ đang cầm', duHiepDangCam: 'Dư Hiệp đang cầm',
  } as Record<CotTien, string>)[cot]
}
function khoanChung(cot: CotTien, r: GiaoDichTinh, tacDong: number): KhoanTacDong {
  return { ten: tenKhoan(cot), tacDong, mau: mauNenTacDong({ cot, tacDong, truoc: 0, sau: tacDong, hinhThuc: r.hinhThuc, loai: 'phatSinh', luyKe: false, mau: mauHinhThuc(r.hinhThuc) }) ?? mauHinhThuc(r.hinhThuc) }
}
function mauKhoan(ten: string, r: GiaoDichTinh): string {
  if (ten === 'Phí hóa đơn') return MAU_KHOAN_TIEN.phiLayHd
  if (ten === 'Hoàn ứng' || ten === 'Chi thực tế (Hoàn ứng)') return MAU_KHOAN_TIEN.hoanTamUng
  if (ten === 'Cơ quan trả thẳng' || ten === 'Tiền không được thanh toán (CQ trả thẳng)') return MAU_KHOAN_TIEN.cqTraThang
  if (ten === 'Tạm ứng từ cơ quan') return MAU_HINH_THUC[HINH_THUC.TAM_UNG_THEM]
  if (ten === 'Giao tiền chị Thúy') return MAU_HINH_THUC[HINH_THUC.GIAO_CHI_THUY]
  if (ten === 'Đưa tiền CQ trả thẳng cho Chị Thúy') return MAU_HINH_THUC[HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY]
  if (ten === 'Nộp hoàn CQ') return MAU_HINH_THUC[HINH_THUC.NOP_HOAN_CQ]
  return mauHinhThuc(r.hinhThuc)
}
function khoanSoDu(cot: CotTien, r: GiaoDichTinh): KhoanTacDong[] {
  const phiTuQuy = r.hoiNghiNguonPhi === NGUON_BU.QUY_CHI_THUY ? r.phiLayHd : 0
  const phiTruSoDu = r.phiLayHd - phiTuQuy
  const laHoanUngChiThucTe = r.trangThaiHd === TRANG_THAI.HOP_LE && r.chiThucTe === true && r.hinhThuc === HINH_THUC.HOAN_TAM_UNG
  const laCqChiThucTe = r.trangThaiHd === TRANG_THAI.HOP_LE && r.chiThucTe === true && r.hinhThuc === HINH_THUC.CQ_TRA_THANG
  const khongTruSoDu = (laHoanUngChiThucTe || laCqChiThucTe) && (r.nguonBuChiThucTe ?? NGUON_BU.SO_DU) !== NGUON_BU.SO_DU ? r.tienRuouBia : 0
  const chiThucTeHoanUng = laHoanUngChiThucTe ? r.tongTien - khongTruSoDu : 0
  const phiDaTra = !laHoanUngChiThucTe && r.trangThaiTtPhi === TRANG_THAI.PHI_DA_TRA ? phiTruSoDu : 0
  const thayDoiCq = r.hinhThuc !== HINH_THUC.CQ_TRA_THANG || r.trangThaiHd !== TRANG_THAI.HOP_LE ? 0
    : laCqChiThucTe ? -(r.tienRuouBia - khongTruSoDu) : r.cqTraThang
  const dangCam: readonly [string, number][] = [
    ['Tạm ứng từ cơ quan', r.tamUngTuCq], ['Giao tiền chị Thúy', -r.giaoTienChiThuy],
    ['Nộp hoàn CQ', -r.hoanUngTienMat], ['Chi thực tế (Hoàn ứng)', -chiThucTeHoanUng], ['Phí hóa đơn', -phiDaTra],
  ]
  const tienCq: readonly [string, number][] = [
    [laCqChiThucTe ? 'Tiền không được thanh toán (CQ trả thẳng)' : 'Cơ quan trả thẳng', thayDoiCq],
    ['Đưa tiền CQ trả thẳng cho Chị Thúy', -r.duaTienCqTraThangChoChiThuy],
  ]
  const map: Partial<Record<CotTien, readonly [string, number][]>> = {
    duLyThuyet: [['Tạm ứng từ cơ quan', r.tamUngTuCq], ['Hoàn ứng', -r.hoanTamUng], ['Nộp hoàn CQ', -r.hoanUngTienMat]],
    duThucTe: [['Tạm ứng từ cơ quan', r.tamUngTuCq], ['Giao tiền chị Thúy', -r.giaoTienChiThuy], ['Phí hóa đơn', -phiTruSoDu], ['Nộp hoàn CQ', -r.hoanUngTienMat], ['Chi thực tế (Hoàn ứng)', -chiThucTeHoanUng]],
    duDangCam: dangCam,
    duHiepDangCam: [...tienCq, ...dangCam],
    duTienCqTraThang: tienCq,
    duChiTiepKhachThucTe: [['Cơ quan trả thẳng', r.chiThucTe ? r.cqTraThang : 0]],
    tongLayQuyChiThuy: [['Lấy quỹ Chị Thúy', r.layQuyChiThuy]],
  }
  return (map[cot] ?? []).filter(([, value]) => value !== 0).map(([ten, tacDong]) => ({ ten, tacDong, mau: mauKhoan(ten, r) }))
}

// Cột phát sinh là khoản riêng của dòng: trước = 0, không phải tiền của hóa đơn trước.
export function tinhTacDong(row: GiaoDichTinh, truoc?: GiaoDichTinh): TacDongNhatKy {
  const ket: TacDongNhatKy = {}
  for (const cot of [...COT_PHAT_SINH, ...COT_SO_DU]) {
    const luyKe = (COT_SO_DU as readonly string[]).includes(cot)
    const dau = luyKe ? truoc?.[cot] ?? 0 : 0
    const sau = row[cot]
    const tacDong = sau - dau
    const khoan = luyKe ? khoanSoDu(cot, row) : tacDong !== 0 ? [khoanChung(cot, row, tacDong)] : []
    if (tacDong === 0 && !khoan.length) continue
    ket[cot] = { cot, truoc: dau, tacDong, sau, hinhThuc: row.hinhThuc,
      loai: luyKe ? (tacDong > 0 ? 'tang' : 'giam') : 'phatSinh', luyKe, mau: mauHinhThuc(row.hinhThuc), khoan }
  }
  return ket
}

// Gộp delta của đúng các giao dịch con, không nhận chênh lệch của giao dịch xen kẽ.
// 'Trước' là số dư cuối trừ tổng tác động riêng Hội nghị: số dư đối chứng nếu bỏ Hội nghị.
export function gopTacDongHoiNghi(con: readonly GiaoDichTinh[], cuoi: GiaoDichTinh): TacDongNhatKy {
  const ket: TacDongNhatKy = {}
  for (const cot of [...COT_PHAT_SINH, ...COT_SO_DU]) {
    const luyKe = (COT_SO_DU as readonly string[]).includes(cot)
    const tacDong = con.reduce((t, r) => t + (r.tacDong?.[cot]?.tacDong ?? (luyKe ? 0 : r[cot])), 0)
    const chiTiet = con.flatMap(r => r.tacDong?.[cot]?.khoan ?? [])
    const gop = new Map<string, KhoanTacDong>()
    for (const item of chiTiet) {
      const key = item.ten + '|' + item.mau + '|' + Math.sign(item.tacDong)
      const cu = gop.get(key)
      gop.set(key, { ...item, tacDong: (cu?.tacDong ?? 0) + item.tacDong })
    }
    const khoan = [...gop.values()].filter(item => item.tacDong !== 0)
    if (!tacDong && !khoan.length) continue
    const sau = luyKe ? cuoi[cot] : tacDong
    ket[cot] = { cot, truoc: luyKe ? sau - tacDong : 0, tacDong, sau,
      hinhThuc: HINH_THUC.HOI_NGHI, loai: luyKe ? (tacDong > 0 ? 'tang' : 'giam') : 'phatSinh',
      luyKe, mau: mauHinhThuc(HINH_THUC.HOI_NGHI), khoan }
  }
  return ket
}
const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
export function noiDungTacDong(t: TacDongTien): string {
  const details = t.khoan?.length
    ? '\n' + t.khoan.map(item => `${item.tacDong > 0 ? '+' : ''}${vnd.format(item.tacDong)} (${item.ten})`).join('\n')
    : ''
  return `Ô: ${tenKhoan(t.cot)}\nTrước: ${vnd.format(t.truoc)}\nTác động: ${t.tacDong > 0 ? '+' : ''}${vnd.format(t.tacDong)}${details}\nSau: ${vnd.format(t.sau)}`
}
