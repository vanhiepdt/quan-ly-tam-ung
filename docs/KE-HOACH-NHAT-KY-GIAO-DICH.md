# Kế hoạch triển khai: Nhật ký giao dịch

> **Mục đích:** Dùng làm checklist triển khai cho Opus. Opus phải cập nhật trực tiếp các ô `[ ]` thành `[x]` sau khi hoàn thành và kiểm chứng từng nhiệm vụ.
>
> **Phạm vi:** Bỏ hiển thị Trạng thái hóa đơn, chuẩn hóa Tổng tiền, bôi màu các ô bị tác động, tooltip trước/tác động/sau trên web, và xuất Excel bằng công thức thật kèm màu và ghi chú.
>
> **Cập nhật bổ sung 2026-12-07:** Phần xuất Excel hiện thực hiện trực tiếp trên sheet `Nhật ký giao dịch`; không còn sheet `Tính toán toàn sổ`. Các công thức kỹ thuật cần cho toàn bộ lịch sử được đặt trong vùng cột kỹ thuật ẩn trên chính sheet này, nên vẫn tính đúng khi người dùng lọc hoặc đảo thứ tự hiển thị. Bố cục cột được lưu thành các giao diện có tên trong migration `031_giao_dien_nhat_ky.sql`; mỗi tài khoản có đúng một giao diện mặc định, giao diện đang chọn quyết định cột web và cột Excel (cột không chọn vẫn được xuất nhưng đặt ẩn). Các cột tài chính mới đều có trong `Tùy chỉnh cột nhật ký`. Đã kiểm chứng bằng 32 bước E2E, Excel desktop thật và dữ liệu local khôi phục; migration 031 chỉ mới áp dụng trên local, chưa áp dụng VPS.
>

> **Giả định nghiệp vụ đã chốt:**
> - Chỉ ẩn `Trạng thái hóa đơn` khỏi bảng web và Excel. Vẫn giữ trường database và logic cũ để bảo toàn số dư lịch sử.
> - Màu mặc định theo Hình thức giao dịch; riêng Phí HĐ xanh lá nhạt, Hoàn ứng vàng nhạt, CQ trả thẳng hồng nhạt, kể cả trên dòng Hội nghị. Tổng tiền và Tiền không được thanh toán không bôi màu tác động.
> - Tooltip web chỉ áp dụng cho ô số dư lũy kế bị tác động; ô phát sinh không có số dư trước thì không có tooltip. Số dư trước bằng 0 vẫn hợp lệ.
> - `Nộp hoàn CQ` dùng trường `hoan_ung_tien_mat` làm khoản giảm số dư tạm ứng.
> - Các giao dịch nội bộ phải có `Tổng tiền` bằng số tiền tương ứng.
> - Excel dùng công thức thật ở các ô suy ra và các ô số dư lũy kế.
> - Excel dùng comment/note trước, tác động và sau chỉ cho ô số dư lũy kế bị tác động; ô phát sinh không gắn note.

---

## Bổ sung: Giao diện có tên và Excel cùng sheet — 2026-12-07

Phần này thay thế các mô tả kiến trúc sheet tính toán riêng trong nhật ký triển khai lịch sử bên dưới.

- [x] Công thức nghiệp vụ nằm trực tiếp trong các ô suy ra của sheet Nhật ký giao dịch; vùng kỹ thuật ẩn trên cùng sheet giữ đầy đủ lịch sử tài chính, không tính số dư từ tập dòng đã lọc.
- [x] Giao diện theo từng tài khoản: tạo từ bố cục hiện tại, đổi tên, chọn, đặt mặc định và xóa giao diện không mặc định. Tối đa 20 giao diện; tên không trùng, dài 1–80 ký tự; thao tác máy chủ xác thực quyền sở hữu.
- [x] Web và Excel dùng chung danh sách/thứ tự/độ rộng/cột ẩn. Các cột tiền mới đều bật/tắt được trong Cài đặt.
- [x] Đổi tên giữ nguyên bản nháp cột; khóa vùng chỉnh khi đang tạo/xóa/đổi tên. Lỗi tự lưu có nút thử lại và bỏ thay đổi chưa lưu.
- [x] TypeScript đạt; 88 file test đạt, 1 file bỏ qua; 1.008 test đạt, 4 test bỏ qua theo điều kiện (3 integration migration 030 và 1 fixture Excel tùy chọn).
- [x] E2E trên PostgreSQL cô lập đạt 32 kiểm tra, bao gồm bản nháp sau đổi tên, tạo/đổi tên/mặc định/xóa và xuất bằng giao diện không mặc định.
- [x] Excel desktop thật tính lại đúng: bản đầy đủ kiểm 630 giá trị, bản lọc/sắp xếp kiểm 54 giá trị, bản rỗng mở được; sửa nguồn +1.000 cập nhật đúng bốn số dư tạm ứng. Không còn sheet Tính toán toàn sổ.
- [x] Build production đạt; còn 7 cảnh báo tracing filesystem đã có, không phải lỗi biên dịch.
- [x] Sao lưu database local trước migration 031; migration đạt. Kiểm tra local khôi phục giữ nguyên 104 giao dịch/79 hoạt động; mỗi tài khoản có đúng một mặc định; trang Nhật ký/Cài đặt và API xuất Excel có xác thực hoạt động.
- [ ] Chạy migration 030/031 và triển khai lên VPS. Không thay database production bằng bản local khôi phục.

## 0. Quy tắc làm việc bắt buộc cho Opus

- [x] Đọc `CLAUDE.md` và `AGENTS.md` trước khi sửa mã.
- [x] Đọc hướng dẫn Next.js hiện hành trong `node_modules/next/dist/docs/` trước khi viết mã theo yêu cầu của dự án.
- [x] Đọc toàn bộ các file liên quan trước khi chỉnh sửa.
- [x] Không xóa hoặc sửa các file người dùng chưa yêu cầu.
- [x] Không commit hoặc push nếu chưa được yêu cầu.
- [x] Không thay đổi logic `trang_thai_hd` ngoài phạm vi đã chốt.
- [x] Không tạo trường database mới cho “Nộp hoàn CQ” nếu chưa phát hiện dữ liệu hiện tại không thể dùng chung `hoan_ung_tien_mat`.
- [x] Không dùng số dư sau filter để tính lại số dư. Số dư phải được tính trên toàn bộ chuỗi giao dịch theo thứ tự tài chính.
- [x] Sau mỗi nhóm nhiệm vụ, cập nhật checklist trong chính file này.
- [x] Không đánh dấu `[x]` nếu chưa có kiểm chứng tương ứng.
- [x] Nếu phát hiện giả định sai hoặc dữ liệu bất thường, dừng nhóm nhiệm vụ phụ thuộc vào giả định đó, ghi rõ lý do ngay dưới nhiệm vụ, nhưng tiếp tục các nhiệm vụ độc lập.

---

## 1. Khảo sát và lập bản đồ hiện trạng

### 1.1. Đọc các file nguồn chính

- [x] Đọc [app/giao-dich/cot-nhat-ky.ts](../app/giao-dich/cot-nhat-ky.ts).
- [x] Đọc [app/giao-dich/bang-nhat-ky.tsx](../app/giao-dich/bang-nhat-ky.tsx).
- [x] Đọc [lib/tai-chinh/kieu.ts](../lib/tai-chinh/kieu.ts).
- [x] Đọc [lib/tai-chinh/tinh-toan.ts](../lib/tai-chinh/tinh-toan.ts).
- [x] Đọc [lib/tai-chinh/du-lieu.ts](../lib/tai-chinh/du-lieu.ts).
- [x] Đọc [lib/validation/giao-dich.ts](../lib/validation/giao-dich.ts).
- [x] Đọc [lib/tai-chinh/tao-giao-dich.ts](../lib/tai-chinh/tao-giao-dich.ts).
- [x] Đọc [lib/tai-chinh/sua-giao-dich.ts](../lib/tai-chinh/sua-giao-dich.ts).
- [x] Đọc [app/giao-dich/actions.ts](../app/giao-dich/actions.ts).
- [x] Đọc [app/giao-dich/form.tsx](../app/giao-dich/form.tsx).
- [x] Đọc [app/giao-dich/sua-giao-dich.tsx](../app/giao-dich/sua-giao-dich.tsx).
- [x] Đọc [app/giao-dich/xuat-nhat-ky-excel.ts](../app/giao-dich/xuat-nhat-ky-excel.ts).
- [x] Đọc [app/giao-dich/xuat-nhat-ky-excel-server.ts](../app/giao-dich/xuat-nhat-ky-excel-server.ts).
- [x] Đọc [app/api/giao-dich/xuat-excel/route.ts](../app/api/giao-dich/xuat-excel/route.ts).
- [x] Đọc các migration liên quan trong [db/migrations/](../db/migrations/).
- [x] Đọc các test hiện có cho tính toán, cột nhật ký và Excel.

