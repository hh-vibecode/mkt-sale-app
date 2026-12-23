// TỰ TẠO ĐƠN PANCAKE + GẮN THẺ cho khách để lại SĐT trong hội thoại (anh Hải 28/9/2026:
// "bắt đầu từ hôm nay khách sỉ hay lẻ có số đt cứ tự gắn thẻ xong đẩy về app").
// Chạy TRƯỚC bước đồng bộ Pancake trong sync-datahub.yml -> đơn vừa tạo về app ngay lượt đó.
//
// Quét hội thoại FACEBOOK (inbox + bình luận) có cập nhật từ 28/9/2026 trên các page có shop POS.
// Zalo cá nhân KHÔNG làm (công Sale). Với mỗi hội thoại có SĐT hợp lệ:
//   - SĐT đã có ở bất kỳ đâu (app, Kiot, đơn Pancake cũ ở 1 trong các shop) = KHÁCH CŨ -> không tạo gì,
//     chỉ gắn thẻ KH SỈ / KH LẺ nếu khách POS cũ còn thiếu thẻ ("trùng có data rồi thì đừng sờ").
//   - Còn lại = KHÁCH MỚI -> tạo 1 đơn trắng (trạng thái Mới) trên shop của page, nối đúng hội thoại, gắn thẻ:
//     thẻ hội thoại có KH SỈ / KH LẺ thì theo đó, không thì page Shidai = KH SỈ, page khác = KH LẺ.
//     Khách Sỉ ghi luôn phân loại "Lead mới" (chưa gán Sale -> tab Gán data). KHÔNG nhắn gì cho khách.
//   - 1 hội thoại nhiều SĐT = 1 khách, 1 đơn. 1 SĐT ở nhiều hội thoại = 1 đơn (hội thoại mới nhất).
//   - SĐT xuất hiện ở từ 3 hội thoại khác người trở lên trong lượt quét = số hotline / nhân viên -> bỏ.
// Mọi SĐT đã xử lý ghi vào bảng pancake_tu_tao_don -> lượt sau không làm lại.
// Chạy: KHO=1 để chỉ liệt kê, không tạo / không ghi.
const fs = require('fs'), path = require('path');
const { sbAll } = require('./lib/sb');

