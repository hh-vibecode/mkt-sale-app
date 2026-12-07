-- LƯỢT CHĂM SÓC ĐẦU TIÊN = TÓM TẮT HỘI THOẠI CỦA QC (anh Hải 07/12/2026):
--   "t muốn nhờ qc tổng hợp luôn nội dung trao đổi với các khách hàng tiềm năng và gắn luôn vào lượt chăm sóc đầu tiên của khách đấy
--    khi push lên app, thay vì để tin nhắn dài dòng như này".
-- Job scripts/tu-cham-qc.js: khách lên app (từ 1/11/2026) có hội thoại QC đã đánh giá, Sale đã nhắn (verdict tốt), CHƯA có lượt chăm nào
-- -> ghi 1 dòng salesi_crm (hinh_thuc 'Nhắn Pancake', created_by 'Monsieur Claude (tóm tắt QC)', noi_dung = qc_khach_tiem_nang.tom_tat,
-- QC chưa có tom_tat thì tạm ly_do; có tom_tat sau thì job tự thay nếu Sale chưa sửa dòng đó).
-- Bảng này: 1 dòng / hội thoại job đã xử lý (ghi / bỏ qua) -> không xét lại. Chỉ job (service_role) ghi; người đăng nhập đọc được.
create table if not exists cham_tom_tat_qc (
  conversation_id text primary key,
  lead_id text,
  ten text,
  loai text,                 -- 'Lẻ' | 'Sỉ'
  ket text not null,         -- 'ghi' (đã ghi lượt chăm) | 'bo_qua' | 'cho' (chưa đủ điều kiện, xét lại khi dữ liệu QC / đơn đổi hoặc sau 24 giờ)
  ly_do text,                -- lý do bỏ qua / ghi qua hội thoại khác
  crm_id bigint,             -- id dòng salesi_crm job ghi
  review_id bigint,          -- id dòng sale_response_review có tóm tắt đã dùng
  nguon text,                -- 'tom_tat' | 'ly_do' (nội dung lấy từ cột nào của qc_khach_tiem_nang)
  noi_dung text,             -- nội dung job đã ghi (so để biết Sale đã sửa chưa)
  ngay_cham date,
  luc timestamptz not null default now(),
  cap_nhat_luc timestamptz
);
alter table cham_tom_tat_qc enable row level security;
revoke all on cham_tom_tat_qc from anon, authenticated;
grant select on cham_tom_tat_qc to authenticated;
drop policy if exists cham_tom_tat_qc_doc on cham_tom_tat_qc;
create policy cham_tom_tat_qc_doc on cham_tom_tat_qc for select to authenticated using (true);
