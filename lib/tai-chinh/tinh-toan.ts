import { CO_SO_TINH_PHI, HINH_THUC, NGUON_BU, TRANG_THAI, type GiaoDichTho, type GiaoDichTinh, type ThamSoTinh } from './kieu'
import { coTinhPhiMacDinh } from './hinh-thuc'
import { soTienThanhToan } from './tien-thanh-toan'
import { tinhTacDong } from './tac-dong-nhat-ky'
import { chuanHoaTongTien } from './tong-tien'
export type { GiaoDichTho, GiaoDichTinh } from './kieu'
export function tinhToan(ds: readonly GiaoDichTho[], thamSo: ThamSoTinh = { tyLePhiChung: 0.15, tyLeTheoNguoi: {} }): GiaoDichTinh[] {
  const daSap = [...ds].sort((a,b) => a.ngay.localeCompare(b.ngay) || a.soThuTu-b.soThuTu || a.taoLuc.localeCompare(b.taoLuc) || a.id.localeCompare(b.id))
  let lyThuyet=0, thucTe=0, dangCam=0, duTienCqTraThang=0, duChiTiepKhachThucTe=0, tongLayQuyChiThuy=0
  const ketQua: GiaoDichTinh[] = daSap.map(tho => {
    const gd = chuanHoaTongTien(tho)
    const hopLe=gd.trangThaiHd===TRANG_THAI.HOP_LE, tienRong=soTienThanhToan(gd)
    const hoanTamUng=hopLe&&gd.hinhThuc===HINH_THUC.HOAN_TAM_UNG?tienRong:0
    const cqTraThang=hopLe&&gd.hinhThuc===HINH_THUC.CQ_TRA_THANG?tienRong:0
    const chiThucTe=gd.chiThucTe === true
    const laHoanTamUngChiThucTe=hopLe&&chiThucTe&&gd.hinhThuc===HINH_THUC.HOAN_TAM_UNG
    const laCqTraThangChiThucTe=hopLe&&chiThucTe&&gd.hinhThuc===HINH_THUC.CQ_TRA_THANG
    // Nguồn bù Tiền không được thanh toán của dòng Chi thực tế: mặc định trừ ở Dư TƯ
    // thực tế (hoàn tạm ứng) / Dư tiền CQ trả thẳng; quỹ chị Thúy thì ghi vào cột riêng;
    // tự chịu thì không trừ vào đâu. Hai lựa chọn sau đều không trừ ở số dư.
    const nguonBu=laHoanTamUngChiThucTe||laCqTraThangChiThucTe ? gd.nguonBuChiThucTe ?? NGUON_BU.SO_DU : NGUON_BU.SO_DU
    const khongTruSoDu=nguonBu===NGUON_BU.SO_DU?0:gd.tienRuouBia
    const tongTienChiThucTeHoanUng=laHoanTamUngChiThucTe?gd.tongTien-khongTruSoDu:0
    const thayDoiTienCqTraThang=hopLe&&gd.hinhThuc===HINH_THUC.CQ_TRA_THANG
      ? (chiThucTe ? -(gd.tienRuouBia-khongTruSoDu) : cqTraThang)
      : 0
    const duaTienCqTraThangChoChiThuy=gd.hinhThuc===HINH_THUC.DUA_TIEN_CQ_TRA_THANG_CHO_CHI_THUY
      ? gd.duaTienCqTraThangChoChiThuy ?? 0
      : 0
    const tyLe=gd.nguoiLayHdId ? thamSo.tyLeTheoNguoi[gd.nguoiLayHdId] ?? thamSo.tyLePhiChung : thamSo.tyLePhiChung
    const coTinhPhi=gd.coTinhPhi ?? coTinhPhiMacDinh(gd.hinhThuc, gd.trangThaiTtPhi, chiThucTe)
    const coHoaDonTinhPhi=gd.hinhThuc===HINH_THUC.HOAN_TAM_UNG || gd.hinhThuc===HINH_THUC.CQ_TRA_THANG
    // Mặc định giữ cách tính cũ theo Tổng tiền; chỉ dùng số Hoàn/thanh toán
    // (đã áp dụng lựa chọn làm tròn) khi giao dịch chọn rõ cơ sở đó.
    const coSoPhi=gd.coSoTinhPhi===CO_SO_TINH_PHI.TIEN_DUOC_THANH_TOAN?tienRong:gd.tongTien
    const phiLayHd=coTinhPhi && coHoaDonTinhPhi ? gd.phiLayHdGhiDe ?? Math.round(coSoPhi*tyLe) : 0
    // Phí của giao dịch con thuộc Hội nghị có nguồn Quỹ Chị Thúy là khoản
    // quỹ chi riêng: vẫn hiển thị đầy đủ, nhưng không làm giảm các số dư CQ.
    const phiTuQuy=gd.hoiNghiNguonPhi===NGUON_BU.QUY_CHI_THUY ? phiLayHd : 0
    const phiTruSoDu=phiLayHd-phiTuQuy
    const phiDaTra=gd.trangThaiTtPhi===TRANG_THAI.PHI_DA_TRA?phiTruSoDu:0
    const layQuyChiThuy=(nguonBu===NGUON_BU.QUY_CHI_THUY?gd.tienRuouBia:0)+phiTuQuy
    lyThuyet+=gd.tamUngTuCq-hoanTamUng-gd.hoanUngTienMat
    // Cộng dồn riêng mỗi số dư từ dòng trước, giữ nguyên chênh lệch phí đã có.
    // Chi thực tế hoàn tạm ứng trừ toàn bộ Tổng tiền; phí HĐ được cộng lại vào
    // phần phát sinh đang cầm của dòng này, không gán lại số dư đang cầm.
    // Các giao dịch khác vẫn chỉ trừ phí đã trả khỏi tiền đang cầm.
    // Tiền hoàn sửa tay/làm tròn chỉ dùng cho dư lý thuyết ở trên.
    const phatSinhThucTe=gd.tamUngTuCq-gd.giaoTienChiThuy-phiTruSoDu-gd.hoanUngTienMat-tongTienChiThucTeHoanUng
    const phiCongLaiDangCam=laHoanTamUngChiThucTe?phiTruSoDu:phiTruSoDu-phiDaTra
    thucTe+=phatSinhThucTe
    dangCam+=phatSinhThucTe+phiCongLaiDangCam
    duTienCqTraThang+=thayDoiTienCqTraThang-duaTienCqTraThangChoChiThuy
    // Chỉ để theo dõi: cộng dồn Tiền được hoàn/thanh toán của CQ trả thẳng hợp lệ có
    // Chi thực tế, kể cả dữ liệu cũ. Không làm thay đổi các số dư khác.
    if(chiThucTe) duChiTiepKhachThucTe+=cqTraThang
    tongLayQuyChiThuy+=layQuyChiThuy
    const tongTienDuaChiThuy=gd.giaoTienChiThuy+duaTienCqTraThangChoChiThuy
    const duHiepDangCam=duTienCqTraThang+dangCam
    return {...gd,duaTienCqTraThangChoChiThuy,hoanTamUng,cqTraThang,phiLayHd,duTienCqTraThang,duChiTiepKhachThucTe,layQuyChiThuy,tongLayQuyChiThuy,tongTienDuaChiThuy,duLyThuyet:lyThuyet,duThucTe:thucTe,duDangCam:dangCam,duHiepDangCam}
  })
  return ketQua.map((row, i) => ({ ...row, tacDong: tinhTacDong(row, ketQua[i - 1]) }))
}
