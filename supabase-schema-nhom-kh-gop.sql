-- GỘP NHÓM KHÁCH SỈ (23/12/2026): Khách buôn + Đại Lí -> "Đại Lí / Khách Buôn"; CTV -> "Cộng Tác Viên"; NPP -> "Nhà Phân Phối". Giữ "Đại Lí Chiến Lược".
-- Giá trị cũ trong si_sheet (bản chụp sheet) giữ nguyên, app quy đổi lúc dựng (rptNhomChuan). Không đổi updated_at / updated_by.
-- LÙI LẠI: update saleretail_manual m set si_nhom_kh=b.si_nhom_kh from sao_luu_nhom_kh_20261223 b where b.lead_id=m.lead_id;
create table if not exists public.sao_luu_nhom_kh_20261223 as
  select lead_id, si_nhom_kh, now() as luc from public.saleretail_manual where si_nhom_kh is not null;
alter table public.sao_luu_nhom_kh_20261223 enable row level security;   -- không policy: chỉ service_role đọc
revoke all on public.sao_luu_nhom_kh_20261223 from anon, authenticated;
update public.saleretail_manual set si_nhom_kh='Đại Lí / Khách Buôn' where si_nhom_kh in ('Khách buôn','Đại Lí');
update public.saleretail_manual set si_nhom_kh='Cộng Tác Viên' where si_nhom_kh='CTV';
update public.saleretail_manual set si_nhom_kh='Nhà Phân Phối' where si_nhom_kh='NPP';
-- danh mục: id 18 Khách buôn (#0ea5e9), 19 Đại Lí (#4361ee), 20 Đại Lí Chiến Lược, 73 CTV, 72 NPP
update public.danh_muc set gia_tri='Đại Lí / Khách Buôn', thu_tu=1 where loai='si_nhom_kh' and gia_tri='Đại Lí';
delete from public.danh_muc where loai='si_nhom_kh' and gia_tri='Khách buôn';
update public.danh_muc set gia_tri='Cộng Tác Viên' where loai='si_nhom_kh' and gia_tri='CTV';
update public.danh_muc set gia_tri='Nhà Phân Phối' where loai='si_nhom_kh' and gia_tri='NPP';