### 1.2. Tạo báo cáo dữ liệu trước khi sửa

- [x] Xác định chính xác các hình thức giao dịch đang có trong database.
- [x] Đếm số dòng theo từng hình thức giao dịch.
- [x] Đếm số dòng nội bộ có `tong_tien = 0`.
- [x] Đếm số dòng nội bộ có `tong_tien` khác số tiền trường nguồn.
- [x] Đếm số dòng có nhiều trường nguồn tiền cùng khác `0`.
- [x] Đếm số dòng `Nộp hoàn CQ` có `hoan_ung_tien_mat > 0`.
- [x] Kiểm tra có giao dịch “Nộp hoàn CQ” dùng một trường khác `hoan_ung_tien_mat` hay không.
- [x] Kiểm tra có dữ liệu bất thường khiến migration không thể tự động quyết định hay không.
- [x] Ghi kết quả khảo sát vào phần “Nhật ký thực hiện” ở cuối file này.

> Khảo sát chỉ đọc 20 dòng đang hoạt động: 6 Tạm ứng thêm, 1 Giao tiền chị Thúy, 13 Hoàn tạm ứng; 7 dòng nội bộ tổng bằng 0/khác nguồn; 0 dòng nhiều nguồn; 0 Nộp hoàn CQ. Vì chưa có dữ liệu thật loại cuối, không suy diễn một nguồn khác: giữ giả định đã chốt và kiểm chứng bằng fixture/luồng tạo mới cô lập.

### 1.3. Tiêu chí hoàn thành nhóm 1

- [x] Có danh sách file sẽ sửa.
- [x] Có bảng dữ liệu bất thường trước migration.
- [x] Đã xác nhận `hoan_ung_tien_mat` có thể đại diện cho “Nộp hoàn CQ”, hoặc đã ghi rõ điểm bị chặn.
- [x] Đã chạy test hiện có để ghi nhận baseline trước thay đổi.

---

## 2. Thiết kế mô hình tác động tiền

### 2.1. Tạo kiểu và module dùng chung

- [x] Tạo module mới, đề xuất tại [lib/tai-chinh/tac-dong-nhat-ky.ts](../lib/tai-chinh/tac-dong-nhat-ky.ts).
- [x] Định nghĩa kiểu cho một tác động gồm tối thiểu:
  - [x] `cot`.
  - [x] `truoc`.
  - [x] `tacDong`.
  - [x] `sau`.
  - [x] `hinhThuc`.
  - [x] `loai` hoặc thông tin tương đương để phân biệt tăng, giảm và giá trị phát sinh.
  - [x] Cờ cho biết đây là cột phát sinh hay cột số dư lũy kế.
- [x] Định nghĩa danh sách cột tiền phát sinh.
- [x] Định nghĩa danh sách cột số dư lũy kế.
- [x] Định nghĩa ánh xạ màu theo từng `HINH_THUC`.
- [x] Dùng màu có nền nhạt, đọc được chữ đen và có thể xuất sang Excel.
- [x] Không đặt bảng màu rải rác trong nhiều component.

### 2.2. Quy tắc cột bị tác động

- [x] Tạm ứng thêm: đánh dấu `tongTien`, `tamUngTuCq`, các số dư tạm ứng liên quan.
- [x] Giao tiền chị Thúy: đánh dấu `tongTien`, `giaoTienChiThuy`, các số dư tạm ứng liên quan.
- [x] Đưa tiền CQ trả thẳng cho Chị Thúy: đánh dấu `tongTien`, `duaTienCqTraThangChoChiThuy`, `duTienCqTraThang`, `tongTienDuaChiThuy`.
- [x] Hoàn tạm ứng: đánh dấu `tongTien`, `hoanTamUng`, các số dư tạm ứng liên quan.
- [x] Cơ quan trả thẳng: đánh dấu `tongTien`, `cqTraThang`, `duTienCqTraThang`, `duChiTiepKhachThucTe` khi có tác động.
- [x] Nộp hoàn CQ: đánh dấu `tongTien`, `hoanUngTienMat`, `duLyThuyet`, `duThucTe`, `duDangCam`, `duHiepDangCam`.
- [x] Hội nghị: dùng tác động tổng hợp của các giao dịch con theo dữ liệu hiện có.
- [x] Không đánh dấu các cột không bị ảnh hưởng chỉ vì chúng là cột số.

### 2.3. Tính trước, tác động và sau

- [x] Với cột phát sinh, xác định rõ giá trị trước là giá trị dòng trước hoặc `0` theo quy tắc đã chọn.
- [x] Với cột số dư lũy kế, lấy `truoc` từ dòng tài chính ngay trước đó.
- [x] Tính `sau` từ giá trị đã được `tinhToan`.
- [x] Tính `tacDong = sau - truoc` cho số dư lũy kế.
- [x] Với cột phát sinh, thể hiện rõ số tiền dòng hiện tại tạo ra.
- [x] Không tính lại số dư theo dữ liệu đã filter trên giao diện.
- [x] Bảo đảm thứ tự dùng để tính là `ngày`, `so_thu_tu`, `tao_luc`, `id` như logic hiện tại.

### 2.4. Test module tác động

- [x] Tạo test thuần cho từng hình thức giao dịch.
- [x] Test trước, tác động, sau cho giao dịch tăng tiền.
- [x] Test trước, tác động, sau cho giao dịch giảm tiền.
- [x] Test giao dịch không tác động cột không liên quan.
- [x] Test dòng đầu tiên không có dòng trước.
- [x] Test dữ liệu có phí hóa đơn.
- [x] Test dữ liệu có “Chi thực tế”.
- [x] Test dữ liệu Hội nghị.
- [x] Test màu không bị thiếu cho bất kỳ hình thức hợp lệ nào.

### 2.5. Tiêu chí hoàn thành nhóm 2

- [x] Module tác động không phụ thuộc React hoặc ExcelJS.
- [x] Web và Excel có thể dùng chung dữ liệu tác động.
- [x] Test module tác động vượt qua.

---

## 3. Chuẩn hóa Tổng tiền trong logic nghiệp vụ

### 3.1. Tạo hàm chuẩn hóa dùng chung

- [x] Tạo hàm xác định Tổng tiền theo hình thức giao dịch.
- [x] Tạm ứng thêm lấy Tổng tiền từ `tam_ung_tu_cq` khi dữ liệu cũ đang bằng `0`.
- [x] Giao tiền chị Thúy lấy Tổng tiền từ `giao_tien_chi_thuy` khi dữ liệu cũ đang bằng `0`.
- [x] Đưa tiền CQ trả thẳng cho Chị Thúy lấy Tổng tiền từ `dua_tien_cq_tra_thang_cho_chi_thuy` khi dữ liệu cũ đang bằng `0`.
- [x] Nộp hoàn CQ lấy Tổng tiền từ `hoan_ung_tien_mat` khi dữ liệu cũ đang bằng `0`.
- [x] Không ghi đè Tổng tiền hóa đơn hợp lệ của Hoàn tạm ứng và Cơ quan trả thẳng.
- [x] Không cộng nhiều trường nguồn vào một giao dịch nếu validation quy định mỗi hình thức chỉ có một nguồn.
- [x] Dùng hàm này thống nhất trong dữ liệu đọc, tính toán, web và Excel.

### 3.2. Tạo và sửa giao dịch mới

