import { describe, expect, it } from 'vitest'
import { HINH_THUC, DS_HINH_THUC, TRANG_THAI, type GiaoDichTho } from './kieu'
import { tinhToan } from './tinh-toan'
import { gomHoiNghi } from './gom-hoi-nghi'
import { MAU_HINH_THUC, MAU_KHOAN_TIEN, cacMauTacDong, coSoDuTruoc, mauNenTacDong, nenNhieuMau, noiDungTacDong } from './tac-dong-nhat-ky'

function dong(phan: Partial<GiaoDichTho> = {}): GiaoDichTho {
  return { id: 'a', ngay: '2026-01-01', soThuTu: 1, taoLuc: '2026-01-01T00:00:00Z', noiDung: '', kyHieuHd: null, soHd: null, loaiHd: null,
    trangThaiHd: 'Hợp lệ', hinhThuc: HINH_THUC.TAM_UNG_THEM, tongTien: 0, tienRuouBia: 0,
    tamUngTuCq: 0, giaoTienChiThuy: 0, hoanUngTienMat: 0, nguoiDeNghiId: null, nguoiDeNghiTen: null,
    nguoiLayHdId: null, nguoiLayHdTen: null, phiLayHdGhiDe: null, coTinhPhi: false, trangThaiTtPhi: 'Không phát sinh',
    ghiChu: null, donViId: null, donViTen: null, hinhThucThanhToan: null, taiKhoanNhan: null, coHoaDon: false, coChuyenKhoan: false, ...phan }
}
describe('tác động nhật ký', () => {
  it('không tô Tổng tiền/tiền không thanh toán; chỉ số dư có tooltip dù trước bằng 0', () => {
    const [r] = tinhToan([dong({ hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 1000, tienRuouBia: 100, coTinhPhi: true })])
    expect(mauNenTacDong(r.tacDong?.tongTien)).toBeUndefined()
    expect(mauNenTacDong(r.tacDong?.tienRuouBia)).toBeUndefined()
    for (const t of Object.values(r.tacDong!)) expect(coSoDuTruoc(t)).toBe(t.luyKe)
    expect(coSoDuTruoc(r.tacDong?.duLyThuyet)).toBe(true)
    expect(coSoDuTruoc(r.tacDong?.phiLayHd)).toBe(false)
    expect(coSoDuTruoc(undefined)).toBe(false)
  })
  it('không tô ô 0đ, kể cả khi giao dịch làm số dư từ dương về 0', () => {
    const rows = tinhToan([
      dong({ id: 'advance', tamUngTuCq: 200 }),
      dong({ id: 'return', soThuTu: 2, hinhThuc: HINH_THUC.NOP_HOAN_CQ, hoanUngTienMat: 200 }),
    ])
    for (const col of ['duLyThuyet', 'duThucTe', 'duDangCam', 'duHiepDangCam'] as const) {
      const impact = rows[1].tacDong?.[col]
      expect(impact).toMatchObject({ truoc: 200, tacDong: -200, sau: 0 })
      expect(mauNenTacDong(impact)).toBeUndefined()
      expect(cacMauTacDong(impact)).toEqual([])
      expect(nenNhieuMau(impact)).toBeUndefined()
    }
    expect(rows[1].tacDong?.phiLayHd).toBeUndefined()
    expect(mauNenTacDong(rows[0].tacDong?.tamUngTuCq)).toBe('#DBEAFE')
  })
  it('Hội nghị có số dư dương nhưng tác động tổng 0 cũng không tô', () => {
    const rows = tinhToan([
      dong({ id: 'opening', tamUngTuCq: 1000 }),
      dong({ id: 'plus', soThuTu: 2, tamUngTuCq: 200, hoiNghiId: 'h' }),
      dong({ id: 'minus', soThuTu: 3, hinhThuc: HINH_THUC.NOP_HOAN_CQ, hoanUngTienMat: 200, hoiNghiId: 'h' }),
    ])
    const impact = gomHoiNghi(rows).find(row => row.gopHoiNghi)!.tacDong?.duLyThuyet
    expect(impact).toMatchObject({ truoc: 1000, tacDong: 0, sau: 1000 })
    expect(cacMauTacDong(impact)).toEqual([])
    expect(noiDungTacDong(impact!)).toContain('(Tạm ứng từ cơ quan)')
  })
  it('phí, hoàn ứng, CQ trả thẳng có ba màu khác nhau cả trên dòng Hội nghị', () => {
    const rows = tinhToan([
      dong({ id: 'a', hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 1000, coTinhPhi: true, hoiNghiId: 'hn' }),
      dong({ id: 'b', soThuTu: 2, hinhThuc: HINH_THUC.CQ_TRA_THANG, tongTien: 2000, coTinhPhi: true, hoiNghiId: 'hn' }),
    ])
    const hn = gomHoiNghi(rows).find(r => r.gopHoiNghi)!
    for (const cot of ['phiLayHd', 'hoanTamUng', 'cqTraThang'] as const) expect(mauNenTacDong(hn.tacDong?.[cot])).toBe(MAU_KHOAN_TIEN[cot])
    expect(new Set(Object.values(MAU_KHOAN_TIEN)).size).toBe(3)
    expect(mauNenTacDong(rows[0].tacDong?.phiLayHd)).not.toBe(mauNenTacDong(rows[0].tacDong?.hoanTamUng))
  })
  it.each([
    [HINH_THUC.TAM_UNG_THEM, { tamUngTuCq: 100 }, 'duDangCam', 100],
    [HINH_THUC.GIAO_CHI_THUY, { giaoTienChiThuy: 100 }, 'duDangCam', -100],
    [HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY, { duaTienCqTraThangChoChiThuy: 100 }, 'duTienCqTraThang', -100],
    [HINH_THUC.NOP_HOAN_CQ, { hoanUngTienMat: 100 }, 'duLyThuyet', -100],
    [HINH_THUC.HOAN_TAM_UNG, { tongTien: 100 }, 'duLyThuyet', -100],
    [HINH_THUC.CQ_TRA_THANG, { tongTien: 100 }, 'duTienCqTraThang', 100],
  ] as const)('%s chỉ tác động cột liên quan', (hinhThuc, tien, cot, delta) => {
    const [r] = tinhToan([dong({ ...tien, hinhThuc })])
    expect(r.tacDong?.[cot]).toMatchObject({ truoc: 0, tacDong: delta, sau: delta })
    expect(r.tacDong?.tongTien).toMatchObject({ truoc: 0, tacDong: 100, sau: 100, luyKe: false })
    expect(r.tacDong?.tongLayQuyChiThuy).toBeUndefined()
  })
  it('phân rã số dư theo đúng các khoản và giữ nhiều màu khi các khoản bù trừ', () => {
    const rows = tinhToan([
      dong({ id: 'advance', tamUngTuCq: 1_000_000 }),
      dong({ id: 'refund', soThuTu: 2, hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 300_000,
        tienRuouBia: 50_000, coTinhPhi: true, chiThucTe: true, nguonBuChiThucTe: 'so_du' }),
      dong({ id: 'paid', soThuTu: 3, hinhThuc: HINH_THUC.CQ_TRA_THANG, tongTien: 500_000,
        tienRuouBia: 40_000, chiThucTe: true, coTinhPhi: true, trangThaiTtPhi: TRANG_THAI.PHI_DA_TRA }),
    ])
    for (const row of rows) for (const cot of ['duLyThuyet', 'duThucTe', 'duDangCam', 'duHiepDangCam', 'duTienCqTraThang', 'duChiTiepKhachThucTe', 'tongLayQuyChiThuy'] as const) {
      const impact = row.tacDong?.[cot]
      if (impact) expect(impact.khoan!.reduce((sum, item) => sum + item.tacDong, 0), `${row.id} ${cot}`).toBe(impact.tacDong)
    }
    const actual = rows[1].tacDong!.duThucTe!
    expect(actual.khoan).toMatchObject([
      { ten: 'Phí hóa đơn', tacDong: -45_000, mau: MAU_KHOAN_TIEN.phiLayHd },
      { ten: 'Chi thực tế (Hoàn ứng)', tacDong: -300_000, mau: MAU_KHOAN_TIEN.hoanTamUng },
    ])
    expect(cacMauTacDong(actual)).toHaveLength(2)
    expect(nenNhieuMau(actual)).toContain('linear-gradient(')
    expect(noiDungTacDong(actual)).toMatch(/-45\.000\s*₫ \(Phí hóa đơn\)/)
    expect(noiDungTacDong(actual)).toMatch(/-300\.000\s*₫ \(Chi thực tế \(Hoàn ứng\)\)/)
    expect(rows[2].tacDong?.duTienCqTraThang?.khoan?.[0]).toMatchObject({ ten: 'Tiền không được thanh toán (CQ trả thẳng)', tacDong: -40_000 })
  })
  it('Hội nghị giữ cả tác động cộng và trừ khi số dư tổng không đổi', () => {
    const rows = tinhToan([
      dong({ id: 'plus', tamUngTuCq: 200, hoiNghiId: 'h' }),
      dong({ id: 'minus', soThuTu: 2, hinhThuc: HINH_THUC.NOP_HOAN_CQ, hoanUngTienMat: 200, hoiNghiId: 'h' }),
    ])
    const aggregate = gomHoiNghi(rows).find(row => row.gopHoiNghi)!
    const impact = aggregate.tacDong!.duLyThuyet!
    expect(impact.tacDong).toBe(0)
    expect(impact.khoan).toMatchObject([{ ten: 'Tạm ứng từ cơ quan', tacDong: 200 }, { ten: 'Nộp hoàn CQ', tacDong: -200 }])
    expect(cacMauTacDong(impact)).toEqual([])
    expect(nenNhieuMau(impact)).toBeUndefined()
    expect(noiDungTacDong(impact)).toContain('(Nộp hoàn CQ)')
  })

  it('giữ trước/sau sau lọc và đảo thứ tự hiển thị', () => {
    const rows = tinhToan([dong({ tamUngTuCq: 1000 }), dong({ id: 'b', soThuTu: 2, hinhThuc: HINH_THUC.NOP_HOAN_CQ, hoanUngTienMat: 200 })])
    expect(rows.slice(1).reverse()[0].tacDong?.duDangCam).toMatchObject({ truoc: 1000, tacDong: -200, sau: 800 })
    expect(rows[1].tacDong?.duTienCqTraThang).toBeUndefined()
    expect(noiDungTacDong(rows[0].tacDong!.duDangCam!)).toContain('Tác động: +')
  })
  it('Nộp hoàn CQ giảm đúng bốn số dư, không giảm quỹ CQ và giữ tác động dòng sau', () => {
    const rows = tinhToan([
      dong({ id: 'advance', tamUngTuCq: 1000 }),
      dong({ id: 'cq', soThuTu: 2, hinhThuc: HINH_THUC.CQ_TRA_THANG, tongTien: 500 }),
      dong({ id: 'return', soThuTu: 3, hinhThuc: HINH_THUC.NOP_HOAN_CQ, hoanUngTienMat: 200 }),
      dong({ id: 'later', soThuTu: 4, hinhThuc: HINH_THUC.GIAO_CHI_THUY, giaoTienChiThuy: 50 }),
    ])
    expect(rows[2].tongTien).toBe(200)
    for (const cot of ['duLyThuyet', 'duThucTe', 'duDangCam', 'duHiepDangCam'] as const) {
      expect(rows[2][cot]).toBe(rows[1][cot] - 200)
      expect(rows[2].tacDong?.[cot]).toMatchObject({ truoc: rows[1][cot], tacDong: -200, sau: rows[2][cot] })
    }
    expect(rows[2].duTienCqTraThang).toBe(500)
    expect(rows[3].duHiepDangCam).toBe(1250)
    expect(rows[0].tamUngTuCq).toBe(1000)
  })
  it('phí và Chi thực tế dùng chính số dư tính toán', () => {
    const [r] = tinhToan([dong({ hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 1000, chiThucTe: true, coTinhPhi: true })])
    expect(r.tacDong?.phiLayHd?.sau).toBe(150)
    expect(r.tacDong?.duThucTe?.tacDong).toBe(-1150)
    expect(r.tacDong?.duDangCam?.tacDong).toBe(-1000)
  })
  it('Hội nghị không lấy delta của giao dịch xen kẽ', () => {
    const rows = tinhToan([
      dong({ id: 'a', hinhThuc: HINH_THUC.HOAN_TAM_UNG, tongTien: 100, hoiNghiId: 'hn' }),
      dong({ id: 'x', soThuTu: 2, tamUngTuCq: 1000 }),
      dong({ id: 'b', soThuTu: 3, hinhThuc: HINH_THUC.CQ_TRA_THANG, tongTien: 200, hoiNghiId: 'hn' }),
    ])
    const hn = gomHoiNghi(rows).find(r => r.gopHoiNghi)!
    expect(hn.tacDong?.duLyThuyet).toMatchObject({ truoc: 1000, tacDong: -100, sau: 900 })
    expect(hn.tacDong?.duTienCqTraThang?.tacDong).toBe(200)
    expect(hn.tacDong?.tongTien?.sau).toBe(300)
    expect(hn.tacDong?.tamUngTuCq).toBeUndefined()
  })
  it('mọi hình thức có nền nhạt với độ tương phản chữ đen tối thiểu 7:1', () => {
    for (const color of [...DS_HINH_THUC.map(ht => MAU_HINH_THUC[ht]), ...Object.values(MAU_KHOAN_TIEN)]) {
      expect(color).toMatch(/^#[0-9A-F]{6}$/)
      const rgb = color.slice(1).match(/../g)!.map(h => parseInt(h, 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
      const l = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
      expect((l + .05) / .05).toBeGreaterThanOrEqual(7)
    }
  })
})
