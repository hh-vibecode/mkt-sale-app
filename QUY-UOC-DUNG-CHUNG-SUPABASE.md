# Quy ước dùng chung 1 project Supabase cho nhiều app

Áp dụng cho MỌI app / luồng của anh Hải dùng chung project Supabase `bcrpxfvvjsjpvbksqzls` (org hh-vibecode, gói Pro,
máy chủ Micro). Mục tiêu: nhiều app dùng chung dữ liệu (khách, đơn, Sale, đăng nhập) mà app này không làm hỏng app kia.
Bản gốc nằm ở repo `hh-vibecode/mkt-sale-app` — app nào cũng đọc bản này; sửa quy ước thì sửa ở đây + báo anh.
Soạn 29/9/2026 bởi Monsieur Claude.

## 1. Sổ đăng ký app (mở app mới thì THÊM 1 DÒNG vào đây trước khi tạo bất cứ thứ gì)

| App | Repo | Tiền tố | Ghi chú |
|---|---|---|---|
| MKT / Sale | hh-vibecode/mkt-sale-app | *(không tiền tố — các bảng có từ trước)* | Chủ các bảng lõi ở mục 2 |
| QC CSKH | hh-vibecode/qc-cskh | `qc_` / `qc-` | Chủ `sale_response_review`, `sale_review_report` và mọi thứ `qc_*` |
| Kế toán (tài chính) | hh-vibecode/ke-toan | `kt_` / `kt-` | Đăng ký 1/10/2026. Vào app bằng mã truy cập riêng (như QC), không dùng `dang-nhap` |
| Dashboard-Meta (cũ) | hh-vibecode/Dashboard-Meta | — | CHỈ ĐỌC. 8/10/2026 đã KHOÁ: repo private, web tắt |
| Văn phòng ảo (Mr.Mon) | hh-vibecode/van-phong-ao | `vp_` / `vp-` | Đăng ký 20/10/2026. Đăng nhập riêng (tài khoản của anh Hải, kiểm ở Edge Function `vp-api`), không dùng `dang-nhap`. Bảng bật RLS, anon không đọc |
| Vận hành đơn (kho → vận chuyển) | hh-vibecode/van-hanh-don *(dự kiến)* | `vh_` / `vh-` | Giữ chỗ 9/12/2026 (chưa tạo gì trong CSDL). Đọc `kiot_orders` / `kiot_invoices` (chỉ đọc), ghi `vh_*` + bucket `vh-don`. `vh_kiot_goc` + `vh_kiot_moc` = kho chung Kiot, app MKT/Sale CHỈ ĐỌC từ 29/12/2026: đổi cột / mốc phải báo |
| Catalog sản phẩm (Sale xem hàng / lấy ảnh / kiểm tồn) | hh-vibecode/catalog-sp *(dự kiến, thư mục `D:\catalog-sp`)* | `sp_` / `sp-` | Đăng ký 10/12/2026. ĐÃ có trong CSDL: bảng `sp_*`, view `sp_mau_v`, Edge `sp-dong-bo` (chỉ GET hàng hoá Kiot), pg_cron `sp-dong-bo-15p` (8,23,38,53 mỗi giờ) + `sp-dong-bo-dem` (2h10 VN), secrets `SP_*`. Đăng nhập qua `dang-nhap`, quyền sửa = quản trị hoặc mã `sp-sua` |
| *(app mới)* | … | `xx_` / `xx-` | tiền tố 2–4 chữ, không trùng |

## 2. Ai sở hữu bảng nào