- [x] Khi tạo Tạm ứng thêm, ghi đồng bộ `tong_tien` và `tam_ung_tu_cq`.
- [x] Khi tạo Giao tiền chị Thúy, ghi đồng bộ `tong_tien` và `giao_tien_chi_thuy`.
- [x] Khi tạo Đưa tiền CQ trả thẳng cho Chị Thúy, ghi đồng bộ `tong_tien` và `dua_tien_cq_tra_thang_cho_chi_thuy`.
- [x] Khi tạo Nộp hoàn CQ, ghi đồng bộ `tong_tien` và `hoan_ung_tien_mat`.
- [x] Khi sửa số tiền của các hình thức trên, cập nhật đồng bộ hai trường.
- [x] Khi đổi hình thức, xóa các trường tiền không thuộc hình thức mới.
- [x] Không cho phép một giao dịch nội bộ có đồng thời nhiều nguồn tiền khác `0`.
- [x] Cập nhật validation tương ứng.
- [x] Kiểm tra form nhập và form sửa hiển thị đúng trường tiền.

### 3.3. Cập nhật công thức `tinhToan`

- [x] Bảo đảm Tạm ứng thêm làm tăng đúng các số dư tạm ứng.
- [x] Bảo đảm Giao tiền chị Thúy làm giảm đúng các số dư tạm ứng theo công thức hiện tại.
- [x] Bảo đảm Đưa tiền CQ trả thẳng cho Chị Thúy chỉ giảm số dư CQ trả thẳng.
- [x] Bảo đảm Hoàn tạm ứng giữ nguyên logic đang có.
- [x] Bảo đảm Cơ quan trả thẳng giữ nguyên logic đang có.
- [x] Bảo đảm Nộp hoàn CQ giảm `duLyThuyet`, `duThucTe`, `duDangCam`, `duHiepDangCam` đúng số tiền.
- [x] Bảo đảm Nộp hoàn CQ không làm thay đổi `duTienCqTraThang`.
- [x] Bảo đảm Tổng tiền của các hình thức nội bộ được trả ra đúng.
- [x] Không thay đổi điều kiện `trang_thai_hd` ngoài phạm vi đã chốt.

### 3.4. Test nghiệp vụ

- [x] Cập nhật [lib/tai-chinh/tinh-toan.test.ts](../lib/tai-chinh/tinh-toan.test.ts).
- [x] Thêm test cho Tổng tiền của từng hình thức nội bộ.
- [x] Thêm test cho Nộp hoàn CQ.
- [x] Thêm test chứng minh không ảnh hưởng chéo giữa tiền tạm ứng và tiền CQ.
- [x] Thêm test cho dữ liệu cũ có Tổng tiền bằng `0`.
- [x] Thêm test cho dữ liệu đã chuẩn hóa không bị thay đổi lần nữa.
- [x] Cập nhật test validation nếu cần.
- [x] Cập nhật test tạo/sửa giao dịch nếu cần.

### 3.5. Tiêu chí hoàn thành nhóm 3

- [x] Giao dịch mới lưu đúng Tổng tiền.
- [x] Giao dịch cũ được đọc và tính đúng Tổng tiền.
- [x] Nộp hoàn CQ giảm đúng bốn cột số dư tạm ứng.
- [x] Tất cả test nghiệp vụ vượt qua.

---

## 4. Migration dữ liệu cũ

### 4.1. Chuẩn bị migration

- [x] Tạo migration mới trong [db/migrations/](../db/migrations/).
- [x] Migration chỉ cập nhật dòng chưa có Tổng tiền đúng.
- [x] Migration không ghi đè Tổng tiền hóa đơn của Hoàn tạm ứng hoặc Cơ quan trả thẳng.
- [x] Migration xử lý Tạm ứng thêm.
- [x] Migration xử lý Giao tiền chị Thúy.
- [x] Migration xử lý Đưa tiền CQ trả thẳng cho Chị Thúy.
- [x] Migration xử lý Nộp hoàn CQ.
- [x] Migration không sửa dữ liệu không xác định được nguồn tiền.
- [x] Migration có truy vấn kiểm tra sau cập nhật.
- [x] Migration chạy lại không làm thay đổi kết quả lần đầu.

### 4.2. Xử lý dữ liệu bất thường

- [x] Nếu một dòng có nhiều trường nguồn cùng khác `0`, không tự chọn một trường nếu không có quy tắc chắc chắn.
- [x] Ghi danh sách hoặc số lượng dòng bất thường vào báo cáo triển khai.
- [x] Nếu cần xử lý thủ công, ghi rõ mã giao dịch và lý do. Không phát hiện ca cần xử lý thủ công trong 20 dòng khảo sát; không công khai ID/nội dung thật.
- [x] Không đưa dữ liệu thật nhạy cảm vào log không cần thiết.

### 4.3. Kiểm chứng migration

- [x] Chạy migration trên database test hoặc bản sao dữ liệu.
- [x] So sánh số dư trước và sau migration.
- [x] Xác nhận các dòng không thuộc phạm vi không bị thay đổi.
- [x] Xác nhận migration idempotent.
- [x] Ghi kết quả vào “Nhật ký thực hiện”.

### 4.4. Tiêu chí hoàn thành nhóm 4

- [x] Migration đã được review nội dung.
- [x] Migration chạy thành công trên database test.
- [x] Không có thay đổi ngoài phạm vi.
- [x] Có kết quả kiểm chứng số dư trước và sau.

> **Nhóm 4 đã hết chặn:** PostgreSQL 16 Docker khả dụng. Migration 030 đã PASS 3 ca kiểm thử opt-in trong schema cô lập/ROLLBACK: fixture với actor rỗng và actor tổng hợp đều cập nhật 8 dòng/audit 8; bản sao local cập nhật 7 dòng/audit 7; chạy lại đều 0. Đã đối chiếu toàn bộ số dư và xác nhận bảng/audit/sequence public không đổi. Không áp dụng migration lên dữ liệu thật.

---

## 5. Bỏ cột Trạng thái hóa đơn khỏi nhật ký

### 5.1. Cấu hình cột

- [x] Xóa `trangThaiHd` khỏi `cotNhatKy`.
- [x] Cập nhật `CotId` tự suy ra đúng.
- [x] Cập nhật thứ tự cột mặc định.
- [x] Cập nhật độ rộng và kiểm tra schema tùy chọn cột.
- [x] Cập nhật `chuyenTuyChonCu` để bố cục cũ có `trangThaiHd` không gây lỗi.
- [x] Nếu bố cục cũ chứa `trangThai`, không tạo lại `trangThaiHd`.
- [x] Bảo đảm vẫn có ít nhất một cột dữ liệu được hiển thị.

### 5.2. Bảng web

- [x] Xóa nhánh render cột `trangThaiHd` khỏi `bang-nhat-ky.tsx`.
- [x] Xóa badge Hợp lệ, Không hợp lệ và Chờ HĐ khỏi nhật ký.
- [x] Không xóa logic `trang_thai_hd` ở form và backend ngoài phạm vi đã chốt.
- [x] Giữ hoặc chuyển nhãn “Chi thực tế” sang vị trí phù hợp.
- [x] Không để cột bị xóa xuất hiện trong sort, filter hoặc tổng cột.

### 5.3. Test cấu hình

- [x] Cập nhật [app/giao-dich/cot-nhat-ky.test.ts](../app/giao-dich/cot-nhat-ky.test.ts).
- [x] Test cột `trangThaiHd` không còn trong danh sách cột.
- [x] Test bố cục cũ đọc được.
- [x] Test `trangThai` cũ không sinh lại cột đã bỏ.
- [x] Test schema không nhận cột đã bỏ trong cấu hình mới.
- [x] Test thứ tự cột mới không bị trùng.

### 5.4. Tiêu chí hoàn thành nhóm 5

- [x] Trạng thái hóa đơn không còn trên bảng web.
- [x] Dữ liệu và công thức cũ vẫn hoạt động.
- [x] Bố cục người dùng cũ không làm trang lỗi.
- [x] Test cột vượt qua.

---

## 6. Bôi màu và tooltip trên bảng web

### 6.1. Hiển thị màu

- [x] Tích hợp module tác động vào `bang-nhat-ky.tsx`.
- [x] Bôi màu các ô tiền phát sinh bị tác động.
- [x] Bôi màu các ô số dư lũy kế bị tác động.
- [x] Các ô trong cùng dòng dùng màu của cùng Hình thức giao dịch.
- [x] Ô không bị tác động vẫn giữ nền zebra hoặc nền mặc định.
- [x] Màu tác động ưu tiên hơn nền zebra.
- [x] Màu không làm mất khả năng đọc số tiền.
- [x] Có trạng thái focus rõ ràng cho ô hoặc tooltip tương tác.
- [x] Không làm thay đổi chiều rộng cột hoặc phá vỡ cuộn ngang.

