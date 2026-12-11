// EDGE FUNCTION "sync-now": bấm nút Đồng bộ ngay trong app -> gọi GitHub chạy workflow đồng bộ.
// VÌ SAO PHẢI QUA ĐÂY: token GitHub không được nhúng vào index.html (repo public, ai xem nguồn cũng thấy).
// Token nằm trong secret của Supabase, chỉ hàm này đọc được.
// Chống bấm dồn: hỏi GitHub xem workflow đó có lượt nào đang xếp hàng/đang chạy không -- biến trong bộ nhớ
// KHÔNG dùng được vì mỗi lượt gọi có thể rơi vào một tiến trình khác (đã đo: chặn hụt).
const GH_TOKEN = Deno.env.get('GH_DISPATCH_TOKEN') ?? '';
const REPO = 'hh-vibecode/mkt-sale-app';
const ALLOWED: Record<string, string> = {
  datahub: 'sync-datahub.yml',   // Pancake POS
  kiot: 'sync-kiot.yml',         // KiotViet: đơn đặt hàng + hoá đơn
  mkt: 'sync-mkt.yml',           // Meta Ads
};
// ── Chỉ người ĐÃ ĐĂNG NHẬP APP mới gọi được (24/9/2026). Bật bằng secret BAT_BUOC_PHIEN=1 lúc khoá CSDL;
// chưa bật thì chạy như cũ để không gãy người đang dùng khoá công khai.
const URL_SB = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_SB = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const BAT_BUOC = Deno.env.get('BAT_BUOC_PHIEN') === '1';
async function daDangNhap(req: Request): Promise<boolean> {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t || !URL_SB) return false;
  const r = await fetch(URL_SB + '/auth/v1/user', { headers: { apikey: ANON_SB, Authorization: 'Bearer ' + t } }).catch(() => null);
  return !!r && r.ok;   // khoá công khai không có người dùng -> /auth/v1/user từ chối
}
const CRON_KEY = Deno.env.get('CRON_KEY') ?? '';   // lịch hẹn giờ trên CSDL (goi_sync) gửi kèm mã này
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Chỉ nhận POST' }, 405);
  if (!GH_TOKEN) return json({ error: 'Chưa cấu hình GH_DISPATCH_TOKEN' }, 500);
  const tuLich = !!CRON_KEY && req.headers.get('x-cron-key') === CRON_KEY;
  if (BAT_BUOC && !tuLich && !(await daDangNhap(req))) return json({ error: 'Cần đăng nhập app' }, 401);

  const { job = 'datahub', backfill = false } = await req.json().catch(() => ({}));
  const wf = ALLOWED[job];
  if (!wf) return json({ error: 'Job không hợp lệ: ' + job }, 400);

  const gh = (p: string, init?: RequestInit) => fetch('https://api.github.com/repos/' + REPO + p, {
    ...init,
    headers: { Authorization: 'Bearer ' + GH_TOKEN, Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json', 'User-Agent': 'mkt-sale-app' },
  });
  const chua = await gh('/actions/workflows/' + wf + '/runs?per_page=10')
    .then((r) => r.json()).then((d) => (d.workflow_runs || []).filter((x: any) => x.status !== 'completed'))
    .catch(() => []);
  // TỰ GỠ LƯỢT KẸT (11/12/2026): lượt sync-datahub 47900078454 kẹt "queued" trên GitHub từ 08/12 02:20 VN -> hàm này coi là
  // "đang chạy", từ chối MỌI lượt sau suốt 4 ngày (Pancake, gắn thẻ QC, tạo đơn hội thoại đứng hết). Giờ: xếp hàng quá 30 phút
  // hoặc chạy quá 2 tiếng (bình thường 1–3 phút, backfill vài chục phút) = kẹt -> huỷ (cancel, không được thì force-cancel), bỏ qua.
  const now = Date.now(), ket: number[] = [];
  const running = chua.filter((x: any) => {
    const tuoi = now - new Date(x.run_started_at || x.created_at).getTime();
    const k = (x.status === 'queued' || x.status === 'pending' || x.status === 'waiting') ? tuoi > 30 * 60e3 : tuoi > 120 * 60e3;
    if (k) ket.push(x.id);
    return !k;
  });
  for (const id of ket) {
    const c = await gh('/actions/runs/' + id + '/cancel', { method: 'POST' }).catch(() => null);
    if (!c || !c.ok) await gh('/actions/runs/' + id + '/force-cancel', { method: 'POST' }).catch(() => null);
  }
  if (running.length) return json({ error: 'Job đang chạy rồi, đợi nó xong đã', running: running.length, da_huy_ket: ket }, 429);

  const res = await gh('/actions/workflows/' + wf + '/dispatches', {
    method: 'POST',
    body: JSON.stringify({ ref: 'main', inputs: backfill ? { backfill: 'true' } : {} }),
  });
  if (!res.ok) return json({ error: 'GitHub trả lỗi ' + res.status + ': ' + (await res.text()).slice(0, 200) }, 502);
  return json({ ok: true, job, workflow: wf, backfill, da_huy_ket: ket });
});