- **MKT / Sale (lõi, nhiều app đọc):** `datahub_orders`, `datahub_manual`, `saleretail_manual`, `salesi_crm`, `salesi_crm_note`, `mkt_ads_trang_thai`, `dang_xem`, `kiot_orders`,
  `kiot_invoices`, `kiot_customers` (+ 12 cột thông tin khách 23/12), `sao_luu_nhom_kh_20261223`, `kiot_don_giu_tinh`, `khach_nguon_goc` (30/12, nguồn đầu tiên của khách, app khác chỉ đọc), `mkt_spend`, `danh_muc`, `sale_nhan_su`, `pancake_tu_tao_don`, `pancake_gan_the_qc` (+ cột `gan_lai_luc` 11/12), `so_qc_tiem_nang` (11/12, so khớp khách tiềm năng QC cuối ngày), `job_moc`,
  `activity_log`, `sync_log`, `datahub_sync_log`, `backup_snapshots`, `kiot_hang` (danh mục hàng + nhóm cha, 30/10/2026), `zalo_noi_kh` (nối khách Zalo ↔ khách app do Sale gắn ở Báo cáo công việc, 13/11/2026; app QC đọc được để điền ma_kh),
  `kiot_so_khop` (nhật ký so khớp Kiot ↔ app 2 lần / ngày, 10/11/2026; từ 17/11 chỉ người đăng nhập đọc, cột `doanh_thu` = kết quả so doanh thu 2 app).
  **`cv_phan_hoi_ngay` + hàm `cv_chep_phan_hoi()`, `cv_go_miss_cu()` + pg_cron `cv-phan-hoi-gio` / `-dem-1` / `-dem-2` / `-cu` (18/11/2026, đổi nhịp 22/12/2026)** — bản chụp CHỈ ĐỌC của view QC `qc_phan_hoi_ngay` cho
  Báo cáo công việc (view QC hỏi cả tháng bị quá giờ). Chép hôm nay + hôm qua mỗi giờ phút 42 (6h–23h VN), 35 ngày mỗi đêm, phần cũ hơn đêm Chủ nhật; chỉ người đăng nhập đọc. KHÔNG sửa gì bên QC; QC đổi cột view
  thì sửa hàm này (supabase-schema-cv-phan-hoi-gio.sql).
  **`so_dt_2app` + `so_dt_2app_tin` (17/11/2026) — bảng TRAO ĐỔI app MKT ↔ app Kế toán:** MKT giữ cấu trúc; mỗi app CHỈ ghi dòng `ben` của mình
  (`mkt` / `kt`): danh sách đơn tính doanh thu theo tháng + hộp thư. Chỉ service_role (RLS bật, không policy). Schema: `supabase-schema-so-doanh-thu-2app.sql`. **Cột `kiot_da_xoa` trên `kiot_orders` / `kiot_invoices` (10/11/2026): mã đã bị xoá trên Kiot -- dòng GIỮ LẠI, app nào đọc 2 bảng này nên lọc `kiot_da_xoa is null`.**
  **`mkt_ads_chot_thang` + `ads_2app_tin` (07/12/2026) — chi phí quảng cáo CHỐT THÁNG MKT -> Kế toán:** MKT ghi số chốt (xoá + ghi trọn tháng, cột thang / thuong_hieu / tai_khoan_qc / ten_tai_khoan / nen_tang / chi_truoc_vat / vat / tong / trang_thai / ghi_chu / chot_luc); `ads_2app_tin` là hộp thư 2 bên, mỗi bên chỉ THÊM dòng `ben` của mình. Chỉ service_role / hàm security definer (RLS bật, không policy). Schema: `supabase-schema-ads-chot-thang.sql`.
  `cong_viec_ngay` / `cong_viec_muc` + hàm `cv_toi()` / `cv_xem_het()` (Báo cáo công việc, 04/11/2026 — RLS theo `app_user_id` trong thẻ phiên: mỗi người chỉ thấy của mình, admin / supreme / '*' xem hết).
  Trigger `chan_trung` (13/10/2026) trên `salesi_crm` + `datahub_manual`: INSERT dòng giống hệt 1 dòng vừa ghi trong 2 phút sẽ bị BỎ QUA (không lỗi) — app khác ghi vào 2 bảng này cần biết.
- **Tài khoản & đăng nhập (dùng chung, MKT / Sale giữ):** `sales_users`, `sales_user_credentials`, Edge Function `dang-nhap`,
  hàm `la_quan_tri()`, `app_*` (tạo / sửa tài khoản).
- **QC CSKH:** `sale_response_review`, `sale_review_report`, `qc_*` (bảng, hàm, lịch chạy).
- **Kế toán:** mọi thứ `kt_*` / `kt-*`.
- **Văn phòng ảo:** mọi thứ `vp_*` / `vp-*` (bảng, hàm, Edge Function `vp-api`).
- **Dashboard-Meta cũ:** `product_faq`, `faq_feedback`, `faq_chat_usage`, `dash_presence`, `social_page_stats`.
- **Bảng CŨ giữ có chủ đích — không xoá, không sửa:** `customers`, `leads`, `orders`, `crm_activities`, `assignments`,
  `config_options`, `audit_log`, `issue_handled`, `saonl_*`, view `v_saleretail_*` (còn dữ liệu lịch sử thật).