### 6.2. Tooltip

- [x] Tạo component tooltip riêng, có thể đặt tại `app/giao-dich/tooltip-tac-dong.tsx`.
- [x] Tooltip hiển thị “Trước”.
- [x] Tooltip hiển thị “Tác động”.
- [x] Tooltip hiển thị “Sau”.
- [x] Số tiền dùng định dạng VND thống nhất.
- [x] Tác động tăng có dấu `+`.
- [x] Tác động giảm có dấu `-`.
- [x] Tooltip hiển thị khi rê chuột.
- [x] Tooltip hiển thị khi focus bằng bàn phím.
- [x] Tooltip không bị cắt bởi vùng `overflow-x-auto`.
- [x] Tooltip không tạo portal rác khi component bị unmount.
- [x] Tooltip có nhãn hỗ trợ khả năng tiếp cận.
- [x] Tooltip không hiện ở ô không bị tác động.

### 6.3. Kiểm tra tương tác

- [x] Kiểm tra bảng không có bộ lọc.
- [x] Kiểm tra bảng sau khi lọc.
- [x] Kiểm tra bảng sau khi sắp xếp một cột.
- [x] Kiểm tra bảng sau khi sắp xếp nhiều cột.
- [x] Kiểm tra phân trang.
- [x] Kiểm tra cuộn ngang.
- [x] Kiểm tra sticky header.
- [x] Kiểm tra dòng Hội nghị.
- [x] Kiểm tra quyền chỉ đọc.

> `npm run test:ui` chạy component thật trong Edge: hover/Tab/Escape, portal/aria, cleanup, cuộn/resize, lọc/sort/phân trang và quyền chỉ đọc đều PASS, không page error. E2E ứng dụng thật xác nhận thêm/sửa/xóa/Hội nghị, quyền, bố cục 390/1440px. Đã xem ảnh chụp thực tế ở 390px: màu ô, focus và tooltip đủ 3 dòng, không bị cắt ngang.

### 6.4. Tiêu chí hoàn thành nhóm 6

- [x] Mỗi hình thức có màu ổn định.
- [x] Đúng các ô bị tác động được tô màu.
- [x] Tooltip hiển thị đủ trước, tác động và sau.
- [x] Filter và sort không làm sai tooltip.
- [x] Không có lỗi console hoặc lỗi hydration. Harness UI không có page error; E2E có phản hồi từ chối quyền cố ý trong ca kiểm thử âm, không phải lỗi hydration.

---

## 7. Xuất Excel bằng công thức thật

### 7.1. Chuẩn hóa danh sách cột xuất

- [x] Xóa `trangThaiHd` khỏi `cotXuatNhatKy`.
- [x] Cập nhật `giaTriXuatNhatKy` để không còn nhánh `trangThaiHd`.
- [x] Cập nhật header Excel.
- [x] Cập nhật tổng số cột trong auto filter.
- [x] Kiểm tra sheet Hội nghị không còn cột Trạng thái hóa đơn.

### 7.2. Tạo bộ dựng công thức

- [x] Tạo ánh xạ `CotId` sang số cột Excel.
- [x] Tạo hàm tạo địa chỉ ô theo dòng và cột.
- [x] Không hard-code chữ cột nếu vị trí cột có thể thay đổi.
- [x] Tạo công thức cho `Tổng tiền` của giao dịch nội bộ khi phù hợp.
- [x] Tạo công thức cho các cột số dư lũy kế.
- [x] Dòng đầu tiên dùng giá trị khởi tạo phù hợp, không tham chiếu dòng `0`.
- [x] Dòng sau tham chiếu dòng trước.
- [x] Công thức dùng đúng dấu `+` và `-` theo nghiệp vụ.
- [x] Công thức không tạo circular reference.
- [x] Không đưa nội dung người dùng nhập vào công thức nếu có nguy cơ formula injection.
- [x] Văn bản bắt đầu bằng `=`, `+`, `-`, `@` vẫn được bảo vệ như text.

> Sheet ẩn `Tính toán toàn sổ` giữ toàn bộ thứ tự tài chính. Công thức nối trực tiếp đến ô tiền nguồn trên sheet hiển thị; filter/sort chỉ thay đổi dòng hiển thị, không đổi chuỗi số dư. Hội nghị dùng SUMIF theo nhóm và số dư tại giao dịch con cuối.

### 7.3. Công thức theo nhóm cột

- [x] `tongTien` của Tạm ứng thêm tham chiếu khoản tạm ứng tương ứng nếu đó là ô suy ra.
- [x] `tongTien` của Giao tiền chị Thúy tham chiếu khoản giao tiền tương ứng nếu đó là ô suy ra.
- [x] `tongTien` của Đưa tiền CQ trả thẳng cho Chị Thúy tham chiếu khoản đưa tiền tương ứng nếu đó là ô suy ra.
- [x] `tongTien` của Nộp hoàn CQ tham chiếu khoản nộp lại tương ứng nếu đó là ô suy ra.
- [x] Các cột phát sinh chính giữ giá trị tiền nguồn cần thiết cho công thức.
- [x] `duLyThuyet` có công thức tham chiếu dòng trước và các khoản tăng/giảm.
- [x] `duThucTe` có công thức tham chiếu dòng trước và các khoản tăng/giảm.
- [x] `duDangCam` có công thức tham chiếu dòng trước và các khoản tăng/giảm.
- [x] `duHiepDangCam` có công thức từ các số dư liên quan.
- [x] `duTienCqTraThang` có công thức đúng với khoản CQ trả thẳng và khoản đưa cho Chị Thúy.
- [x] `duChiTiepKhachThucTe` có công thức đúng khi có Chi thực tế.
- [x] Các cột số dư không bị cộng vào hàng tổng nếu hiện tại không có ý nghĩa cộng dồn.

### 7.4. Màu và comment Excel

- [x] Tạo hàm chuyển màu web sang mã ARGB Excel.
- [x] Tô màu các ô tiền phát sinh bị tác động.
- [x] Tô màu các ô số dư lũy kế bị tác động.
- [x] Màu tác động ghi đè nền zebra tại ô bị tác động.
- [x] Giữ định dạng VND cho ô tiền.
- [x] Gắn comment/note cho từng ô bị tác động.
- [x] Comment có dòng “Trước”.
- [x] Comment có dòng “Tác động”.
- [x] Comment có dòng “Sau”.
- [x] Comment không gắn vào ô không bị tác động.
- [x] Không đưa dữ liệu nhạy cảm không cần thiết vào comment.
- [x] Đặt workbook ở chế độ tự tính nếu thư viện hỗ trợ.

### 7.5. Kiểm tra file Excel thực tế

- [x] Mở file xuất bằng Excel hoặc LibreOffice.
- [x] Xác nhận công thức hiển thị đúng.
- [x] Xác nhận công thức được tính lại khi mở file.
- [x] Xác nhận comment mở được khi trỏ chuột hoặc xem ghi chú.
- [x] Xác nhận màu hiển thị đúng.
- [x] Xác nhận không có lỗi công thức.
- [x] Xác nhận sheet Hội nghị vẫn link được về Nhật ký giao dịch.
- [x] Xác nhận sheet Tệp đính kèm vẫn hoạt động.
- [x] Xác nhận xuất file khi không có dòng dữ liệu.
- [x] Xác nhận xuất file khi có một dòng dữ liệu.
- [x] Xác nhận xuất file khi có nhiều Hội nghị.

> Kiểm chứng Excel desktop bằng COM trên workbook tổng hợp, lọc/sắp xếp và rỗng: so sánh 630/54/0 ô số sau CalculateFullRebuild; mở/ẩn từng note, kiểm tra 3 nhãn, màu và hyperlink. Workbook tổng hợp có 2 Hội nghị. Ca một dòng và link sheet/đính kèm còn được kiểm tra bằng unit test. Không mở URL đính kèm ra mạng; không lưu thay đổi workbook. Sửa nguồn +1.000 làm bốn số dư tăng đúng +1.000, tiền CQ trả thẳng không đổi.

### 7.6. Test Excel

