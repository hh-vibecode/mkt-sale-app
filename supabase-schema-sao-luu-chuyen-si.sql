-- 23/12/2026 (Monsieur Claude): nguyên trạng khách L-SD-0211 trước khi chuyển Lẻ -> Sỉ, giao Nguyễn Khánh Nguyên (anh Hải duyệt).
-- 7 dòng: 2 datahub_orders, 2 saleretail_manual, 1 datahub_manual, 2 thẻ Pancake (cột du_lieu = dòng gốc, không ghi SĐT vào repo).
-- LÙI LẠI: trả các cột loai_sua / si_sale / sale_type / customer_tags theo du_lieu, xoá dòng saleretail_manual 'L-TTV-0387' (tạo mới lúc chuyển),
-- PUT lại thẻ 2 đơn trên Pancake (PUT tags ghi đè cả bộ).
create table if not exists public.sao_luu_chuyen_si_20261223 (
  id bigint generated always as identity primary key, bang text, khoa text, du_lieu jsonb, luc timestamptz default now());
alter table public.sao_luu_chuyen_si_20261223 enable row level security;   -- không policy: chỉ service_role đọc
revoke all on public.sao_luu_chuyen_si_20261223 from anon, authenticated;
