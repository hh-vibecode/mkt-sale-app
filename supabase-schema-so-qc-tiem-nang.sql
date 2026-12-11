-- SO KHỚP CUỐI NGÀY: KHÁCH TIỀM NĂNG QC ↔ KHÁCH TRÊN APP (anh Hải 11/12/2026: "qc nó kéo đủ hết, sao m k định kỳ hàng ngày cuối ngày
-- so sánh vs nó để xem có thiếu data tiềm năng k mà cho vào", "làm hệ thống cảnh báo cho t nhé"). Monsieur Claude.
-- Job scripts/so-qc-tiem-nang.js (bước trong sync-datahub.yml, 1 lần / ngày sau 22h VN) ghi 1 dòng / lượt.
-- App đọc dòng mới nhất -> còn thiếu / lỗi / quá 26 tiếng không chạy = nút đỏ nhấp nháy + popup (dlKiem).
create table if not exists so_qc_tiem_nang (
  id bigserial primary key,
  chay_luc timestamptz not null default now(),
  trang_thai text not null default 'ok',      -- ok | thieu | loi
  tong int,                                   -- khách tiềm năng QC (nhom tiem_nang hoặc chưa khai thác hết)
  co_app int,                                 -- đã có trên app (nối hội thoại / SĐT)
  theo_doi int,                               -- TikTok / Zalo: không vào Master, theo dõi ở Daily Task (anh chốt 27/11)
  cho int,                                    -- QC vừa chấm < 1 ngày, job gắn thẻ đang xử lý
  tu_sua int,                                 -- job đã tự đưa vào (gắn lại thẻ LEAD TIỀM NĂNG / đồng bộ thẻ)
  con_thieu int,                              -- còn thiếu sau khi tự sửa
  ds jsonb,                                   -- [{ten, kenh, ngay, sale, conv, ly_do, xu_ly}]
  ghi_chu text
);
alter table so_qc_tiem_nang enable row level security;
drop policy if exists "app doc" on so_qc_tiem_nang;
create policy "app doc" on so_qc_tiem_nang for select to authenticated using (true);
create index if not exists so_qc_tiem_nang_luc on so_qc_tiem_nang (chay_luc desc);

-- Đánh dấu hội thoại đã được job so khớp GẮN LẠI thẻ LEAD TIỀM NĂNG (mỗi hội thoại tối đa 1 lần; bị gỡ lần 2 thì chỉ báo).
-- pancake_gan_the_qc khoá theo conversation_id (1 dòng / hội thoại) -> thêm cột, không chèn dòng; KHÔNG đổi cột ket (gan-the-qc dựa vào).
alter table pancake_gan_the_qc add column if not exists gan_lai_luc timestamptz;