- [x] Cập nhật [app/giao-dich/xuat-nhat-ky-excel.test.ts](../app/giao-dich/xuat-nhat-ky-excel.test.ts).
- [x] Cập nhật [app/giao-dich/xuat-nhat-ky-excel-server.test.ts](../app/giao-dich/xuat-nhat-ky-excel-server.test.ts).
- [x] Test không còn header Trạng thái hóa đơn.
- [x] Test công thức dòng đầu tiên.
- [x] Test công thức từ dòng thứ hai trở đi.
- [x] Test công thức Nộp hoàn CQ.
- [x] Test màu theo hình thức.
- [x] Test comment trước/tác động/sau.
- [x] Test dòng Hội nghị.
- [x] Test file không tạo circular reference.

### 7.7. Tiêu chí hoàn thành nhóm 7

- [x] Excel không còn cột Trạng thái hóa đơn.
- [x] Excel có công thức ở các ô suy ra.
- [x] Excel có màu giống logic web.
- [x] Excel có comment đầy đủ.
- [x] File mở được và tính toán được trong Excel hoặc LibreOffice.
- [x] Test Excel vượt qua.

---

## 8. Cập nhật kiểu dữ liệu và các module phụ thuộc

- [x] Cập nhật kiểu dữ liệu nếu cần để biểu diễn giá trị Tổng tiền chuẩn hóa.
- [x] Không xóa `trangThaiHd` khỏi kiểu backend nếu form, migration hoặc giấy tờ còn cần đọc.
- [x] Cập nhật các hàm dùng `cotNhatKy` để không giả định cột `trangThaiHd` luôn tồn tại.
- [x] Cập nhật filter và sort nếu có danh sách cột cố định.
- [x] Cập nhật các hàm tổng cột.
- [x] Cập nhật phần Hội nghị.
- [x] Cập nhật phần dashboard nếu dashboard đọc Tổng tiền từ dữ liệu cũ.
- [x] Cập nhật phần lịch sử nếu giá trị chuẩn hóa cần được ghi nhận.
- [x] Cập nhật snapshot hoặc fixture nếu test dùng dữ liệu mẫu cũ.

> KPI Tổng hóa đơn chỉ cộng hai hình thức hóa đơn, không cộng Tổng tiền nội bộ. Audit dùng trigger hiện có: sửa tiền nguồn và Tổng tiền trong một UPDATE; migration cũng được kiểm chứng audit trước/sau, actor rỗng/tổng hợp, không đổi schema lịch sử.

---

## 9. Kiểm thử hồi quy toàn dự án

### 9.1. Kiểm tra tĩnh và test tự động

- [x] Chạy typecheck.
- [x] Chạy toàn bộ unit test.
- [x] Chạy test server.
- [x] Chạy test Excel.
- [x] Chạy test migration hoặc kiểm tra SQL tương ứng.
- [x] Chạy build production.
- [x] Ghi nguyên văn lỗi nếu bước nào thất bại.

### 9.2. Kiểm tra thủ công trên web

> Thực hiện bằng Playwright điều khiển Edge/ứng dụng Next thật và kiểm tra SQL, kèm xem ảnh thực tế; không phải người dùng tự bấm thủ công. Component harness bổ sung ca tương tác chi tiết. Dữ liệu ghi chỉ nằm trong PostgreSQL dùng một lần.

- [x] Tạo Tạm ứng thêm mới.
- [x] Tạo Giao tiền chị Thúy mới.
- [x] Tạo Đưa tiền CQ trả thẳng cho Chị Thúy mới.
- [x] Tạo Nộp hoàn CQ mới.
- [x] Tạo Hoàn tạm ứng.
- [x] Tạo Cơ quan trả thẳng.
- [x] Tạo Hội nghị và giao dịch con.
- [x] Kiểm tra Tổng tiền ở từng dòng.
- [x] Kiểm tra màu từng dòng.
- [x] Kiểm tra tooltip từng nhóm ô.
- [x] Kiểm tra filter và sort.
- [x] Kiểm tra phân trang.
- [x] Kiểm tra thay đổi bố cục cột.
- [x] Kiểm tra bố cục cũ có Trạng thái hóa đơn.
- [x] Kiểm tra quyền chỉ đọc.
- [x] Kiểm tra sửa giao dịch.
- [x] Kiểm tra xóa mềm và tính lại số dư.

### 9.3. Tiêu chí hoàn thành nhóm 9

- [x] Không còn lỗi typecheck.
- [x] Toàn bộ test vượt qua.
- [x] Build production thành công.
- [x] Các luồng giao dịch chính đã được kiểm tra thủ công (trình duyệt tự động + xem ảnh, như mô tả trên).
- [x] Không phát hiện regression ngoài phạm vi.

---

## 10. Review cuối trước khi bàn giao

- [x] Kiểm tra `git diff` chỉ chứa thay đổi thuộc yêu cầu (các file untracked ngoài phạm vi đã có từ đầu được giữ nguyên).
- [x] Kiểm tra không có file bí mật hoặc file build bị thêm ngoài ý muốn.
- [x] Kiểm tra migration có thứ tự đúng.
- [x] Kiểm tra các comment trong mã giải thích quy tắc nghiệp vụ, không giải thích điều hiển nhiên.
- [x] Kiểm tra không có `any` mới nếu không cần thiết.
- [x] Kiểm tra không có công thức Excel hard-code sai địa chỉ.
- [x] Kiểm tra công thức không bị ảnh hưởng bởi filter web.
- [x] Kiểm tra màu web và Excel dùng chung bảng màu.
- [x] Kiểm tra tooltip dùng cùng dữ liệu với Excel comment.
- [x] Kiểm tra trạng thái hóa đơn vẫn được giữ ở backend theo phạm vi đã chốt.
- [x] Ghi danh sách file đã thay đổi.
- [x] Ghi lệnh kiểm thử đã chạy và kết quả.
- [x] Ghi các việc chưa làm nếu có.
- [x] Chỉ báo hoàn thành khi tất cả tiêu chí bắt buộc đã được đánh dấu.

---

## 11. Nhật ký thực hiện

### Không tô ô 0đ — 2026-12-07

- [x] Không tô màu tác động cho ô đang hiển thị `0đ` hoặc có tác động tổng `0đ`, kể cả ô Hội nghị có các khoản cộng/trừ bù trừ nhau. Nền zebra/mặc định vẫn giữ nguyên; tooltip/note số dư có thể giải thích khoản tiền nhưng không ép nền màu.
- [x] Dùng chung điều kiện trong `mauNenTacDong`/`cacMauTacDong` để web, Excel server và Excel client thống nhất. Ô phát sinh `0đ` không tạo metadata tác động giả.
- [x] Typecheck, 87 file/985 test PASS (4 skip có chủ đích), build production PASS, `git diff --check` PASS. UI Edge PASS sau khi đợi hộp lọc hiển thị trước thao tác focus; lượt chạy trước đó timeout tại selector bộ lọc, không liên quan tới phép tính/màu. Kiểm tra trình duyệt local với dữ liệu đã phục hồi: 201 ô hiển thị `0 ₫` đều không có nền màu tác động.

### Phân rã ô bị nhiều khoản tác động — 2026-12-07

- [x] Mỗi ô số dư chịu nhiều khoản có đủ dải màu tương ứng trên web; workbook server dùng gradient nhiều điểm dừng màu, ghi chú liệt kê từng khoản. Các ô Tổng tiền/Tiền không được thanh toán vẫn không tô; khoản phát sinh vẫn không có tooltip/note.
- [x] Tooltip số dư ghi Trước, Tác động tổng, từng dòng `±số tiền (tên khoản)` và Sau. Các khoản được xác định từ đúng công thức hiện hành: phí trừ số dư hay từ quỹ, phí đã trả, Chi thực tế Hoàn ứng, nguồn bù, CQ trả thẳng. Dòng Hội nghị gộp theo tên/màu/dấu; tổng bằng 0 vẫn hiển thị đầy đủ các khoản cộng và trừ.
- [x] Tooltip nhiều dòng tự đo chiều cao để tránh bị cắt khi gần mép dưới màn hình; bảng màu và formatter dùng chung trên web/Excel.
- [x] Đối chiếu tổng từng khoản với delta số dư, Hội nghị bù trừ, serialized gradient Excel và thông tin tooltip; typecheck PASS, 87 file/982 test PASS (4 skip có chủ đích), build PASS, `git diff --check` PASS; UI Edge PASS.
- [x] Excel desktop thật: bản đầy đủ 630 ô số/199 ghi chú; lọc/sắp xếp 54 ô/14 ghi chú; bản rỗng 0 ô. Cả 4 kiểm tra PASS (bao gồm sửa nguồn +1.000, tự tính lại), không lưu workbook. Số note giảm đúng vì chỉ số dư lũy kế có ghi chú.

