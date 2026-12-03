-- ĐƠN HUỶ / HOÀN + TRẢ HÀNG KIOT cho tab Nhân khẩu học Online (anh Hải 03/12/2026: "thêm dữ liệu đơn hoàn huỷ tương ứng", "lấy từ Kiot",
-- "lấy luôn hoàn huỷ trong CSDL của kế toán"; Kế toán kéo Kiot định kỳ vào kt_kiot_dat_hang / kt_kiot_hoa_don / kt_kiot_tra_hang).
-- App MKT CHỈ ĐỌC qua hàm này, không sửa bảng / policy của Kế toán (QUY-UOC-DUNG-CHUNG-SUPABASE.md).
-- plpgsql (không phải view) để không khoá cột bảng Kế toán: Kế toán đổi / xoá cột thì hàm lỗi, không chặn migration bên đó.
--
-- ĐỊNH NGHĨA HUỶ = ĐÚNG LUẬT KẾ TOÁN (anh chốt 22/10/2026, ke-toan supabase-schema-kt-don-huy.sql, hàm kt_bc_qt nhóm 'huy'):
--   "nhiều đơn nhân sự tạo ra để báo giá thôi, không tính là đơn huỷ; huỷ chỉ khi (1) khách cọc rồi không lấy, (2) đi COD rồi khách trả lại"
--   huy_coc  = đơn đặt hàng Đã hủy CÓ tiền cọc (da_tra > 0)                       -> "khách cọc rồi không lấy"
--   hoan_cod = đơn đặt có hoá đơn COD bị huỷ và không còn hoá đơn hoàn thành / đang giao -> "đi COD, khách trả lại"
--   Đơn huỷ không cọc = báo giá không chốt (bg_dong) -> KHÔNG tính. Hoá đơn bán thẳng huỷ (thường là huỷ để xuất lại) -> KHÔNG tính.
--   Ngày = ngày tạo đơn đặt (như Kế toán). Bản đầu 03/12 tính cả báo giá huỷ + hoá đơn bán thẳng huỷ -> anh: "báo giá tính làm đơn huỷ làm gì".
-- hoan = ĐƠN HOÀN theo Kế toán (trả lời 03/12): phiếu trả hàng 'Đã trả' (trang_thai 1), tiền tong_tra, ngày = ngày trả; Mã KH qua hoá đơn gốc,
--        HĐ gốc trước 2026 / không có thì goc_khach (Edge kt-kiot điền từ T11). COD khách trả lại đã là huỷ loại (2), không đếm lại ở hoàn.
-- Ngày lọc theo giờ VN. Monsieur Claude.
drop function if exists public.mkt_tra_hang(date, date);
create or replace function public.mkt_huy_tra(tu date default null, den date default null)
returns table(loai text, ma text, ngay timestamptz, chi_nhanh text, nv_ban text, khach_ma text, khach_ten text, tien numeric, goc text, keo_luc timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select x.* from (
    select case when o.trang_thai = 4 and coalesce(o.da_tra, 0) > 0 then 'huy_coc' else 'huy_cod' end,
           o.ma, o.ngay, o.chi_nhanh, o.nv_ban, o.khach_ma, o.khach_ten, o.tong,
           (select string_agg(h.ma, ', ') from kt_kiot_hoa_don h where (h.dat_hang_id = o.id or h.ma_dat_hang = o.ma) and h.cod and h.trang_thai = 2),
           o.keo_luc
      from kt_kiot_dat_hang o
     where ((o.trang_thai = 4 and coalesce(o.da_tra, 0) > 0)
        or (o.trang_thai <> 4   -- như kt_bc_qt: đơn huỷ không cọc = báo giá (bg_dong), xét TRƯỚC trường hợp COD
            and exists (select 1 from kt_kiot_hoa_don h2 where (h2.dat_hang_id = o.id or h2.ma_dat_hang = o.ma) and h2.cod and h2.trang_thai = 2)))
       -- KHÁC Kế toán (03/12): đơn còn hoá đơn hoàn thành / đang giao thì KHÔNG phải huỷ, áp cả loại (1). 3 đơn "Đã xoá trên Kiot" có cọc
       -- (DH002684, DH002643, DH003033) vẫn có HĐ hoàn thành -> hàng đã bán, đang tính doanh thu (HĐ bán thẳng) -> không đếm huỷ.
       and not exists (select 1 from kt_kiot_hoa_don h3 where (h3.dat_hang_id = o.id or h3.ma_dat_hang = o.ma) and h3.trang_thai in (1, 3))
    union all
    select 'hoan', t.ma, t.ngay, t.chi_nhanh, coalesce(h.nv_ban, t.goc_nv), coalesce(h.khach_ma, t.goc_khach), h.khach_ten, t.tong_tra,
           coalesce(h.ma_dat_hang, h.ma, t.goc_ma), t.keo_luc
      from kt_kiot_tra_hang t left join kt_kiot_hoa_don h on h.id = t.hoa_don_id
      where coalesce(t.trang_thai, 1) = 1   -- 'Đã trả' (Kế toán: đơn hoàn = phiếu trả hàng Đã trả, tiền = tong_tra)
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
