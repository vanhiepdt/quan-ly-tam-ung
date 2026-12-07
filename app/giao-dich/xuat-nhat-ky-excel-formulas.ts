import { CO_SO_TINH_PHI, HINH_THUC, NGUON_BU, TRANG_THAI, type DongNhatKy, type GiaoDichTinh, type ThamSoTinh } from '@/lib/tai-chinh/kieu'
import { coTinhPhiMacDinh } from '@/lib/tai-chinh/hinh-thuc'
import { nguonTongTien } from '@/lib/tai-chinh/tong-tien'
import { soTienThanhToan } from '@/lib/tai-chinh/tien-thanh-toan'
import { COT_SO_DU } from '@/lib/tai-chinh/tac-dong-nhat-ky'

export const TEN_SHEET_NGUON = 'Nhật ký giao dịch'
export const COT_TINH = [
  'tongTien', 'tienRuouBia', 'tamUngTuCq', 'giaoTienChiThuy', 'hoanUngTienMat',
  'duaTienCqTraThangChoChiThuy', 'hoanTamUng', 'cqTraThang', 'phiLayHd', 'layQuyChiThuy',
  'tongTienDuaChiThuy', 'duLyThuyet', 'duThucTe', 'duDangCam', 'duHiepDangCam',
  'duTienCqTraThang', 'duChiTiepKhachThucTe', 'tongLayQuyChiThuy',
  'tienNguon', 'tyLePhi', 'phiGhiDe', 'thanhToan', 'phiTruSoDu', 'phatSinhThucTe', 'nhomHoiNghi',
] as const
export type CotTinh = typeof COT_TINH[number]
export type OSo = { value: number; formula?: string }
export function chuCot(index: number): string {
  let n = index + 1, out = ''
  while (n) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26) }
  return out
}
export function diaChi(cot: string, hang: number, cols: readonly { id: string }[]): string {
  const i = cols.findIndex(c => c.id === cot)
  if (i < 0) throw new Error('Thiếu cột Excel: ' + cot)
  return chuCot(i) + hang
}
export function lienKetO(sheet: string, cell: string): string {
  return "'" + sheet.replace(/'/g, "''") + "'!" + cell
}
const cols = COT_TINH.map(id => ({ id }))

// One chronological dependency graph, regardless of the journal's presentation order.
// Sources and derived cells use displayed journal addresses where available; the
// remaining history and auxiliary inputs occupy a hidden same-sheet technical block.
export function taoSoTinh(
  history: readonly GiaoDichTinh[],
  source: (row: GiaoDichTinh, cot: string) => string | undefined,
  thamSo: ThamSoTinh = { tyLePhiChung: 0.15, tyLeTheoNguoi: {} },
  firstRow = 2,
  firstColumn = 0,
) {
  const rows = [...history].sort((a, b) => a.ngay.localeCompare(b.ngay) || a.soThuTu - b.soThuTu || a.taoLuc.localeCompare(b.taoLuc) || a.id.localeCompare(b.id))
  const byId = new Map(rows.map((r, i) => [r.id, i + firstRow]))
  const technicalAddress = (id: string, n: number) => chuCot(firstColumn + cols.findIndex(c => c.id === id)) + n
  // Business cells use the actual displayed address, even when reordered or hidden.
  // Missing transactions and auxiliary inputs live in hidden columns on this sheet.
  const address = (r: GiaoDichTinh, id: string) => {
    const link = source(r, id)
    return link?.startsWith(lienKetO(TEN_SHEET_NGUON, '')) ? link
      : lienKetO(TEN_SHEET_NGUON, technicalAddress(id, byId.get(r.id)!))
  }
  const byConference = new Map<string, GiaoDichTinh[]>()
  for (const row of rows) {
    if (!row.hoiNghiId) continue
    const group = byConference.get(row.hoiNghiId) ?? []
    group.push(row)
    byConference.set(row.hoiNghiId, group)
  }
  if (byId.size !== rows.length) throw new Error('Trùng giao dịch trong sổ Excel')
  const conferenceNumbers = new Map([...byConference.keys()].map((id, i) => [id, i + 1]))
  const data = rows.map((r, i) => {
    const at = (id: CotTinh) => address(r, id)
    const prev = (id: CotTinh) => i ? address(rows[i - 1], id) : '0'
    const cells = Object.fromEntries(COT_TINH.map(id => [id, { value: Number(r[id as keyof GiaoDichTinh] ?? 0) }])) as Record<CotTinh, OSo>
    cells.nhomHoiNghi.value = r.hoiNghiId ? conferenceNumbers.get(r.hoiNghiId)! : 0
    const f = (id: CotTinh, formula: string) => { cells[id].formula = formula }
    for (const id of ['tongTien', 'tienRuouBia', 'tamUngTuCq', 'giaoTienChiThuy', 'hoanUngTienMat', 'duaTienCqTraThangChoChiThuy'] as const) {
      const link = source(r, id)
      if (link) f(id, link)
    }
    const totalSource = nguonTongTien(r.hinhThuc)
    // Preserve conflicting legacy totals, just as chuanHoaTongTien does.
    if (totalSource && r.tongTien === Number(r[totalSource] ?? 0)) f('tongTien', at(totalSource))
    const payment = r.tienDuocThanhToanGoc ?? r.tienDuocThanhToan
    cells.tienNguon.value = payment ?? Math.max(0, r.tongTien - r.tienRuouBia)
    if (payment == null) f('tienNguon', `MAX(0,${at('tongTien')}-${at('tienRuouBia')})`)
    cells.tyLePhi.value = r.nguoiLayHdId ? thamSo.tyLeTheoNguoi[r.nguoiLayHdId] ?? thamSo.tyLePhiChung : thamSo.tyLePhiChung
    cells.phiGhiDe.value = r.phiLayHdGhiDe ?? 0
    f('thanhToan', r.lamTronXuongHangNghin ? `ROUNDDOWN(${at('tienNguon')}/1000,0)*1000` : at('tienNguon'))
    const valid = r.trangThaiHd === TRANG_THAI.HOP_LE
    const refund = valid && r.hinhThuc === HINH_THUC.HOAN_TAM_UNG
    const direct = valid && r.hinhThuc === HINH_THUC.CQ_TRA_THANG
    const actual = r.chiThucTe === true
    const actualRefund = refund && actual
    const bu = (actualRefund || (direct && actual)) ? r.nguonBuChiThucTe ?? NGUON_BU.SO_DU : NGUON_BU.SO_DU
    const excluded = bu === NGUON_BU.SO_DU ? '0' : at('tienRuouBia')
    f('hoanTamUng', refund ? at('thanhToan') : '0')
    f('cqTraThang', direct ? at('thanhToan') : '0')
    if (r.hinhThuc !== HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY) f('duaTienCqTraThangChoChiThuy', '0')
    const fee = (r.coTinhPhi ?? coTinhPhiMacDinh(r.hinhThuc, r.trangThaiTtPhi, actual)) && [HINH_THUC.HOAN_TAM_UNG as string, HINH_THUC.CQ_TRA_THANG].includes(r.hinhThuc)
    f('phiLayHd', !fee ? '0' : r.phiLayHdGhiDe != null ? at('phiGhiDe') : `ROUND(${at(r.coSoTinhPhi === CO_SO_TINH_PHI.TIEN_DUOC_THANH_TOAN ? 'thanhToan' : 'tongTien')}*${at('tyLePhi')},0)`)
    const fundFee = r.hoiNghiNguonPhi === NGUON_BU.QUY_CHI_THUY
    f('phiTruSoDu', fundFee ? '0' : at('phiLayHd'))
    f('layQuyChiThuy', `${bu === NGUON_BU.QUY_CHI_THUY ? at('tienRuouBia') : '0'}+${fundFee ? at('phiLayHd') : '0'}`)
    f('tongTienDuaChiThuy', `${at('giaoTienChiThuy')}+${at('duaTienCqTraThangChoChiThuy')}`)
    f('duLyThuyet', `${prev('duLyThuyet')}+${at('tamUngTuCq')}-${at('hoanTamUng')}-${at('hoanUngTienMat')}`)
    f('phatSinhThucTe', `${at('tamUngTuCq')}-${at('giaoTienChiThuy')}-${at('phiTruSoDu')}-${at('hoanUngTienMat')}-${actualRefund ? `(${at('tongTien')}-${excluded})` : '0'}`)
    f('duThucTe', `${prev('duThucTe')}+${at('phatSinhThucTe')}`)
    f('duDangCam', `${prev('duDangCam')}+${at('phatSinhThucTe')}+${at('phiTruSoDu')}-${!actualRefund && r.trangThaiTtPhi === TRANG_THAI.PHI_DA_TRA ? at('phiTruSoDu') : '0'}`)
    const directChange = !direct ? '0' : actual ? `-(${at('tienRuouBia')}-${excluded})` : at('cqTraThang')
    f('duTienCqTraThang', `${prev('duTienCqTraThang')}+(${directChange})-${at('duaTienCqTraThangChoChiThuy')}`)
    f('duChiTiepKhachThucTe', `${prev('duChiTiepKhachThucTe')}+${actual ? at('cqTraThang') : '0'}`)
    f('tongLayQuyChiThuy', `${prev('tongLayQuyChiThuy')}+${at('layQuyChiThuy')}`)
    cells.thanhToan.value = soTienThanhToan(r)
    cells.phiTruSoDu.value = fundFee ? 0 : r.phiLayHd
    cells.phatSinhThucTe.value = r.tamUngTuCq - r.giaoTienChiThuy - cells.phiTruSoDu.value - r.hoanUngTienMat
      - (actualRefund ? r.tongTien - (bu === NGUON_BU.SO_DU ? 0 : r.tienRuouBia) : 0)
    f('duHiepDangCam', `${at('duTienCqTraThang')}+${at('duDangCam')}`)
    return cells
  })
  function formula(row: DongNhatKy, id: string): string | undefined {
    if (!(COT_TINH as readonly string[]).includes(id)) return
    const ref = (r: GiaoDichTinh) => {
      const n = byId.get(r.id)
      if (!n) throw new Error('Thiếu lịch sử tài chính cho giao dịch Excel')
      return address(r, id)
    }
    if (row.gopHoiNghi) {
      const groupId = row.gopHoiNghi.hoiNghiId
      const children = byConference.get(groupId) ?? []
      if (!children.length) throw new Error('Thiếu giao dịch con Hội nghị')
      if ((COT_SO_DU as readonly string[]).includes(id)) return ref(children[children.length - 1])
      // SUMIF keeps large interleaved conferences below Excel's formula length limit.
      const range = (cot: string) => lienKetO(TEN_SHEET_NGUON, `${technicalAddress(cot, firstRow)}:${technicalAddress(cot, rows.length + firstRow - 1)}`)
      return `SUMIF(${range('nhomHoiNghi')},${conferenceNumbers.get(groupId)},${range(id)})`
    }
    const n = byId.get(row.id)
    if (!n) throw new Error('Thiếu lịch sử tài chính cho giao dịch Excel')
    // Raw amounts remain editable on the visible sheet.
    const input = source(row, id)
    const cell = data[n - firstRow][id as CotTinh]
    if (input && cell.formula === input) return undefined
    // Put the actual arithmetic in displayed journal cells, not a cross-sheet lookup.
    return input === ref(row) ? cell.formula : ref(row)
  }
  const technicalData = data.map((cells, i) => Object.fromEntries(COT_TINH.map(id => {
    const canonical = address(rows[i], id)
    const technical = lienKetO(TEN_SHEET_NGUON, technicalAddress(id, i + firstRow))
    return [id, canonical === technical ? cells[id] : { value: cells[id].value, formula: canonical }]
  })) as Record<CotTinh, OSo>)
  return { rows, data: technicalData, formula, technicalAddress }
}