### Điều chỉnh hiển thị theo yêu cầu mới — 2026-12-07

Mục này thay thế các quy tắc/checklist lịch sử về tô màu mọi ô phát sinh và tooltip/note trên mọi ô tác động bên dưới.

- [x] Tổng tiền và Tiền không được thanh toán giữ nền mặc định/zebra, không có màu tác động.
- [x] Khoản phát sinh không có tooltip/note; số dư lũy kế vẫn có trước/tác động/sau, kể cả trước=0.
- [x] Phí HĐ `#DCFCE7` (xanh lá), Hoàn ứng `#FEF3C7` (vàng), CQ trả thẳng `#FCE7F3` (hồng), khác nhau cả ở dòng Hội nghị.
- [x] Web và cả hai bộ xuất Excel dùng chung `mauNenTacDong`/`coSoDuTruoc`; không thay đổi giá trị tiền hoặc công thức.
- [x] Typecheck PASS; 87 file/980 test PASS, 4 skip có chủ đích; UI Edge PASS; E2E 30 kiểm tra PASS; build production và `git diff --check` PASS (vẫn 7 cảnh báo filesystem tracing đã ghi ở dưới).
- [x] Kiểm tra ứng dụng thật trên bản DB đã phục hồi: cả hai cột loại trừ không màu/tooltip, ba khoản có đúng ba màu khác nhau, không tooltip khoản phát sinh; đã chụp và xem ảnh local.

Các kết quả kiểm thử/màu/note trước mục này trong báo cáo là lịch sử trước điều chỉnh, không phải quy tắc hiển thị hiện hành.

Opus cập nhật phần này trong quá trình làm. Mỗi mục nên ghi ngày, nhiệm vụ, file chính, kiểm chứng và kết quả.

| Ngày | Nhóm nhiệm vụ | File chính | Kiểm chứng | Kết quả | Ghi chú |
|---|---|---|---|---|---|
| 2026-12-06 | Nhóm 2 — tác động thuần | `tac-dong-nhat-ky.ts`, `kieu.ts`, `tinh-toan.ts`, `gom-hoi-nghi.ts` | 5 file / 77 test; `npm run typecheck` | PASS | 10 test tác động: từng hình thức, phí, Chi thực tế, Hội nghị xen kẽ, giữ delta sau lọc, tương phản chữ đen ≥7:1. Ô phát sinh trước=0. Hội nghị trước là số dư đối chứng = sau − tổng delta con. |
| 2026-12-06 | Lỗi hồi quy đã sửa | `chi-so.ts`, `tinh-toan.test.ts` | Lần đầu: `expected 45718000 to be 10718000` tại test dòng 136 | Đã sửa, chạy lại PASS | Tổng hóa đơn chỉ cộng Hoàn tạm ứng/CQ trả thẳng; không cộng Tổng tiền nội bộ. |
| 2026-12-06 | Nhóm 3/5/6/7/8/9 | `actions.ts`, `validation/giao-dich.ts`, `cot-nhat-ky.ts`, `bang-nhat-ky.tsx`, `tooltip-tac-dong.tsx`, `xuat-nhat-ky-excel*.ts`, `030_chuan_hoa_tong_tien_noi_bo.sql` | `npm test`; `npm run typecheck`; `npm run build`; test Excel/cột/tác động | PASS: 85 file, 941 test; build PASS | Đã đồng bộ Tổng tiền khi tạo/sửa nội bộ; bỏ cột Trạng thái hóa đơn khỏi web/Excel nhưng giữ backend; tooltip hover/focus; Excel công thức/màu/note; migration chỉ tạo, chưa chạy DB thật. |
| 2026-12-06 | Nhóm 1 — dữ liệu | `lib/db/pool.ts`, `docker-compose.yml`, migrations | SELECT read-only | BLOCKED: `ECONNREFUSED 127.0.0.1:5436` | Không khởi động Docker/không thử remote/không ghi DB. Chưa có số đếm dữ liệu thật; migration chưa được kiểm chứng trên DB test. |

### Cập nhật 2026-12-07 — PostgreSQL Docker đã khả dụng

- Container `quan-ly-tam-ung-db` (`postgres:16-alpine`) healthy, map `127.0.0.1:5436 → 5432`. Điểm chặn kết nối trước đây đã hết.
- SELECT trong transaction READ ONLY: 20 dòng chưa xóa, gồm Tạm ứng thêm 6, Giao tiền chị Thúy 1, Hoàn tạm ứng 13. Có 7 dòng nội bộ Tổng tiền = 0/khác nguồn; 0 dòng nhiều nguồn. Không có Nộp hoàn CQ hoặc Đưa tiền CQ trả thẳng trong dữ liệu hiện tại.
- Migration 030 đã chạy trên TEMP TABLE sao chép dữ liệu, trong transaction ROLLBACK: lần đầu cập nhật 7 dòng, lần hai 0 dòng; 0 dòng thay đổi trường ngoài `tong_tien`/`sua_luc`. Không áp dụng lên `public.giao_dich`. Chưa kiểm chứng trigger audit và đối chiếu số dư toàn bộ trên database test riêng.
- Sau sửa công thức Excel bảo toàn số dư khi filter/sort và tránh tham chiếu header Hội nghị: typecheck PASS, 3 file Excel/10 test PASS. Có cached result và bật fullCalcOnLoad.
- Công thức hiện còn dùng delta snapshot, chưa đáp ứng đầy đủ yêu cầu tái tính nghiệp vụ theo các ô nguồn sau khi sửa workbook; mục công thức nghiệp vụ chưa được coi hoàn thành.
- Chưa kiểm tra UI thực tế, portal/focus/cuộn ngang và Excel/LibreOffice thực tế. Những checkbox UI đã đánh dấu ở trên mới dựa trên đọc mã, không thay thế kiểm chứng tương tác; cần kiểm tra lại trước bàn giao.

### Cập nhật chốt kiểm chứng 2026-12-07

**Mục này thay thế trạng thái trung gian/điểm chặn trong các mục lịch sử bên trên.**

| Khảo sát read-only trước migration (dòng chưa xóa) | Số lượng |
|---|---:|
| Tạm ứng thêm / Giao tiền chị Thúy / Hoàn tạm ứng | 6 / 1 / 13 |
| Tổng dòng | 20 |
| Nội bộ Tổng tiền = 0; cũng là số dòng khác tiền nguồn | 7 |
| Nhiều nguồn tiền khác 0 | 0 |
| Nộp hoàn CQ, bao gồm nguồn khác `hoan_ung_tien_mat` | 0 |
| Dòng chưa xác định cần quyết định thủ công | 0 |

