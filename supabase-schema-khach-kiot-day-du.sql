-- ĐỒNG BỘ ĐỦ THÔNG TIN KHÁCH KIOT (23/12/2026, chị quản lý đề nghị, anh Hải duyệt). CHỈ THÊM cột (bảng dùng chung).
-- Ghi bởi scripts/sync-kiot-invoices.js (mapCustomer). KHÔNG lấy số CCCD + tài khoản ngân hàng của khách (nhạy cảm, Sale không cần).
-- Chạy TRƯỚC khi đẩy script lên main, không thì upsert lỗi "column not found".
alter table public.kiot_customers
  add column if not exists email text, add column if not exists gioi_tinh text, add column if not exists ngay_sinh date,
  add column if not exists sdt_phu text, add column if not exists cong_ty text, add column if not exists ma_so_thue text,
  add column if not exists ghi_chu text, add column if not exists diem numeric,
  add column if not exists hd_ten text, add column if not exists hd_dia_chi text, add column if not exists hd_email text, add column if not exists hd_sdt text;
notify pgrst, 'reload schema';