## 3. Luật chính

1. **Đặt tên theo tiền tố của app** cho MỌI thứ app tạo: bảng, view, hàm, lịch pg_cron, Edge Function, secret trong Vault,
   khoá trong `job_moc`, workflow GitHub. Vd app kho `kho_ton`, `kho_nhap_lo()`, cron `kho-dong-bo-2h`.
   App lớn có thể dùng schema riêng thay tiền tố — phải thêm schema vào *Settings → Data API → Exposed schemas* và báo anh.
2. **Chỉ app chủ được đổi cấu trúc và GHI** vào bảng của mình. App khác chỉ ĐỌC. Cần ghi sang bảng app khác thì app chủ
   làm 1 hàm (RPC) có kiểm tra, app kia gọi hàm đó — không ghi thẳng.
3. **Bảng dùng chung chỉ được THÊM** (thêm cột, thêm bảng, thêm hàm). Không đổi tên / xoá / đổi kiểu cột mà app khác đang đọc,
   không đổi RLS / trigger / hàm của app khác. Cần đổi thì báo anh để phiên của app chủ làm.
4. **Tuyệt đối không đụng:** khoá legacy (`anon`, `service_role`), JWT secret, cài đặt Auth (site URL, redirect — chỉ được THÊM
   domain của app mình vào danh sách redirect), Edge Function `dang-nhap`, `la_quan_tri()`, cấu trúc `sales_users`.
5. **Bảo mật bảng mới:** bật RLS; hàm `security definer` luôn `set search_path=public`, `revoke ... from public, anon` rồi chỉ
   `grant` đúng vai (`authenticated` hoặc `service_role`). Dữ liệu khách chỉ mở cho người đăng nhập.
6. **Đăng nhập dùng chung:** app mới gọi Edge Function `dang-nhap` (1 tài khoản dùng mọi app). Phân quyền theo app = THÊM mã
   quyền mới vào `sales_users.permissions` (vd `kho-xem`, `kho-sua`), không đổi cấu trúc.
7. **Khoá riêng cho mỗi app:** tạo secret key riêng (*Settings → API Keys → New secret key*, đặt tên theo app) để thu hồi riêng
   khi lộ và phân biệt lưu lượng. Token dùng chung (Pancake, Kiot, Meta) thay ở chỗ nào thì phải thay ở MỌI repo đang dùng.
8. **Mọi thay đổi CSDL lưu file** `supabase-schema-*.sql` trong repo của app làm thay đổi đó.
9. **Xoá / sửa hàng loạt** chỉ trên bảng của mình, chạy xem trước (KHO=1) và chụp sao lưu trước (`chup_backup()`).
10. **Mốc giờ luôn theo giờ Việt Nam (UTC+7)** (anh chốt 7/10/2026): giờ hiển thị, báo cáo, "hôm nay / hôm qua", lịch chạy job.
    pg_cron và GitHub Actions chạy giờ UTC → đặt lịch = giờ VN − 7 và ghi chú giờ VN cạnh lịch; tính ngày bằng
    `now() at time zone 'Asia/Ho_Chi_Minh'` (JS: cộng 7h). `timestamptz` lưu UTC là bình thường, chỉ đổi khi hiện / cắt ngày.
    **GIỜ VN HẾT, KHÔNG ĐỂ LỆCH 7 TIẾNG GIỮA CÁC APP** (anh chốt 27/11/2026: "giờ vn hết đi", sau ca QC / MKT so xac_nhan_luc với danh_gia_luc):
    - Mọi mốc giờ trong hệ thống hiểu là giờ VN: hiển thị, báo cáo, tin nhắn giữa các phiên Claude, nhãn "hôm nay", cột ngày (`date` = ngày VN).
    - Cột GIỜ trên bảng / view dùng chung: kiểu `timestamptz` (có múi giờ), KHÔNG dùng `timestamp` không múi. Giá trị lấy từ nguồn giờ VN (dòng
      thread "[YYYY-MM-DD HH:MM]", ô giờ Kiot / Pancake không múi…) thì gắn múi khi ghi: `x AT TIME ZONE 'Asia/Ho_Chi_Minh'` (x là timestamp không múi)
      hoặc chuỗi kèm "+07:00". App đọc cột timestamptz rồi đổi sang giờ VN khi hiện / cắt ngày (SQL `at time zone 'Asia/Ho_Chi_Minh'`, JS cộng 7h).
    - Bất đắc dĩ phải giữ timestamp không múi thì tên cột kết thúc `_vn` và ghi chú trong sổ app sở hữu.