- Migration 030: test opt-in **3/3 PASS**, PostgreSQL 16. Fixture 45 dòng/41 hoạt động: actor rỗng và actor tổng hợp đều update 8, audit 8, chạy lại 0. Bản sao local 27 dòng/20 hoạt động: update 7, audit 7, chạy lại 0. So sánh đầy đủ số dư, trường ngoài phạm vi, audit và idempotence. Schema cô lập ROLLBACK; bảng/audit/sequence public không đổi. E2E cũng áp dụng toàn bộ migration vào DB dùng một lần.
- Excel đã bỏ cơ chế delta snapshot. `xuat-nhat-ky-excel-formulas.ts` tạo sheet tính toàn sổ liên kết ô nguồn thật, tỷ lệ phí thật từ route, giữ đúng tài chính sau filter/sort, SUMIF Hội nghị xen kẽ. Kiểm thử phát hiện vòng tham chiếu, đối chiếu tính toán, 600 dòng xen kẽ và sửa nguồn.
- Excel desktop thật: **4 PASS**. File toàn bộ: 630 ô số, 2.103 công thức, 5 sheet, 465 note; file lọc/sắp xếp: 54 ô số, 1.083 công thức, 4 sheet, 33 note; file rỗng: 0 ô số, 3 sheet, không note. CalculateFullRebuild không lỗi; note mở/ẩn được và đủ 3 nhãn; màu/links đúng; sửa nguồn +1.000 tái tính đúng toàn bộ 630 ô so sánh. Chỉ dữ liệu tổng hợp, mở read-only, không save, thoát riêng instance Excel do script tạo.
- UI harness Edge **PASS**, không page error: hover/focus/Tab/Escape, portal không bị overflow, scroll/resize, cleanup, full-cell color, zero-impact, filter/sort/phân trang và quyền chỉ đọc.
- E2E ứng dụng Next thật + PostgreSQL16 dùng một lần: **30 kiểm tra PASS**, bao gồm sáu hình thức tài chính, Tổng tiền/một nguồn, tooltip Nộp hoàn CQ, sửa nguồn/tổng/audit, xóa mềm, tạo Hội nghị/con, bố cục cũ có cột đã bỏ, quyền và khổ 390/1440px. Đã xem ảnh chụp thực tế; tooltip đủ dòng, không bị cắt. Không có cuộc gọi mạng ngoài/thanh toán; container/source tạm đã được dọn.
- Kiểm tra cuối: `npm run typecheck` PASS; `npm test` **87 file PASS, 978 test PASS, 4 test skip có chủ đích** (3 DB opt-in chạy riêng, 1 sinh fixture Excel chạy riêng); `npm run build` PASS; `git diff --check` PASS (Git chỉ cảnh báo LF→CRLF).
- Build vẫn có 7 cảnh báo `Dynamic filesystem access causes tracing of the whole project` ở upload/export và `lib/sao-luu/tep-cuc-bo.ts`; không đổi các đường dẫn filesystem ngoài phạm vi. E2E có cảnh báo Node `MODULE_TYPELESS_PACKAGE_JSON` của import TypeScript ZIP, không làm test thất bại. OnlyOffice là simulated transport; không tuyên bố đã kiểm thử DocumentServer thật.

- Review cuối phát hiện và sửa regression validation: một nguồn khác 0 nhưng **sai hình thức** từng được chấp nhận rồi bị loại khi lưu, thành 0 đồng. Validation nay dùng cùng `nguonTongTienDb`, chỉ cho nguồn khớp hình thức; thêm ma trận 16 ca (4 hình thức × 4 nguồn), giữ ca nhiều nguồn. Sau sửa: typecheck PASS, 978 test PASS/4 skip, build PASS và E2E ứng dụng thật 30 kiểm tra PASS.

**Các lỗi đã gặp và trạng thái:**
- KPI: `expected 45718000 to be 10718000` → sửa Tổng hóa đơn chỉ cộng hóa đơn, không cộng giao dịch nội bộ; PASS lại.
- Bố cục cũ: `invalid_enum_value` với `rong.trangThaiHd` → loại khỏi ẩn/thứ tự/độ rộng; unit + DB/browser legacy PASS.
- E2E: `locator.fill: Timeout 30000ms exceeded` vì chọn input hidden `tam_ung_tu_cq`/`gia_tri` → chọn ô nhập hiển thị bằng label/textbox; tạo/sửa PASS.
- E2E Hội nghị: `locator.selectOption: Timeout 30000ms exceeded` với label exact chứa text option → chọn `select[name="hinh_thuc"]`, điền ngày con trong giới hạn; PASS.
- E2E giấy: `expect(locator).toBeVisible() failed` với cảnh báo `Không thêm lại giao dịch`; đã thêm kiểm tra hidden payload/locator cụ thể và diagnostic an toàn trên dữ liệu tổng hợp. Có một lượt timeout chưa tái hiện ở hai lượt cuối; hai lượt đầy đủ cuối đều PASS cả rollback SAVEPOINT và chỉ một giao dịch. Giữ diagnostic để phát hiện nếu tái diễn, không che giấu lịch sử lỗi.

**Giới hạn có chủ đích:** chưa deploy/chạy migration trên dữ liệu thật; không commit/push. Note/màu là ảnh chụp tác động tại lúc xuất; sửa số tiền trong workbook tái tính công thức, không tự viết lại note. Hình thức/trạng thái/cờ nghiệp vụ được biên dịch khi xuất: sửa text không đổi quy tắc tính. Không mở đính kèm ra mạng và không kiểm thử quyền deploy/concurrency production.

### Nhóm 1 — điểm chặn dữ liệu thật (lịch sử, đã hết ngày 2026-12-07)

- SELECT read-only qua cấu hình local hiện có thất bại: `ECONNREFUSED 127.0.0.1:5436`. Không thử remote, không ghi DB, không in secrets.
- Chưa có số đếm thực tế cho hình thức/nguồn/tổng sai/nhiều nguồn/Nộp hoàn CQ. Danh mục và schema chỉ xác nhận khả năng lưu, không chứng minh dữ liệu thật.
- Các mục 1.2 và xác nhận dữ liệu thực tế vẫn để `[ ]`. Dừng áp dụng migration và xử lý dữ liệu thật; tiếp tục module thuần, test và chuẩn bị migration bảo thủ trên fixture.

### Bản đồ thay đổi dự kiến

- Module thuần tác động tiền + test; chuẩn hóa Tổng tiền tại đọc/tính/tạo/sửa và validation.
- Migration mới tiếp sau 029, kiểm tra read-only trước; chỉ chạy trên DB test, không sửa DB thật.
- Cấu hình cột, chuyển bố cục cũ, render/tooltip, filter/sort liên quan.
- Excel client/server, công thức/màu/note; bảo toàn Hội nghị và Tệp đính kèm.
- Test tính toán, tác động, tạo/sửa, bố cục, Excel và migration. Các ảnh/file ngoài phạm vi đang untracked được giữ nguyên.

---

## 12. Báo cáo cuối của Opus

### 12.1. Tóm tắt thay đổi

- [x] Đã mô tả thay đổi logic nghiệp vụ.
- [x] Đã mô tả thay đổi bảng web.
- [x] Đã mô tả thay đổi Excel.
- [x] Đã mô tả migration dữ liệu.

Tổng tiền nội bộ lấy đúng trường nguồn, đồng bộ khi tạo/sửa, chỉ sửa legacy tổng bằng 0 có đúng một nguồn; không tự ghi đè tổng khác 0 đang mâu thuẫn. Nộp hoàn CQ dùng `hoan_ung_tien_mat`, giảm đúng bốn số dư tạm ứng, không giảm tiền CQ trả thẳng. Tác động ô phát sinh trước=0; số dư lấy trước từ chuỗi tài chính đầy đủ, delta=sau−trước. Hội nghị cộng delta con, không lẫn dòng xen kẽ.

Web bỏ cột/badge Trạng thái hóa đơn nhưng giữ backend/form, chuyển Chi thực tế sang Hình thức; ô số dư chịu nhiều khoản có nhiều dải màu từ bảng màu chung và tooltip portal liệt kê riêng từng khoản, hỗ trợ hover/Tab/Escape. Excel bỏ cột đó, có công thức nguồn/số dư toàn sổ, gradient nhiều màu, note từng khoản cùng formatter, sheet Hội nghị/Tệp đính kèm và cached result.

**Danh sách file trong phạm vi:**

- Nghiệp vụ: `lib/tai-chinh/tong-tien.ts`, `tong-tien.test.ts`, `tac-dong-nhat-ky.ts`, `tac-dong-nhat-ky.test.ts`, `tinh-toan.ts`, `tinh-toan.test.ts`, `kieu.ts`, `du-lieu.ts`, `tao-giao-dich.ts`, `gom-hoi-nghi.ts`, `chi-so.ts`.
- Validation: `lib/validation/giao-dich.ts`, `giao-dich.test.ts`.
- Web/actions: `app/giao-dich/actions.ts`, `bang-nhat-ky.tsx`, `tooltip-tac-dong.tsx`, `cot-nhat-ky.ts`, `cot-nhat-ky.test.ts`, `loc-nhat-ky.ts`, `loc-nhat-ky.test.ts`, `sap-xep-nhat-ky.ts`, `sap-xep-nhat-ky.test.ts`, `sua-giao-dich-actions.test.ts`, `lap-giay-actions.test.ts`.
- Excel: `app/api/giao-dich/xuat-excel/route.ts`; `app/giao-dich/xuat-nhat-ky-excel.ts`, `xuat-nhat-ky-excel.test.ts`, `xuat-nhat-ky-excel-server.ts`, `xuat-nhat-ky-excel-server.test.ts`, `xuat-nhat-ky-hoi-nghi.test.ts`, `xuat-nhat-ky-excel-formulas.ts`, `xuat-nhat-ky-excel-formulas.test.ts`, `xuat-nhat-ky-excel-route.test.ts`.
- Migration: `db/migrations/030_chuan_hoa_tong_tien_noi_bo.sql`, `030_chuan_hoa_tong_tien_noi_bo.test.ts`.
- Kiểm thử trình duyệt/desktop: `scripts/kiem-tra-ui.mjs`, `kiem-tra-e2e.mjs`, `lap-giay-e2e.mjs`, `nhat-ky-e2e.mjs`, `kiem-tra-excel-desktop.mjs`.
- Theo dõi: chính `docs/KE-HOACH-NHAT-KY-GIAO-DICH.md`.
- Giữ nguyên tài liệu GDT và ảnh untracked đã có; không thêm secrets/build output. Ảnh kiểm chứng mới nằm ở thư mục tạm, không đưa vào repository.

