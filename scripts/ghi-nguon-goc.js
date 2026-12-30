// GHI NHỚ NGUỒN GỐC KHÁCH (anh Hải 30/12/2026: "các khách ghi nhận lần đầu tiên nguồn ở đâu, m cần ghi nhớ lại, để sau mua lại m tính cho chuẩn,
// bất kể đơn mới ghi nguồn ở đâu"). Bảng khach_nguon_goc: 1 dòng / Mã KH Kiot, app đọc bảng này để tính Online / Offline. Monsieur Claude.
//
// Bước trong sync-kiot.yml, sau khi kéo đơn + tự tạo data. CHỈ xét khách CHƯA có dòng, và khách có phiếu đầu tiên chưa quá 7 ngày (Sale còn sửa
// kênh trên phiếu đầu); quá 7 ngày là KHOÁ, phiếu mua lại ghi kênh gì cũng không đổi nguồn. Khách mua trước 2026 đã nạp 1 lần ngày 30/12/2026
// (đọc thẳng hoá đơn Kiot 2021-2025), nên khách chưa có dòng = chưa từng có phiếu trước đó.
//
// Luật (hàm xetNguon, dùng chung với lần nạp đầu):
//   1. SĐT khách có trong hội thoại Facebook / TikTok TỪ TRƯỚC hoặc đúng ngày mua đầu -> Online ('page'), dù phiếu ghi "Bán trực tiếp".
//   2. Kênh trên phiếu Kiot đầu tiên là kênh online -> Online ('phieu'). Cùng ngày đầu có nhiều phiếu: có 1 phiếu online là Online.
//   3. Sale ghi khách Online trong sổ (data nhập tay, không phải dòng job tạo) từ trước hoặc đúng ngày mua đầu -> Online ('so_sale').
//   4. Còn lại -> Offline ('phieu').
// Không tính: phiếu tạm chưa trả tiền có ngày TRƯỚC ngày tạo khách trên Kiot (phiếu báo giá gắn khách về sau, vd DH002496 của KH007932); kênh cũ
// "Facebook 1" (6/2023 một thu ngân Hiền Thuỷ để nhầm kênh này cho 81 hoá đơn bán tại quầy) = bán trực tiếp.
// KHO=1 chỉ in, không ghi. Pancake lỗi / không có khoá -> vẫn chốt theo phiếu, doi_chung = null.
const { sbAll } = require('./lib/sb.js');
const { khuTrung } = require('./lib/khu-trung.js');
const SB = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const TOKEN = process.env.PANCAKE_SESSION_TOKEN || '';
const KHO = process.env.KHO === '1';
const NGAY_MO = 7;
const ONLINE = /facebook|tiktok|tik tok|website|web|instagram|shopee|google|haravan|zalo|lazada|tiki/i;   // = RPT_KENH_ONLINE trong index.html
const H = { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chuanSo = s => { let d = String(s || '').replace(/\D/g, ''); if (/^84\d{9}$/.test(d)) d = '0' + d.slice(2); if (/^[35789]\d{8}$/.test(d)) d = '0' + d; return /^0\d{9}$/.test(d) ? d : ''; };
// ngày theo giờ VN; chuỗi không kèm múi giờ của Pancake là UTC
const ngayVN = s => { if (!s) return ''; const t = String(s); if (/^\d{4}-\d\d-\d\d$/.test(t)) return t;
  const m = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z'); return Number.isFinite(m) ? new Date(m + 7 * 3600e3).toISOString().slice(0, 10) : ''; };

// phieu: [{code, ngay, kenh, tien}] không huỷ · page: [{ngay, ten}] · so: [{ngay, kenh}] (Sale ghi Online) · tenKhach
function xetNguon({ phieu, page, so, tenKhach, daDo, taoKhach }) {
  const that = phieu.filter(x => !(x.tam && taoKhach && x.ngay < taoKhach));
  const p = (that.length ? that : phieu).map(x => /^facebook 1$/i.test(x.kenh || '') ? { ...x, kenh: 'Bán trực tiếp' } : x).sort((a, b) => a.ngay.localeCompare(b.ngay) || String(a.code).localeCompare(String(b.code)));
  if (!p.length) return null;
  const d0 = p[0].ngay, cungNgay = p.filter(x => x.ngay === d0), onl = cungNgay.find(x => ONLINE.test(x.kenh || ''));
  const dau = onl || p[0];
  const pg = page.filter(x => x.ngay && x.ngay <= d0).sort((a, b) => a.ngay.localeCompare(b.ngay))[0];
  const ss = so.filter(x => x.ngay && x.ngay <= d0 && ONLINE.test(x.kenh || '')).sort((a, b) => a.ngay.localeCompare(b.ngay))[0];
  const ra = { phieu: dau.code, phieu_ngay: d0, phieu_kenh: dau.kenh || null, doi_chung: pg ? true : daDo ? false : null };
  if (/shopee/i.test(tenKhach || '')) return { ...ra, nguon: 'Online', kenh: /shopee/i.test(dau.kenh || '') ? dau.kenh : 'Shopee', ngay: d0, can_cu: 'shopee' };
  if (pg) return { ...ra, nguon: 'Online', kenh: onl ? onl.kenh : pg.ten, ngay: pg.ngay, can_cu: 'page' };
  if (onl) return { ...ra, nguon: 'Online', kenh: onl.kenh, ngay: d0, can_cu: 'phieu' };
  if (ss) return { ...ra, nguon: 'Online', kenh: ss.kenh || null, ngay: ss.ngay, can_cu: 'so_sale' };
  return { ...ra, nguon: 'Offline', kenh: dau.kenh || 'Bán trực tiếp', ngay: d0, can_cu: 'phieu' };
}
// Trang Pancake -> tên kênh như trên Kiot
function kenhTrang(ten, nenTang) {
  const t = String(ten || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const nen = /tiktok/i.test(nenTang || '') ? 'Tiktok' : 'Facebook';
  const p = /ming ying|hoang duong/.test(t) ? 'Hoàng Dương MingYing' : /tu tai vien|nen bo/.test(t) ? 'Nến Bơ' : /chanh tam/.test(t) ? 'Chánh Tâm'
    : /thoi dai|shidai/.test(t) ? 'Shidai' : /hien thuy/.test(t) ? 'Hiền Thuỷ' : '';
  return (nen + ' ' + p).trim();
}

async function lay(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status < 500 && r.status !== 429) return null; } catch (e) { /* thử lại */ }
    await sleep(2000 * (i + 1));
  }
  return null;
}
// Dò SĐT trên mọi trang Facebook / TikTok. null = không dò được trọn vẹn.
let _trang = null;
async function doPage(cacSo) {
  if (!TOKEN || !cacSo.length) return null;
  if (!_trang) { const j = await lay('https://pancake.vn/api/v1/pages?access_token=' + TOKEN);
    _trang = ((j && j.categorized && j.categorized.activated) || []).filter(p => p.platform !== 'personal_zalo'); }
  if (!_trang.length) return null;
  const ra = [];
  for (const so of cacSo) for (const p of _trang) {
    const j = await lay(`https://pancake.vn/api/v1/pages/${p.id}/conversations/search?q=${so}&access_token=${TOKEN}`);
    if (!j || !j.conversations) return null;
    j.conversations.forEach(c => { if (c.searched_message_id || (c.recent_phone_numbers || []).some(z => String(z.phone_number || '').replace(/\D/g, '').slice(-9) === so.slice(-9)))
      ra.push({ ngay: ngayVN(c.inserted_at), ten: kenhTrang(p.name, p.platform) }); });
  }
  return ra;
}

