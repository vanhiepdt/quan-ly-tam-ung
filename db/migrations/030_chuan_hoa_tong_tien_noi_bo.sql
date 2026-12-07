-- Chuẩn hóa Tổng tiền cho bốn hình thức nội bộ khi dữ liệu cũ đang để 0.
-- Chỉ cập nhật khi đúng một nguồn tiền nội bộ khác 0; dòng mơ hồ được giữ nguyên để xử lý thủ công.
-- Không đụng Hoàn tạm ứng/Cơ quan trả thẳng (đây là giao dịch có hóa đơn).
with candidates as (
  select id,
    case hinh_thuc
      when 'Tạm ứng thêm' then tam_ung_tu_cq
      when 'Giao tiền chị Thúy' then giao_tien_chi_thuy
      when 'Đưa tiền CQ trả thẳng cho Chị Thúy' then dua_tien_cq_tra_thang_cho_chi_thuy
      when 'Nộp hoàn CQ' then hoan_ung_tien_mat
    end as nguon,
    (case when tam_ung_tu_cq <> 0 then 1 else 0 end
     + case when giao_tien_chi_thuy <> 0 then 1 else 0 end
     + case when dua_tien_cq_tra_thang_cho_chi_thuy <> 0 then 1 else 0 end
     + case when hoan_ung_tien_mat <> 0 then 1 else 0 end) as so_nguon
  from giao_dich
  where not da_xoa
    and tong_tien = 0
    and hinh_thuc in ('Tạm ứng thêm', 'Giao tiền chị Thúy', 'Đưa tiền CQ trả thẳng cho Chị Thúy', 'Nộp hoàn CQ')
)
update giao_dich g
set tong_tien = c.nguon,
    sua_luc = now()
from candidates c
where g.id = c.id and c.so_nguon = 1 and c.nguon > 0;

-- Kiểm tra sau migration; các câu này không sửa dữ liệu.
-- select hinh_thuc, count(*) from giao_dich
-- where not da_xoa and tong_tien = 0
--   and hinh_thuc in ('Tạm ứng thêm', 'Giao tiền chị Thúy', 'Đưa tiền CQ trả thẳng cho Chị Thúy', 'Nộp hoàn CQ')
-- group by hinh_thuc order by hinh_thuc;
-- select count(*) as dong_mo_ho from giao_dich
-- where not da_xoa
--   and hinh_thuc in ('Tạm ứng thêm', 'Giao tiền chị Thúy', 'Đưa tiền CQ trả thẳng cho Chị Thúy', 'Nộp hoàn CQ')
--   and (case when tam_ung_tu_cq <> 0 then 1 else 0 end
--      + case when giao_tien_chi_thuy <> 0 then 1 else 0 end
--      + case when dua_tien_cq_tra_thang_cho_chi_thuy <> 0 then 1 else 0 end
--      + case when hoan_ung_tien_mat <> 0 then 1 else 0 end) > 1;