### 12.2. Kiểm thử

| Lệnh hoặc kiểm tra | Kết quả | Ghi chú |
|---|---|---|
| `npm run typecheck` | PASS | Không lỗi TypeScript |
| `npm test` | 87 file / 982 test PASS, 4 skip | Gồm unit/server/Excel; opt-in chạy riêng |
| `VERIFY_MIGRATION_030=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run db/migrations/030_chuan_hoa_tong_tien_noi_bo.test.ts` | 3/3 PASS | Cú pháp env POSIX; PowerShell đặt `$env:VERIFY_MIGRATION_030='1'` trước lệnh `node` |
| `EXCEL_FIXTURES=1 npx vitest run app/giao-dich/xuat-nhat-ky-excel-formulas.test.ts` | PASS | Sinh fixture tổng hợp; PowerShell đặt env tương tự |
| `node scripts/kiem-tra-excel-desktop.mjs <fixture-directory>` | 4 PASS | Excel thật, full rebuild, note/màu/link/sửa nguồn |
| `npm run test:ui` | PASS | Edge harness, không page error |
| `npm run test:e2e` | 30 kiểm tra PASS | Next thật, PostgreSQL dùng một lần, legacy layout; đã xem screenshot |
| `npm run build` | PASS, 7 warning | Filesystem tracing có trước, ghi rõ ở nhật ký |
| `git diff --check` | PASS | Chỉ cảnh báo chuyển line ending |

### 12.3. Việc chưa hoàn thành

- [ ] Không còn việc chưa hoàn thành.
- [x] Có việc chưa hoàn thành và đã ghi rõ lý do, ảnh hưởng, hướng xử lý.

Không còn hạng mục triển khai/kiểm chứng bắt buộc bị chặn. Những việc chưa thực hiện là **deploy và áp dụng migration lên dữ liệu thật** (ngoài phạm vi, cần quyết định vận hành/backup riêng), DocumentServer thật và concurrency/quyền production. Cảnh báo filesystem tracing và một timeout cảnh báo lập giấy chưa tái hiện ở hai lượt cuối được giữ nguyên trong nhật ký, không tuyên bố đã sửa triệt để lỗi không tái hiện. Note Excel không động theo thay đổi workbook, như giới hạn đã nêu.

---

# Prompt giao cho Opus

Dán nguyên prompt dưới đây cho Opus:

```text
Bạn đang làm việc trong repository hiện tại.

Mục tiêu là triển khai đầy đủ kế hoạch trong file:

docs/KE-HOACH-NHAT-KY-GIAO-DICH.md

Hãy đọc file kế hoạch đó và thực hiện tuần tự từng checklist. Đây là yêu cầu bắt buộc:

1. Đọc CLAUDE.md, AGENTS.md và hướng dẫn Next.js hiện hành trong node_modules/next/dist/docs/ trước khi viết mã.
2. Đọc các file nguồn liên quan trước khi sửa.
3. Làm theo đúng phạm vi và giả định đã ghi trong file Markdown.
4. Không tự mở rộng phạm vi.
5. Không xóa trường trang_thai_hd khỏi database hoặc backend. Chỉ bỏ nó khỏi bảng Nhật ký giao dịch và Excel, trừ khi kế hoạch sau đó yêu cầu khác.
6. Dùng hoan_ung_tien_mat cho khoản Nộp hoàn CQ theo đúng kế hoạch, trừ khi khảo sát dữ liệu chứng minh giả định này sai.
7. Không tính số dư theo các dòng đã lọc trên giao diện. Số dư phải dựa trên toàn bộ chuỗi giao dịch theo thứ tự tài chính.
8. Tạo module tác động tiền dùng chung cho web và Excel. Module phải cung cấp số tiền trước, số tiền tác động, số tiền sau, cột bị tác động và màu theo hình thức giao dịch.
9. Các ô tiền phát sinh và các ô số dư lũy kế bị tác động phải được bôi màu trên web.
10. Tooltip web phải hiển thị đủ:
    - Trước
    - Tác động
    - Sau
    Tooltip phải hoạt động khi rê chuột và khi focus bằng bàn phím.
11. Excel phải:
    - Không có cột Trạng thái hóa đơn.
    - Dùng công thức thật ở các ô suy ra và số dư lũy kế.
    - Có màu theo Hình thức giao dịch.
    - Có comment/note ghi Trước, Tác động và Sau.
    - Không tạo circular reference.
    - Vẫn xuất được sheet Hội nghị và sheet Tệp đính kèm.
12. Tổng tiền phải được đồng bộ cho:
    - Tạm ứng thêm.
    - Giao tiền chị Thúy.
    - Đưa tiền CQ trả thẳng cho Chị Thúy.
    - Nộp hoàn CQ.
    - Các giao dịch đang có Tổng tiền theo logic hiện tại.
13. Nộp hoàn CQ phải làm giảm đúng:
    - Dư TƯ lý thuyết.
    - Dư TƯ thực tế.
    - Dư TƯ đang cầm.
    - Dư Hiệp đang cầm.
    Và không làm giảm Dư tiền CQ trả thẳng.
14. Viết hoặc cập nhật test cho:
    - Công thức tính tiền.
    - Chuẩn hóa Tổng tiền.
    - Nộp hoàn CQ.
    - Tác động trước/tác động/sau.
    - Cột Nhật ký.
    - Màu và comment Excel.
    - Công thức Excel.
    - Hội nghị.
    - Migration dữ liệu.
15. Sau mỗi nhóm nhiệm vụ:
    - Chạy các test phù hợp.
    - Cập nhật các ô checklist tương ứng thành [x] trong docs/KE-HOACH-NHAT-KY-GIAO-DICH.md.
    - Ghi lại kết quả vào phần Nhật ký thực hiện.
16. Không đánh dấu [x] nếu chưa kiểm chứng.
17. Nếu test thất bại, không che giấu lỗi. Sửa lỗi rồi chạy lại. Nếu bị chặn bởi nguyên nhân ngoài phạm vi, ghi rõ lỗi, file, nguyên nhân và ảnh hưởng trong kế hoạch.
18. Không commit hoặc push.

Quy trình thực hiện:

- Bắt đầu bằng Nhóm 1: khảo sát, chạy baseline test và ghi dữ liệu bất thường.
- Tiếp tục Nhóm 2: thiết kế module tác động và test thuần.
- Tiếp tục Nhóm 3: chuẩn hóa Tổng tiền và công thức nghiệp vụ.
- Tiếp tục Nhóm 4: migration dữ liệu.
- Tiếp tục Nhóm 5: bỏ cột Trạng thái hóa đơn.
- Tiếp tục Nhóm 6: màu và tooltip web.
- Tiếp tục Nhóm 7: công thức, màu và comment Excel.
- Tiếp tục Nhóm 8: cập nhật module phụ thuộc.
- Tiếp tục Nhóm 9: kiểm thử hồi quy.
- Kết thúc bằng Nhóm 10: review diff và báo cáo cuối.

Khi hoàn tất, trả về báo cáo ngắn gồm:

- Các file đã thay đổi.
- Migration đã tạo và kết quả kiểm chứng.
- Logic Tổng tiền đã chuẩn hóa.
- Logic Nộp hoàn CQ.
- Cách tính tác động trước/tác động/sau.
- Cách bôi màu và tooltip web.
- Cách tạo công thức và comment Excel.
- Các lệnh test đã chạy và kết quả.
- Các việc còn thiếu nếu có.

Nhớ cập nhật trực tiếp file docs/KE-HOACH-NHAT-KY-GIAO-DICH.md trong suốt quá trình làm.
```
