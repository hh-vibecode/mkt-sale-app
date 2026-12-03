// LẤY KHOÁ PANCAKE TỪ SUPABASE VAULT cho job GitHub (anh Hải 03/12/2026: "phiền thế, có cách nào xử lý cái github để đỡ phải dán lại").
// Đọc hàm mkt_khoa_pancake() (chỉ service_role gọi được, supabase-schema-khoa-pancake.sql) -> che khoá trong log (::add-mask::)
// -> ghi PANCAKE_KHOA vào GITHUB_ENV. Các bước sau dùng ${{ env.PANCAKE_KHOA || secrets.PANCAKE_SESSION_TOKEN }}: Supabase lỗi thì
// tự rơi về secret GitHub cũ (dự phòng). Không bao giờ làm đỏ job. Đổi khoá: scripts/doi-khoa-pancake.ps1. Monsieur Claude.
const fs = require('fs');
const SB = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
(async () => {
  if (!KHOA || !process.env.GITHUB_ENV) { console.log('Thiếu khoá service_role / GITHUB_ENV -> dùng secret GitHub.'); return; }
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${SB}/rest/v1/rpc/mkt_khoa_pancake`, { method: 'POST',
        headers: { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json' }, body: '{}' });
      const t = r.ok ? await r.json() : null;
      if (typeof t === 'string' && /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) {
        console.log('::add-mask::' + t);
        fs.appendFileSync(process.env.GITHUB_ENV, 'PANCAKE_KHOA=' + t + '\n');
        console.log('Đã lấy khoá Pancake từ Supabase Vault.');
        return;
      }
      console.log('Vault chưa có khoá / trả sai dạng (HTTP ' + r.status + ').');
      if (r.ok) break;
    } catch (e) { console.log('Lỗi gọi Supabase: ' + String(e && e.message || e).slice(0, 120)); }
    await new Promise(s => setTimeout(s, 2000 * (i + 1)));
  }
  console.log('-> dùng secret GitHub PANCAKE_SESSION_TOKEN (dự phòng).');
})().catch(() => {});
