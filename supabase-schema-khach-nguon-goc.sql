-- NGUỒN GỐC KHÁCH (anh Hải 30/12/2026: "các khách ghi nhận lần đầu tiên nguồn ở đâu, m cần ghi nhớ lại, để sau mua lại m tính cho chuẩn,
-- bất kể đơn mới ghi nguồn ở đâu"; "khách từ t6 mà k phải đơn đầu cũng cần truy ngược lại đơn đầu"). 1 dòng / Mã KH Kiot, chốt 1 lần rồi giữ.
-- Căn cứ (can_cu): 'page' = SĐT khách có trong hội thoại Facebook / TikTok TỪ TRƯỚC hoặc đúng ngày mua đầu · 'phieu' = kênh ghi trên phiếu Kiot
-- đầu tiên (đơn đặt + hoá đơn bán thẳng, không huỷ, đủ từ 2021) · 'so_sale' = Sale ghi khách Online trong sổ trước ngày mua đầu · 'shopee'.
-- Ghi: scripts/ghi-nguon-goc.js (sync-kiot.yml), chỉ service_role. App chỉ đọc. Phiếu đầu dưới 7 ngày còn được cập nhật (Sale sửa kênh), sau đó khoá.
-- Monsieur Claude
create table if not exists public.khach_nguon_goc (
  ma_kh text primary key,
  nguon text not null check (nguon in ('Online','Offline')),
  kenh text,
  ngay date,                 -- ngày của dấu vết đầu tiên
  phieu text,                -- mã phiếu Kiot đầu tiên
  phieu_ngay date,
  phieu_kenh text,           -- kênh ghi trên phiếu đầu tiên
  can_cu text not null,
  doi_chung boolean,         -- true = có hội thoại page đối chứng; false = đã dò mà không thấy; null = chưa dò
  ghi_chu text,
  chot_luc timestamptz not null default now(),
  cap_nhat_luc timestamptz not null default now()
);
alter table public.khach_nguon_goc enable row level security;
drop policy if exists khach_nguon_goc_doc on public.khach_nguon_goc;
create policy khach_nguon_goc_doc on public.khach_nguon_goc for select to authenticated using (true);
revoke all on public.khach_nguon_goc from anon;
revoke insert, update, delete, truncate on public.khach_nguon_goc from authenticated;
grant select on public.khach_nguon_goc to authenticated;

-- Khách cần xét (job gọi mỗi lượt đồng bộ Kiot): chưa có dòng, hoặc phiếu đầu tiên từ p_tu trở đi (còn được sửa). Trả đủ dấu vết để job khỏi kéo cả bảng.
create or replace function public.khach_can_xet_nguon(p_tu date)
returns jsonb language sql stable security definer set search_path = public as $$
  with p as (
    select customer_code ma, code, (purchase_date at time zone 'Asia/Ho_Chi_Minh')::date ngay, sale_channel kenh, (status = 1 and coalesce(total_payment,0) <= 0) tam from kiot_orders
      where customer_code is not null and status <> 4 and kiot_da_xoa is null
    union all
    select customer_code, code, (purchase_date at time zone 'Asia/Ho_Chi_Minh')::date, sale_channel, false from kiot_invoices i
      where customer_code is not null and status <> 2 and kiot_da_xoa is null
        -- hoá đơn bán thẳng, hoặc hoá đơn của đơn đặt đã bị xoá trên Kiot
        and (order_code is null or not exists (select 1 from kiot_orders o where o.code = i.order_code and o.kiot_da_xoa is null))),
  k as (select p.ma from p left join khach_nguon_goc g on g.ma_kh = p.ma group by p.ma, g.ma_kh, g.phieu_ngay
      having g.ma_kh is null or g.phieu_ngay >= p_tu),
  c as (select k.ma, max(c.name) ten, max((c.kiot_created_date at time zone 'Asia/Ho_Chi_Minh')::date) tao, array_remove(array_agg(distinct right(regexp_replace(s.so,'\D','','g'),9)), null) so9
      from k join kiot_customers c on c.code = k.ma left join lateral (values (c.phone),(c.sdt_phu)) s(so) on length(regexp_replace(coalesce(s.so,''),'\D','','g')) >= 9
      where c.name !~* '^\s*khách lẻ\s*$' group by k.ma)
  select coalesce(jsonb_agg(jsonb_build_object('ma_kh', c.ma, 'ten', c.ten, 'tao', c.tao, 'so', to_jsonb(c.so9),
    'cu', (select to_jsonb(g) from khach_nguon_goc g where g.ma_kh = c.ma),
    'phieu', (select jsonb_agg(jsonb_build_object('code', p.code, 'ngay', p.ngay, 'kenh', p.kenh, 'tam', p.tam)) from p where p.ma = c.ma),
    'so_sale', (select jsonb_agg(jsonb_build_object('ngay', m.created_date, 'kenh', m.kenh)) from datahub_manual m
        where (m.kiot_code = c.ma or right(regexp_replace(coalesce(m.phone,''),'\D','','g'),9) = any(c.so9)) and m.nguon = 'Online' and coalesce(m.note,'') !~* 'Tự tạo từ đơn Kiot|Nguồn Pancake'),
    'page', (select jsonb_agg(jsonb_build_object('ngay', coalesce(q.tin_dau_luc, o.order_date), 'ten', coalesce(q.page_name, o.source), 'nen', coalesce(q.kenh, o.source)))
        from datahub_orders o left join qc_ads_hoi_thoai q on q.conv_id = o.conversation_id
        where o.conversation_id is not null and coalesce(q.kenh, o.source, '') ~* 'facebook|tiktok|Tổng Kho|Hiền Thu|Chánh Tâm|Nến Bơ|Hoàng Dương'
          and coalesce(q.kenh,'') <> 'zalo' and right(regexp_replace(coalesce(o.phone,''),'\D','','g'),9) = any(c.so9)))), '[]'::jsonb) from c
$$;
revoke all on function public.khach_can_xet_nguon(date) from public, anon, authenticated;
grant execute on function public.khach_can_xet_nguon(date) to service_role;