## 4. Tài nguyên dùng chung (cả org chung 1 hạn mức)

Hạn mức Pro: egress 250 GB, log 20 GB, CSDL 8 GB / tháng; máy chủ Micro (2 nhân, 1 GB RAM) chung cho mọi app.
- Đọc bảng PHẢI phân trang (PostgREST tối đa 1000 dòng / lần) và chỉ chọn cột cần; không kéo lại cả bảng mỗi lượt —
  đọc phần mới (theo id / ngày lớn hơn mốc) hoặc chỉ chạy khi dữ liệu đổi (mẫu: `job_dau_van` + `scripts/lib/gianh-moc.js`).
- Ghi hàng loạt: gộp 1 lệnh (upsert mảng / RPC nhận mảng), `Prefer: return=minimal`. Không gọi 1 lệnh cho mỗi dòng.
- Job theo lịch: tránh trùng giờ nặng của app khác (bảng dưới), gặp 429 / 5xx thì nghỉ rồi thử lại, không chạy dồn.
- Gói tăng tiền theo máy chủ, không theo số app: app mới dùng chung project KHÔNG tốn thêm; tạo project riêng thì
  +~10 USD / tháng (tín dụng Pro chỉ đủ 1 máy Micro).

**Lịch chạy hiện có (giờ VN):**

| App | Việc | Giờ |
|---|---|---|
| MKT / Sale | Đồng bộ Pancake | mỗi 10 phút; quét toàn bộ 7h05 · 12h30 · 18h00 |
| MKT / Sale | Đồng bộ Kiot | 5,20,35,50 phút mỗi giờ; quét toàn bộ 7h20 |
| MKT / Sale | Tạo đơn từ hội thoại / Phân loại SP | mỗi tiếng 6h–22h (từ 05/11) / 7h & 18h |
| MKT / Sale | Gắn thẻ khách Pancake (POS) theo view `qc_khach_tiem_nang_ngay` (đọc view QC) | 14h & 22h VN, sau 2 lượt chấm QC (từ 23/11) |
| MKT / Sale | So khớp khách tiềm năng QC ↔ app (đọc view QC, gắn lại thẻ LEAD TIỀM NĂNG bị gỡ) | 1 lần / ngày, lượt đầu sau 22h VN (từ 11/12) |
| MKT / Sale | Meta Ads · Chốt mốc số liệu · Sao lưu | 7h, 12h, 15h · 0h, 8h, 16h · 1h sáng |
| QC CSKH | `qc-keo-gio`, `qc-keo-6h` | xem repo qc-cskh |

## 5. Phối hợp giữa các phiên Claude

- Phiên của các app KHÔNG đọc được hội thoại của nhau. Việc gì ảnh hưởng app khác (thêm cột vào bảng dùng chung, đổi lịch,
  cần app chủ làm hàm) → ghi vào `VIEC.md` của app mình mục "Phụ thuộc chéo" + báo anh chuyển lời.
- Đổi quy ước dùng chung → sửa file này trong repo mkt-sale-app (qua anh) để mọi app cùng theo.

## 6. Checklist mở app mới

1. Chọn tiền tố, thêm dòng vào mục 1 (báo anh).
2. Repo riêng + GitHub Pages; `CLAUDE.md` + `VIEC.md` riêng; chép luật chung (giao diện, cách làm việc) từ repo mkt-sale-app.
3. Secret key Supabase riêng; secrets GitHub riêng; file khoá cục bộ `*.local.txt` (gitignore).
4. Đăng nhập qua `dang-nhap`; quyền mới thêm vào `permissions`.
5. Bảng / hàm / lịch chạy đặt đúng tiền tố, RLS bật, lưu `supabase-schema-*.sql`.
6. Đọc bảng lõi: phân trang, chọn cột, đọc phần mới. Ghi: chỉ bảng của mình.