module.exports = { xetNguon, kenhTrang, chuanSo, ngayVN, ONLINE };
if (require.main === module) (async () => {
  if (!KHOA) { console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
  const tuMo = new Date(Date.now() + 7 * 3600e3 - NGAY_MO * 86400e3).toISOString().slice(0, 10);
  // CSDL tự chọn khách cần xét (chưa có dòng, hoặc phiếu đầu còn trong 7 ngày) -> mỗi lượt chỉ đọc vài khách, không kéo cả bảng
  const r = await fetch(`${SB}/rest/v1/rpc/khach_can_xet_nguon`, { method: 'POST', headers: H, body: JSON.stringify({ p_tu: tuMo }) });
  if (!r.ok) throw new Error('khach_can_xet_nguon lỗi ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const ds = await r.json();
  if (!ds.length) { console.log('Không có khách mới cần ghi nguồn gốc.'); return; }
  const ghi = []; let doi = 0;
  for (const k of ds) {
    const so = [...new Set((k.so || []).map(chuanSo).filter(Boolean))];
    // đã đối chứng được page rồi thì khỏi dò lại
    let page = (k.page || []).map(x => ({ ngay: ngayVN(x.ngay), ten: kenhTrang(x.ten, x.nen) })), daDo = false;
    const d0 = (k.phieu || []).filter(x => !(x.tam && k.tao && x.ngay < k.tao)).map(x => x.ngay).sort()[0] || '';
    if (!page.some(x => x.ngay && x.ngay <= d0) && !(k.cu && k.cu.doi_chung !== null)) {
      const p = await doPage(so).catch(() => null);
      if (p) { page = page.concat(p); daDo = true; }
    }
    if (k.cu && k.cu.doi_chung === true && k.cu.can_cu === 'page') continue;   // đã chắc
    if (k.cu && k.cu.doi_chung === false) daDo = true;
    const x = xetNguon({ phieu: k.phieu || [], page, so: k.so_sale || [], tenKhach: k.ten, daDo, taoKhach: k.tao || '' });
    if (!x) continue;
    if (k.cu && k.cu.nguon === x.nguon && (k.cu.kenh || '') === (x.kenh || '') && k.cu.phieu === x.phieu && k.cu.doi_chung === x.doi_chung) continue;
    if (k.cu && k.cu.nguon !== x.nguon) { doi++; console.log(`  Đổi (phiếu đầu dưới ${NGAY_MO} ngày): ${k.ma_kh} ${k.cu.nguon} -> ${x.nguon} (${x.can_cu}, ${x.kenh || ''})`); }
    ghi.push({ ma_kh: k.ma_kh, ...x, cap_nhat_luc: new Date().toISOString() });
  }
  console.log(`Nguồn gốc khách: xét ${ds.length}, ghi ${ghi.length} (Online ${ghi.filter(x => x.nguon === 'Online').length}, đổi ${doi}).`);
  if (KHO) { ghi.forEach(x => console.log('  ', x.ma_kh, x.nguon, x.can_cu, x.kenh, x.phieu, x.ngay)); return; }
  for (let i = 0; i < ghi.length; i += 200) {
    const w = await fetch(`${SB}/rest/v1/khach_nguon_goc?on_conflict=ma_kh`, { method: 'POST',
      headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(khuTrung(ghi.slice(i, i + 200), x => x.ma_kh)) });
    if (!w.ok) throw new Error('Ghi khach_nguon_goc lỗi ' + w.status + ' ' + (await w.text()).slice(0, 200));
  }
})().catch(e => { console.error('LỖI:', e.message); process.exit(1); });
