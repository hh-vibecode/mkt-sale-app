-- KHOÁ PANCAKE LƯU Ở SUPABASE VAULT (anh Hải 03/12/2026: "phiền thế, có cách nào xử lý cái github để đỡ phải dán lại", "cho sang đi").
-- Trước: khoá PANCAKE_SESSION_TOKEN nằm ở secret GitHub -> mỗi lần Pancake huỷ phiên, anh phải tự vào GitHub dán (Claude trên máy không
-- mã hoá được secret GitHub). Nay: khoá nằm trong vault.secrets (mã hoá), các job GitHub đọc qua hàm mkt_khoa_pancake() bằng khoá
-- service_role (đã có sẵn ở secret GitHub, không đổi). Secret GitHub PANCAKE_SESSION_TOKEN chỉ còn là dự phòng khi Supabase lỗi.
-- Đổi khoá: anh copy khoá mới vào clipboard -> Claude chạy scripts/doi-khoa-pancake.ps1 (Vault + Edge pancake-note + file khoá máy).
-- Bản ghi khoá KHÔNG nằm trong file này (tạo bằng vault.create_secret / vault.update_secret qua Management API, không in, không commit).
-- Monsieur Claude.
create or replace function public.mkt_khoa_pancake()
returns text language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'pancake_session_token' limit 1;
$$;
revoke all on function public.mkt_khoa_pancake() from public, anon, authenticated;
grant execute on function public.mkt_khoa_pancake() to service_role;