const SUPABASE_URL = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const KEYS = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'supabase-keys.local.txt'), 'utf8'); } catch (e) { return ''; } })();
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || (KEYS.match(/SERVICE_ROLE_KEY:\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
const TOKEN = process.env.PANCAKE_SESSION_TOKEN || (KEYS.match(/PANCAKE_SESSION_TOKEN[^\n]*\n\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
if (!KHOA || !TOKEN) { console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY / PANCAKE_SESSION_TOKEN'); process.exit(1); }
const XEM = process.env.KHO === '1';

const MOC_BAT_DAU = Date.parse('2026-09-27T17:00:00Z');       // 00:00 ngày 28/9/2026 giờ VN
const CUA_SO = (Number(process.env.CUA_SO_NGAY) || 3) * 864e5;                                    // mỗi lượt xét hội thoại cập nhật trong 3 ngày gần nhất
const SHIDAI = 1943052948;
// page Facebook -> shop POS (lấy theo đơn thật trong datahub_orders)
const PAGE_SHOP = {
  '506247572578559': SHIDAI,        // Thời Đại - Tổng Kho Sỉ (Sỉ)
  '107224335550589': 1022031789,    // Chánh Tâm
  '105133802417722': 1943096391,    // Siêu Thị Phật Giáo Hiền Thuỷ
  '107792638827892': 715061393,     // Hiền Thủy - Siêu Thị Đồ Thờ
  '100667699549693': 408040224,     // Nến Bơ - Tự Tại Viên
  '1212423508625663': 1329078225,   // Hoàng Dương / Ming Ying (Facebook, brand CT — anh chốt 14/12/2026)
};
// 100965386 + 1021966905 (CT3, CT4) bỏ 29/11/2026: Pancake báo cửa hàng không tồn tại
const SHOPS = [1022031789, 1943057093, 1943096391, 715061393, 408077426, SHIDAI, 408040224, 1329071685, 1329078225];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const l9 = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
const chuanSo = s => { let d = String(s || '').replace(/\D/g, ''); if (/^84\d{9}$/.test(d)) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
const utc = s => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? s : s + 'Z');
const H = { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json' };
const pos = p => `https://pos.pages.fm/api/v1/${p}${p.includes('?') ? '&' : '?'}access_token=${TOKEN}`;
async function lay(url) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status < 500 && r.status !== 429) return null; } catch (e) { /* thử lại */ }
    await sleep(2000 * (i + 1));
  }
  return null;
}
async function ghiNhatKy(dong) {
  if (XEM) return;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/pancake_tu_tao_don?on_conflict=so`, {
    method: 'POST', headers: Object.assign({ Prefer: 'resolution=ignore-duplicates,return=minimal' }, H), body: JSON.stringify(dong) });
  if (!r.ok) console.error('  ghi nhật ký lỗi', r.status, (await r.text()).slice(0, 150));
}
const tenThe = t => typeof t === 'string' ? t : (t && (t.name || t.text)) || '';
// KHÔNG PHẢI HỎI HÀNG -> bỏ, không tạo đơn (anh Hải 28/9: "nội dung k phải hỏi hàng clear hết"). Thử trên 265 hội thoại
// lô 28/9: bắt đúng 6 ca rác (xin việc, xin làm CTV, rao dịch vụ video, người rao bán tượng/nến, tin rác vay tiền), 0 khách thật.
const RAC = /(tuyển (nhân viên|dụng|người|ctv|cộng tác)|còn tuyển|ứng tuyển|xin việc|việc làm|(làm|tuyển) cộng tác viên|cho vay|vay (vốn|tiền|nhanh|tín chấp)|giải ngân|cần là có|đến là duyệt|bên (em|mình|tôi) (có )?(sản xuất|nhận làm|chuyên cung cấp|có nhiều)|em nhận làm|nhận làm (video|web|quảng cáo|thiết kế)|shop ib (với|cho) mình|gieo duyên|lãi suất|nhận chạy (ads|quảng cáo)|thiết kế web|dạy kèm|khóa học|mong hợp tác)/i;
// NGƯỜI CHÀO HÀNG / DỊCH VỤ tiếp cận shop (anh Hải 02/10/2026, ca #1845 "đơn vị vận chuyển... nhận ủy thác 5k/kg") -> không phải khách.
// Quét lại 272 hội thoại lô 28/9: chỉ trúng đúng ca đó, không trúng khách thật.
// 23/12/2026: BỎ 'muốn hợp tác' (Tâm Hùng 07/12 bấm câu mẫu "Muốn hợp tác" = khách SỈ thật, bị loại oan); 'xưởng sản xuất' chỉ bắt câu
// tự giới thiệu (là / có xưởng), không bắt câu khách hỏi "cửa hàng hay xưởng sản xuất ạ" (Hải Nam 14/10).
const RAO = /(đơn vị vận chuyển chưa|nhận (ủy|uỷ) thác|(ủy|uỷ) thác (nhập|xuất|hàng)|vận chuyển giá|\d+\s*k\s*\/\s*(kg|khối|cbm)|\/\s*cbm|kho bên (china|trung quốc|tq|quảng châu)|hàng về sau \d|tư vấn (về )?thuế|thủ tục nhập hàng|nhập khẩu chính ngạch|order hàng (trung|tq|quảng)|bên (em|mình|chị|anh) (chuyên|là đơn vị|nhận|cung cấp|bên mảng)|chuyên cung cấp|dịch vụ (vận chuyển|kế toán|thuế|quảng cáo|marketing|seo)|phần mềm (quản lý|bán hàng)|bên (em|mình) có (dịch vụ|xưởng|nhà máy)|(là|có) xưởng sản xuất|xưởng bên em|mời hợp tác|đề xuất hợp tác)/i;
const nhieuSo = t => (t.match(/(?:\+?84|0)[35789](?:[\s.]?\d){8}/g) || []).length >= 3;   // 1 tin chứa từ 3 số = tin rác rao
async function laRac(h) {
  let cid = null;
  const c = await lay(`https://pancake.vn/api/v1/pages/${h.page}/conversations/${h.conv}?access_token=${TOKEN}`);
  cid = c && (((c.conversation || c).customers || c.customers || [])[0] || {}).id;
  if (!cid) return '';
  const m = await lay(`https://pancake.vn/api/v1/pages/${h.page}/conversations/${h.conv}/messages?customer_id=${cid}&access_token=${TOKEN}`);
  const kh = ((m && m.messages) || []).filter(x => String(x.from && x.from.id) !== String(h.page))
    .map(x => String(x.original_message || x.message || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Sale VỪA tạo đơn cho hội thoại này (hub chưa kịp đồng bộ, trễ tới 10 phút) -> không tạo trùng
  if (((m && m.recent_orders) || []).length) h.coDonMoi = true;
  const t = kh.find(x => RAC.test(x) || RAO.test(x) || nhieuSo(x));
  // khách gửi nhiều số -> CHỈ lấy số gửi SAU CÙNG (anh Hải 28/9: số trước thường là số nhầm / số cũ)
  const so = [];
  kh.forEach(x => (x.match(/(?:\+?84|0)[35789](?:[\s.]?\d){8}/g) || []).forEach(s => { const c = chuanSo(s); if (c) so.push(c); }));
  if (so.length) h.soCuoi = so[so.length - 1];
  return t ? t.slice(0, 80) : '';
}

// LỊCH CHẠY: 28/9/2026 chỉ 6h và 18h giờ VN (để Sale tự tạo đơn trước, job chỉ vét). 05/11/2026 đổi MỖI TIẾNG 6h–22h (anh Hải: ca 1 khách
// page Shidai để SĐT 11:56, Sale tạo đơn 16:29 -> gần 5 tiếng khách không có trong app vì job phải đợi tới 18h). Sale vẫn có tối đa
// 1 tiếng tự tạo trước; trùng đơn thì app gộp theo SĐT. Workflow gọi mỗi 10 phút; lượt ĐẦU TIÊN sau mỗi mốc mới chạy thật (job_moc).
// CHAY_NGAY=1 để chạy ngay (không xét giờ).
const KHUNG_GIO_VN = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const TEN_JOB = 'tu-tao-don-hoi-thoai';
function mocGanNhat(now) {                                   // mốc 6h/18h VN gần nhất đã qua, trả về ms UTC
  const vn = new Date(now + 7 * 3600e3);
  const ngay = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3600e3;   // 0h VN hôm nay
  const cac = [...KHUNG_GIO_VN.map(h => ngay + h * 3600e3), ...KHUNG_GIO_VN.map(h => ngay - 864e5 + h * 3600e3)];
  return Math.max(...cac.filter(t => t <= now));
}

(async () => {
  const moc = mocGanNhat(Date.now());
  if (process.env.CHAY_NGAY !== '1') {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/job_moc?ten=eq.${TEN_JOB}&select=luc&limit=1`, { headers: H });
    const luc = r.ok ? Date.parse(((await r.json())[0] || {}).luc || 0) : NaN;
    if (!r.ok) { console.error('Không đọc được job_moc', r.status); process.exit(1); }
    if (luc >= moc) { console.log(`Chưa tới giờ (chạy 6h và 18h VN) — lần gần nhất ${new Date(luc + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} giờ VN.`); return; }
    // GIÀNH MỐC trước khi chạy (29/9/2026): lúc 18h có 2 lượt workflow chạy chồng (lượt 10 phút + lượt quét toàn bộ),
    // cả 2 cùng đọc "chưa chạy" -> chạy đôi, có khách mới là tạo TRÙNG đơn. Chỉ lượt cập nhật được dòng mốc
    // (điều kiện luc < mốc, CSDL tự khoá dòng) mới chạy tiếp; lượt kia nhận 0 dòng -> thoát.
    const g = await fetch(`${SUPABASE_URL}/rest/v1/job_moc?ten=eq.${TEN_JOB}&luc=lt.${new Date(moc).toISOString()}`, {
      method: 'PATCH', headers: Object.assign({ Prefer: 'return=representation' }, H),
      body: JSON.stringify({ luc: new Date().toISOString(), ghi_chu: 'đang chạy' }) });
    if (!g.ok) { console.error('Không giành được mốc job_moc', g.status); process.exit(1); }
    if (!(await g.json()).length) { console.log('Lượt khác đã nhận mốc này — thoát để khỏi chạy đôi.'); return; }
  }
  const tu = Math.max(MOC_BAT_DAU, Date.now() - CUA_SO);
  // 1) SĐT đã có ở mọi nguồn khách
  const coRoi = new Set();
  const them = (rows, cot) => rows.forEach(r => String(r[cot] || '').split(/[,;\/\s]+/).forEach(x => { const k = l9(x); if (k) coRoi.add(k); }));
  const docSo = (t, q, cot) => sbAll(SUPABASE_URL, KHOA, t, q).then(rows => them(rows, cot));
  await Promise.all([
    docSo('datahub_orders', 'select=phone', 'phone'),
    sbAll(SUPABASE_URL, KHOA, 'datahub_orders', 'select=internal_note&internal_note=not.is.null')
      .then(rows => rows.forEach(r => (String(r.internal_note).match(/(?:\+?84|0)[35789](?:[\s.]?\d){8}/g) || []).forEach(x => { const k = l9(x); if (k) coRoi.add(k); }))),
    docSo('datahub_manual', 'select=phone', 'phone'),
    docSo('saleretail_manual', 'select=si_sdt&si_sdt=not.is.null', 'si_sdt'),
    docSo('salesi_crm', 'select=phone', 'phone'),
    docSo('kiot_customers', 'select=phone', 'phone'),
  ]);
  const daXuLy = new Set(), convDaXuLy = new Set();
  (await sbAll(SUPABASE_URL, KHOA, 'pancake_tu_tao_don', 'select=so,conversation_id')).forEach(r => { daXuLy.add(r.so); if (r.conversation_id) convDaXuLy.add(r.conversation_id); });
  const convCoDon = new Set((await sbAll(SUPABASE_URL, KHOA, 'datahub_orders', 'select=conversation_id&conversation_id=not.is.null')).map(r => r.conversation_id));

  // 2) quét hội thoại có SĐT cập nhật từ mốc
  const hoiThoai = [];
  for (const pg of Object.keys(PAGE_SHOP)) {
    const st = await lay(`https://pancake.vn/api/v1/pages/${pg}/settings?access_token=${TOKEN}`);
    const theMap = {}; ((st && st.settings && st.settings.tags) || []).forEach(t => { theMap[t.id] = t.text; });
    let n = 0, lastId = null, cuLienTiep = 0;
    for (let trang = 0; trang < 40; trang++) {
      const d = await lay(`https://pancake.vn/api/v1/pages/${pg}/conversations?access_token=${TOKEN}${n ? `&current_count=${n}` : ''}${lastId ? `&last_conversation_id=${lastId}` : ''}`);
      const cv = (d && d.conversations) || [];
      if (!cv.length) break;
      let moi = 0;
      cv.forEach(c => {
        if (utc(c.updated_at) < tu) return;
        moi++;
        const so = [...new Set((c.recent_phone_numbers || []).map(p => chuanSo(p.phone_number || p.captured)).filter(Boolean))];
        if (!so.length || !['INBOX', 'COMMENT'].includes(c.type)) return;
        const kh = (c.customers || [])[0] || {};
        hoiThoai.push({ page: pg, shop: PAGE_SHOP[pg], conv: c.id, ten: kh.name || (c.from || {}).name || '', psid: c.from_psid || kh.fb_id || '',
          so, the: (c.tags || []).map(t => theMap[t] || t).map(String), dau: c.inserted_at, cuoi: c.updated_at });
      });
      cuLienTiep = moi ? 0 : cuLienTiep + 1;
      if (cuLienTiep >= 2) break;                             // 2 trang liền toàn hội thoại cũ -> hết phần mới
      n += cv.length; lastId = cv[cv.length - 1].id;
      await sleep(250);
    }
  }
  // số xuất hiện ở >= 3 hội thoại khác người -> hotline / nhân viên
  const demNguoi = {};
  hoiThoai.forEach(h => h.so.forEach(s => { (demNguoi[s] = demNguoi[s] || new Set()).add(h.psid || h.conv); }));
  const soRac = new Set(Object.keys(demNguoi).filter(s => demNguoi[s].size >= 3));

  // 3) chia khách cũ / khách mới
  hoiThoai.sort((a, b) => utc(b.cuoi) - utc(a.cuoi));
  const daChon = new Set(), moi = [], cu = [];
  for (const h of hoiThoai) {
    h.so = h.so.filter(s => !soRac.has(s));
    if (!h.so.length || convCoDon.has(h.conv) || convDaXuLy.has(h.conv)) continue;
    if (h.so.some(s => daXuLy.has(l9(s)) || daChon.has(s))) continue;
    h.so.forEach(s => daChon.add(s));
    (h.so.some(s => coRoi.has(l9(s))) ? cu : moi).push(h);
  }
  // khách "mới" với app nhưng đã có khách POS ở 1 trong các shop (đơn Pancake cũ app không lưu) -> khách cũ
  for (const h of moi.slice()) {
    for (const shop of SHOPS) {
      const j = await lay(pos(`shops/${shop}/customers?search=${h.so[0]}`));
      const c = ((j && j.data) || []).find(x => (x.phone_numbers || []).some(p => l9(p) === l9(h.so[0])));
      if (c) { h.posCu = { shop, id: c.id, the: (c.tags || []).map(tenThe) }; moi.splice(moi.indexOf(h), 1); cu.push(h); break; }
      await sleep(120);
    }
  }
  // khách "mới": đọc tin khách nhắn, tin rác / xin việc / người rao bán -> bỏ, ghi nhật ký để khỏi xét lại
  const rac = [];
  for (const h of moi.slice()) {
    const ly = await laRac(h);
    if (ly) { rac.push(h); moi.splice(moi.indexOf(h), 1); h.lyRac = ly; }
    else if (h.coDonMoi) { moi.splice(moi.indexOf(h), 1); cu.push(h); }
    await sleep(120);
  }
  const theCua = h => h.the.some(t => /KH SỈ/i.test(t)) ? 'KH SỈ' : h.the.some(t => /KH LẺ/i.test(t)) ? 'KH LẺ' : h.shop === SHIDAI ? 'KH SỈ' : 'KH LẺ';
  console.log(`Hội thoại FB có SĐT cập nhật từ ${new Date(tu).toISOString().slice(0, 16)}: ${hoiThoai.length} · số hotline bỏ: ${soRac.size}`
    + ` · khách cũ: ${cu.length} · bỏ vì không phải hỏi hàng: ${rac.length} · KHÁCH MỚI tạo đơn: ${moi.length}`);
  rac.forEach(h => console.log('  bỏ', h.page, h.ten, '"' + h.lyRac + '"'));
  moi.forEach(h => console.log('  mới', h.page, h.ten, '…' + h.so[0].slice(-4), theCua(h)));
  if (XEM) { console.log('(KHO=1: không tạo / không ghi)'); return; }
  for (const h of rac) await ghiNhatKy({ so: l9(h.so[0]), page_id: h.page, conversation_id: h.conv, ten: h.ten, nhan_dau: h.dau,
    loi: 'bỏ: không phải hỏi hàng - "' + h.lyRac + '"' });

  // 4) khách cũ: chỉ gắn thẻ bù nếu khách POS thiếu thẻ KH SỈ / KH LẺ, ghi nhật ký để khỏi xét lại
  let theBu = 0;
  for (const h of cu) {
    let ghiChu = 'khách cũ: đã có trong app/Kiot';
    if (h.posCu && !h.posCu.the.some(t => /KH SỈ|KH LẺ/i.test(t))) {
      const the = h.posCu.shop === SHIDAI ? 'KH SỈ' : theCua(h);
      const r = await fetch(pos(`shops/${h.posCu.shop}/customers/${h.posCu.id}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer: { tags: [...h.posCu.the, the] } }) });
      ghiChu = r.ok ? 'khách cũ: gắn thẻ bù ' + the : 'khách cũ: gắn thẻ bù lỗi ' + r.status;
      if (r.ok) theBu++;
    } else if (h.posCu) ghiChu = 'khách cũ: có đơn Pancake cũ, đủ thẻ';
    await ghiNhatKy({ so: l9(h.so[0]), page_id: h.page, conversation_id: h.conv, shop_id: h.posCu ? h.posCu.shop : null,
      customer_id: h.posCu ? h.posCu.id : null, ten: h.ten, nhan_dau: h.dau, loi: ghiChu });
  }

  // 5) khách mới: tạo đơn + gắn thẻ (+ "Lead mới" nếu là Sỉ)
  let ok = 0; const loi = [];
  for (const h of moi) {
    const so = h.soCuoi || h.so[0], the = theCua(h);
    const than = { bill_full_name: h.ten || so, bill_phone_number: so, page_id: h.page, conversation_id: h.conv,
      note: 'Tạo tự động từ hội thoại có SĐT — app MKT/Sale', items: [] };
    if (h.psid && /^\d+$/.test(h.psid)) than.customer = { name: h.ten || so, phone_numbers: [so], fb_id: h.page + '_' + h.psid };
    try {
      const r = await fetch(pos(`shops/${h.shop}/orders`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(than) });
      const j = await r.json().catch(() => ({})); const d = j.data || {};
      if (!d.id) {
        loi.push(so + ' tạo đơn ' + r.status);
        await ghiNhatKy({ so: l9(so), page_id: h.page, conversation_id: h.conv, shop_id: h.shop, ten: h.ten, nhan_dau: h.dau, loi: 'tạo đơn: ' + r.status + ' ' + (j.message || '') });
        continue;
      }
      const cid = d.customer && d.customer.id; let tl = null;
      if (cid) {
        const p = await fetch(pos(`shops/${h.shop}/customers/${cid}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: { tags: [the] } }) });
        if (!p.ok) tl = 'gắn thẻ ' + p.status;
      } else tl = 'không có customer_id';
      await ghiNhatKy({ so: l9(so), page_id: h.page, conversation_id: h.conv, shop_id: h.shop, order_id: String(d.id), system_id: Number(d.system_id) || null,
        customer_id: cid || null, ten: h.ten, the, nhan_dau: h.dau, loi: tl });
      if (h.shop === SHIDAI && d.system_id) {
        await fetch(`${SUPABASE_URL}/rest/v1/saleretail_manual?on_conflict=lead_id`, { method: 'POST',
          headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, H),
          body: JSON.stringify([{ lead_id: 'L-SD-' + String(d.system_id).padStart(4, '0'), si_phan_loai: 'Lead mới', updated_by: 'Monsieur Claude', updated_at: new Date().toISOString() }]) });
      }
      if (tl) loi.push(so + ' ' + tl); else ok++;
    } catch (e) { loi.push(so + ' ' + e.message); }
    await sleep(250);
  }
  await fetch(`${SUPABASE_URL}/rest/v1/job_moc?on_conflict=ten`, { method: 'POST',
    headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, H),
    body: JSON.stringify([{ ten: TEN_JOB, luc: new Date().toISOString(), ghi_chu: `${ok} đơn mới · ${theBu} gắn thẻ bù · ${rac.length} bỏ rác` }]) });
  console.log(`XONG: tạo đơn + gắn thẻ ${ok}/${moi.length} khách mới · gắn thẻ bù ${theBu} khách cũ` + (loi.length ? ' · LỖI ' + loi.length + ': ' + loi.slice(0, 5).join(' | ') : ''));
  if (loi.length) process.exitCode = 1;
})().catch(e => { console.error('LỖI:', e.message); process.exit(1); });
