import type { DongNhatKy, GiaoDichTinh, ThamSoTinh } from '@/lib/tai-chinh/kieu'
import { cotNhatKy, resolveCotNhatKy, type Cot, type CotId, type TuyChonCot } from './cot-nhat-ky'
import { cacMauTacDong, coSoDuTruoc, mauArgb, noiDungTacDong } from '@/lib/tai-chinh/tac-dong-nhat-ky'
import { COT_TINH, diaChi, lienKetO, taoSoTinh } from './xuat-nhat-ky-excel-formulas'

type CotXuatId = Exclude<CotId, 'thaoTac'>
type CotXuat = Omit<Cot, 'id'> & { id: CotXuatId }
type GiaTriExcel = string | number | Date
type ThuVienXlsx = typeof import('xlsx')

export type TepXuatNhatKy = {
  id: string
  giaoDichId: string
  loai: string
  tenGoc: string
  mime: string
  duongDan: string
  zipPath: string
  tonTai: boolean
}

export const DINH_DANG_NGAY_EXCEL = 'dd/mm/yyyy'
export const DINH_DANG_TIEN_VND_EXCEL = '#,##0 "VND"'

// Thao tác là các nút UI, không phải dữ liệu nhật ký. Giữ đủ cột nguồn;
// builders áp dụng thứ tự, chiều rộng và cờ ẩn từ layout mà không xoá cột.
export const cotXuatNhatKy = cotNhatKy.filter(c => c.id !== 'thaoTac') as readonly CotXuat[]

function ngayExcel(value: string): Date {
  const [nam, thang, ngay] = value.split('-').map(Number)
  return new Date(Date.UTC(nam, thang - 1, ngay))
}

// Một ô bắt đầu bằng =, +, - hoặc @ có thể bị Excel hiểu là công thức. Nhật ký
// có nội dung người dùng nhập nên luôn ghi những giá trị này dưới dạng văn bản.
function vanBanExcel(value: string): string {
  return /^[=+\-@]/.test(value) ? "'" + value : value
}

function chungTu(row: GiaoDichTinh): string {
  // Dòng gộp Hội nghị không có số hóa đơn riêng; giống bảng nhật ký, chỉ đếm số hóa đơn con.
  const gop = (row as DongNhatKy).gopHoiNghi
  if (gop) return gop.soHoaDon ? gop.soHoaDon + ' hóa đơn' : '—'
  const phan = [
    row.kyHieuHd ? 'Ký hiệu: ' + row.kyHieuHd : '',
    row.soHd ? 'Số HĐ: ' + row.soHd : '',
  ].filter(Boolean)
  return phan.join('\n') || '—'
}

export function giaTriXuatNhatKy(row: GiaoDichTinh, id: CotXuatId): GiaTriExcel {
  switch (id) {
    case 'ngay': return ngayExcel(row.ngay)
    case 'hoiNghi': return vanBanExcel(row.hoiNghiTen ?? '—')
    case 'noiDung': return vanBanExcel(row.ghiChu ? row.noiDung + '\nGhi chú: ' + row.ghiChu : row.noiDung)
    case 'donVi': return vanBanExcel(row.donViTen ?? '—')
    case 'nguoiDeNghi': return vanBanExcel(row.nguoiDeNghiTen ?? '—')
    case 'nguoiLayHd': return vanBanExcel(row.nguoiLayHdTen ?? '—')
    case 'chungTu': return vanBanExcel(chungTu(row))
    case 'trangThaiTtPhi': return vanBanExcel(row.trangThaiTtPhi)
    case 'hinhThuc': return vanBanExcel(row.hinhThuc)
    case 'tongTien': return row.tongTien
    case 'tienRuouBia': return row.tienRuouBia
    case 'hoanTamUng': return row.hoanTamUng
    case 'cqTraThang': return row.cqTraThang
    case 'duaTienCqTraThangChoChiThuy': return row.duaTienCqTraThangChoChiThuy
    case 'duTienCqTraThang': return row.duTienCqTraThang
    case 'duChiTiepKhachThucTe': return row.duChiTiepKhachThucTe
    case 'layQuyChiThuy': return row.layQuyChiThuy
    case 'tongLayQuyChiThuy': return row.tongLayQuyChiThuy
    case 'phiLayHd': return row.phiLayHd
    case 'tamUngTuCq': return row.tamUngTuCq
    case 'giaoTienChiThuy': return row.giaoTienChiThuy
    case 'tongTienDuaChiThuy': return row.tongTienDuaChiThuy
    case 'hoanUngTienMat': return row.hoanUngTienMat
    case 'duLyThuyet': return row.duLyThuyet
    case 'duThucTe': return row.duThucTe
    case 'duDangCam': return row.duDangCam
    case 'duHiepDangCam': return row.duHiepDangCam
    case 'tep': return vanBanExcel('Hóa đơn: ' + (row.coHoaDon ? 'Có' : 'Chưa có') + '; Chuyển khoản: ' + (row.coChuyenKhoan ? 'Có' : 'Chưa có'))
  }
}

export function duLieuXuatNhatKy(rows: readonly GiaoDichTinh[]): GiaTriExcel[][] {
  return [
    cotXuatNhatKy.map(c => c.ten),
    ...rows.map(row => cotXuatNhatKy.map(c => giaTriXuatNhatKy(row, c.id))),
  ]
}

