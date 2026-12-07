-- CHI PHÍ QUẢNG CÁO CHỐT THÁNG THEO THƯƠNG HIỆU — app MKT ghi, app Kế toán đọc (anh Hải yêu cầu 07/12/2026, phiên kế toán
-- nhắn trực tiếp; luồng 2 bên thống nhất theo mẫu so_dt_2app). Bắt đầu từ T11/2026. Monsieur Claude.
-- Bảng DÙNG CHUNG 2 app (đăng ký ở QUY-UOC-DUNG-CHUNG-SUPABASE.md): app MKT sở hữu cấu trúc.
-- RLS bật, KHÔNG policy -> chỉ service_role / hàm security definer đọc ghi. Kế toán đọc / ghi tin qua hàm kt_ của bên kế toán.

-- 1) SỐ CHỐT (chỉ MKT ghi). Mỗi lượt ghi lại TRỌN tháng (xoá tháng đó rồi ghi), không sửa lẻ dòng; chot_luc = lúc ghi.
--    Ghi lại tháng đã chốt -> kèm tin loai='da_sua' ở ads_2app_tin (không sửa im lặng).
create table if not exists mkt_ads_chot_thang (
  thang          text not null,                    -- 'YYYY-MM' theo giờ VN (tài khoản QC Meta đặt múi Asia/Ho_Chi_Minh)
  thuong_hieu    text not null,                    -- CT / HT / Shidai / TTV (như cột brand mkt_spend) + 'Tuyển dụng' (chiến dịch tuyển người, không phải chi bán hàng)
  tai_khoan_qc   text not null,                    -- id tài khoản QC, vd act_1165848552382524
  ten_tai_khoan  text,                             -- vd 'THT - Tài khoản chính'
  nen_tang       text not null default 'Meta',
  chi_truoc_vat  numeric not null default 0,       -- chi tiêu Ads Manager cả tháng (Meta tự cộng cả kỳ, cấp chiến dịch), VND
  vat            numeric,                          -- VAT theo biên lai / hoá đơn thật của nền tảng; NULL = chưa có biên lai
  tong           numeric,                          -- chi_truoc_vat + vat; NULL khi vat còn NULL
  trang_thai     text not null default 'cho_vat' check (trang_thai in ('cho_vat','du')),   -- 'du' = đã đủ VAT từ biên lai
  ghi_chu        text,
  chot_luc       timestamptz not null default now(),
  primary key (thang, nen_tang, tai_khoan_qc, thuong_hieu)
);
alter table mkt_ads_chot_thang enable row level security;

-- 2) KÊNH TRAO ĐỔI 2 app: mỗi bên chỉ THÊM dòng ben của mình, không sửa / xoá dòng bên kia.
--    loai: da_chot (MKT ghi xong số tháng, đủ VAT) · tam (MKT ghi số tạm, còn thiếu VAT) · da_nhan (KT khớp, đưa vào P&L)
--          · lech (KT thấy lệch) · da_sua (MKT ghi lại tháng) · hoi · tra_loi
create table if not exists ads_2app_tin (
  id           bigserial primary key,
  thang        text not null,
  ben          text not null check (ben in ('mkt','kt')),
  loai         text not null check (loai in ('da_chot','tam','da_nhan','lech','da_sua','hoi','tra_loi')),
  thuong_hieu  text,                               -- NULL = cả tháng
  noi_dung     text not null,
  so_tien      numeric,
  tra_loi_cho  bigint references ads_2app_tin(id),
  tao_luc      timestamptz not null default now()
);
create index if not exists ads_2app_tin_thang on ads_2app_tin (thang, tao_luc desc);
alter table ads_2app_tin enable row level security;

revoke all on mkt_ads_chot_thang, ads_2app_tin from anon, authenticated;
revoke all on sequence ads_2app_tin_id_seq from anon, authenticated;
