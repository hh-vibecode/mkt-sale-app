-- ĐƠN HUỶ + TRẢ HÀNG KIOT cho tab Nhân khẩu học Online (anh Hải 03/12/2026: "thêm dữ liệu đơn hoàn huỷ tương ứng", "lấy từ Kiot",
-- "lấy luôn hoàn huỷ trong CSDL của kế toán" — Kế toán kéo Kiot định kỳ vào kt_kiot_dat_hang / kt_kiot_hoa_don / kt_kiot_tra_hang).
-- App MKT CHỈ ĐỌC qua hàm này, không sửa bảng / policy của Kế toán (QUY-UOC-DUNG-CHUNG-SUPABASE.md).
-- plpgsql (không phải view) để không khoá cột bảng Kế toán: Kế toán đổi / xoá cột thì hàm lỗi, không chặn migration bên đó.
-- Cùng gốc doanh thu Sale (đơn đặt hàng + bù hoá đơn bán thẳng):
--   huy_dh = đơn đặt hàng "Đã hủy" (bỏ "Đã xoá trên Kiot"), ngày = ngày tạo đơn
--   huy_hd = hoá đơn BÁN THẲNG (không có mã đặt hàng) "Đã hủy", ngày = ngày hoá đơn
--   tra    = phiếu trả hàng (bỏ phiếu trả đã huỷ), ngày = ngày trả; Mã KH lấy qua hoá đơn gốc
-- Ngày lọc theo giờ VN. Monsieur Claude.
drop function if exists public.mkt_tra_hang(date, date);
create or replace function public.mkt_huy_tra(tu date default null, den date default null)
returns table(loai text, ma text, ngay timestamptz, chi_nhanh text, nv_ban text, khach_ma text, khach_ten text, tien numeric, goc text, keo_luc timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select x.* from (
    select 'huy_dh'::text, d.ma, d.ngay, d.chi_nhanh, d.nv_ban, d.khach_ma, d.khach_ten, d.tong, null::text, d.keo_luc
      from kt_kiot_dat_hang d where d.trang_thai = 4 and d.trang_thai_ten = 'Đã hủy'
    union all
    select 'huy_hd', h.ma, h.ngay, h.chi_nhanh, h.nv_ban, h.khach_ma, h.khach_ten, h.tong, null, h.keo_luc
      from kt_kiot_hoa_don h where h.trang_thai = 2 and coalesce(h.ma_dat_hang, '') = ''
    union all
    select 'tra', t.ma, t.ngay, t.chi_nhanh, h.nv_ban, h.khach_ma, h.khach_ten, t.tong_tra, coalesce(h.ma_dat_hang, h.ma), t.keo_luc
      from kt_kiot_tra_hang t left join kt_kiot_hoa_don h on h.id = t.hoa_don_id
      where t.trang_thai_ten is distinct from 'Đã hủy'
  ) x
  where (tu is null or (x.ngay at time zone 'Asia/Ho_Chi_Minh')::date >= tu)
    and (den is null or (x.ngay at time zone 'Asia/Ho_Chi_Minh')::date <= den)
  order by x.ngay, x.ma;
end $$;
revoke all on function public.mkt_huy_tra(date, date) from public, anon;
grant execute on function public.mkt_huy_tra(date, date) to authenticated;

-- Giờ Kế toán kéo Kiot gần nhất (dòng "Cập nhật" của tab). Chỉ trả 1 dòng, không lộ dữ liệu.
create or replace function public.mkt_huy_tra_keo()
returns timestamptz language sql stable security definer set search_path = public as $$
  select greatest((select max(keo_luc) from kt_kiot_dat_hang), (select max(keo_luc) from kt_kiot_hoa_don), (select max(keo_luc) from kt_kiot_tra_hang));
$$;
revoke all on function public.mkt_huy_tra_keo() from public, anon;
grant execute on function public.mkt_huy_tra_keo() to authenticated;