// For a filtered/sorted subset, pass the unfiltered calculated history and the
// parameters used by tinhToan, just like the server workbook builder.
export function taoWorkbookNhatKy(XLSX: ThuVienXlsx, rows: readonly GiaoDichTinh[], history: readonly GiaoDichTinh[] = rows, thamSo?: ThamSoTinh, tuyChon?: TuyChonCot) {
  const resolved = resolveCotNhatKy(tuyChon ?? { an: [], rong: {}, thuTu: cotNhatKy.map(c => c.id) })
  const exportCols = resolved.ordered.filter(c => c.id !== 'thaoTac') as readonly CotXuat[]
  const locations = new Map(rows.map((r, i) => [r.id, i + 2]))
  const formulaCols = exportCols
  const soTinh = taoSoTinh(history, (r, id) => {
    const n = locations.get(r.id)
    return n && formulaCols.some(c => c.id === id) ? lienKetO('Nhật ký giao dịch', diaChi(id, n, formulaCols)) : undefined
  }, thamSo, 2, exportCols.length + 1)
  const sheet = XLSX.utils.aoa_to_sheet([exportCols.map(c => c.ten), ...rows.map(row => exportCols.map(c => giaTriXuatNhatKy(row, c.id)))], {
    cellDates: true,
    dateNF: DINH_DANG_NGAY_EXCEL,
  })
  for (let cot = 0; cot < exportCols.length; cot += 1) {
    const header = sheet[XLSX.utils.encode_cell({ r: 0, c: cot })]
    if (header) header.s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1F4E78' } }, alignment: { wrapText: true, vertical: 'center' } }
  }
  for (let hang = 1; hang <= rows.length; hang += 1) {
    const row = rows[hang - 1]
    for (let cot = 0; cot < exportCols.length; cot += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r: hang, c: cot })]
      if (!cell) continue
      const impact = row.tacDong?.[exportCols[cot].id as keyof NonNullable<GiaoDichTinh['tacDong']>]
      const formula = soTinh.formula(row, exportCols[cot].id)
      if (formula) cell.f = formula
      if (exportCols[cot].id === 'ngay') cell.z = DINH_DANG_NGAY_EXCEL
      if (exportCols[cot].kieu === 'so') cell.z = DINH_DANG_TIEN_VND_EXCEL
      cell.s = { ...(cell.s ?? {}), alignment: { wrapText: true, vertical: 'center' } }
      if (hang % 2 === 0) cell.s.fill = { fgColor: { rgb: 'F8FAFC' } }
      const colors = cacMauTacDong(impact)
      if (colors.length === 1) cell.s.fill = { fgColor: { rgb: mauArgb(colors[0]).slice(2) } }
      else if (colors.length > 1) cell.s.fill = { type: 'gradient', gradient: 'angle', degree: 135,
        stops: colors.flatMap((color, i) => [
          { position: i / colors.length, color: { rgb: mauArgb(color).slice(2) } },
          { position: (i + 1) / colors.length, color: { rgb: mauArgb(color).slice(2) } },
        ]) }
      if (coSoDuTruoc(impact)) cell.c = [{ a: 'Quản lý tạm ứng', t: noiDungTacDong(impact) }]
    }
  }
  sheet['!cols'] = exportCols.map(c => ({ wch: Math.max(12, Math.min(45, Math.round((tuyChon?.rong[c.id] ?? c.rong) / 8))), hidden: tuyChon?.an.includes(c.id) ?? false }))
  sheet['!rows'] = [{ hpt: 32 }, ...rows.map(() => ({ hpt: 30 }))]
  sheet['!autofilter'] = {
    ref: 'A1:' + XLSX.utils.encode_cell({ r: Math.max(0, rows.length), c: exportCols.length - 1 }),
  }

  // Keep the complete chronological ledger on this sheet, outside the print/filter area.
  COT_TINH.forEach(id => { sheet[soTinh.technicalAddress(id, 1)] = { t: 's', v: id } })
  soTinh.data.forEach((cells, i) => COT_TINH.forEach(id => {
    sheet[soTinh.technicalAddress(id, i + 2)] = { t: 'n', v: cells[id].value, ...(cells[id].formula ? { f: cells[id].formula } : {}) }
  }))
  sheet['!cols'].push({ hidden: true }, ...COT_TINH.map(() => ({ hidden: true })))
  sheet['!ref'] = 'A1:' + soTinh.technicalAddress(COT_TINH[COT_TINH.length - 1], Math.max(rows.length, history.length) + 1)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Nhật ký giao dịch')
  return workbook
}

export function tenTepNhatKy(now = new Date()): string {
  const ngay = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
  return 'nhat-ky-giao-dich-' + ngay + '.zip'
}

function tenTuHeader(value: string | null): string | null {
  if (!value) return null
  const match = /filename\*=UTF-8''([^;]+)/i.exec(value)
  if (match?.[1]) return decodeURIComponent(match[1])
  const fallback = /filename="?([^";]+)"?/i.exec(value)
  return fallback?.[1] ?? null
}

export async function xuatNhatKyExcel(rows: readonly GiaoDichTinh[], giaoDienId?: string, tuyChon?: TuyChonCot): Promise<void> {
  const response = await fetch('/api/giao-dich/xuat-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: rows.map(row => row.id), giaoDienId, tuyChon }),
  })
  if (!response.ok) throw new Error('Không thể xuất Excel.')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = tenTuHeader(response.headers.get('content-disposition')) ?? tenTepNhatKy()
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
