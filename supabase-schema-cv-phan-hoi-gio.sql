-- BẢN CHỤP PHẢN HỒI KH: 10 PHÚT / LẦN -> 1 GIỜ / LẦN (22/12/2026, phiên Catalog báo tải máy chủ chung, anh Hải: "làm đi", "không ảnh hưởng
-- công việc là được"). Monsieur Claude. Thay phần hàm + lịch của supabase-schema-cv-phan-hoi.sql (bảng cv_phan_hoi_ngay giữ nguyên).
-- Trước: mỗi lượt xoá + chép TOÀN BỘ từ 1/10 (~107 giây × 108 lượt / ngày, chạm trần 120 giây là hỏng). Nay chép theo ĐOẠN NGÀY:
--   * mỗi giờ phút 42 (6h–23h VN; QC kéo tin phút 25): hôm nay + hôm qua, rồi gỡ dòng miss cũ mà QC đã gỡ
--   * mỗi đêm 02:43 + 02:49 VN: 35 ngày gần nhất, 2 đoạn (bắt sửa muộn: chấm lại, nối thread, đổi tên Sale)
--   * đêm Chủ nhật rạng sáng thứ Hai 03:01–03:56 VN: phần cũ hơn 35 ngày, mỗi 5 phút 1 đoạn 30 ngày (12 đoạn = 360 ngày; trước 1/10 thì rỗng)
-- Mỗi đoạn 1 lệnh riêng nên không chạm trần 120 giây (set local statement_timeout trong hàm KHÔNG nới được lệnh đang chạy).

-- chép lại các ngày từ (hôm nay - p_lui_xa) tới (hôm nay - p_lui_gan), giờ VN; 1 giao dịch, người đang đọc vẫn thấy bản cũ tới khi xong
create or replace function cv_chep_phan_hoi(p_lui_xa integer, p_lui_gan integer) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; hn date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; tu date := hn - p_lui_xa; den date := hn - p_lui_gan;
begin
  if den < date '2026-10-01' then return 0; end if;
  if not pg_try_advisory_xact_lock(hashtext('cv_chep_phan_hoi')) then return -1; end if;   -- lượt trước chưa xong thì bỏ qua, không chép trùng
  delete from cv_phan_hoi_ngay where ngay between tu and den;
  insert into cv_phan_hoi_ngay (ngay, nen_tang, kenh, sale, sale_pancake, conv_id, khach_id, ten_khach, sdt, khach_nhan, phut_cho, tra_loi_muon, la_binh_luan, la_miss, chup_luc)
    select ngay, nen_tang, kenh, sale, sale_pancake, conv_id, khach_id, ten_khach, sdt, khach_nhan, phut_cho, tra_loi_muon, la_binh_luan, la_miss, now()
    from qc_phan_hoi_ngay where ngay between tu and den;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function cv_chep_phan_hoi(integer, integer) from public, anon, authenticated;

-- gỡ dòng miss cũ (trước hôm qua) mà QC đã gỡ: khách đó không còn dòng nào đang khong_tra_loi / chi_bot. Không đụng view nên rất nhẹ.
create or replace function cv_go_miss_cu() returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from cv_phan_hoi_ngay c
   where c.la_miss and c.ngay < (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1
     and not exists (select 1 from sale_response_review s
       where s.verdict in ('khong_tra_loi', 'chi_bot') and not coalesce(s.noi_bo, false)
         and (s.conv_at at time zone 'Asia/Ho_Chi_Minh')::date = c.ngay
         and s.conv_id = c.conv_id)
     and not exists (select 1 from sale_response_review s
       where c.khach_id is not null and s.khach_id = c.khach_id and s.conv_date between c.ngay - 2 and c.ngay + 2
         and s.verdict in ('khong_tra_loi', 'chi_bot') and not coalesce(s.noi_bo, false)
         and (s.conv_at at time zone 'Asia/Ho_Chi_Minh')::date = c.ngay);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function cv_go_miss_cu() from public, anon, authenticated;

-- LỊCH (pg_cron chạy giờ UTC = giờ VN − 7)
select cron.unschedule(jobname) from cron.job where jobname in ('cv-phan-hoi-10p', 'cv-phan-hoi-gio', 'cv-phan-hoi-dem-1', 'cv-phan-hoi-dem-2', 'cv-phan-hoi-cu');
select cron.schedule('cv-phan-hoi-gio',   '42 0-16,23 * * *', 'select cv_chep_phan_hoi(1, 0), cv_go_miss_cu()');   -- phút 42, 6h–23h VN
select cron.schedule('cv-phan-hoi-dem-1', '43 19 * * *', 'select cv_chep_phan_hoi(35, 18)');                          -- 02:43 VN
select cron.schedule('cv-phan-hoi-dem-2', '49 19 * * *', 'select cv_chep_phan_hoi(17, 0)');                           -- 02:49 VN
select cron.schedule('cv-phan-hoi-cu',    '1-56/5 20 * * 0',                                                          -- thứ Hai 03:01–03:56 VN
  'select cv_chep_phan_hoi(65 + 30 * k, 36 + 30 * k) from (select (extract(minute from now())::int / 5) k) x');
-- Hàm cũ cv_lam_moi_phan_hoi() (chép toàn bộ) GIỮ LẠI, không còn lịch nào gọi: chỉ dùng khi cần dựng lại cả bảng, chạy ngoài giờ làm.
