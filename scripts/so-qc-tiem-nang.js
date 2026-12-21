// SO KHỚP CUỐI NGÀY: KHÁCH TIỀM NĂNG QC ↔ KHÁCH TRÊN APP (anh Hải 11/12/2026: "qc nó kéo đủ hết, sao m k định kỳ hàng ngày cuối ngày so sánh
// vs nó để xem có thiếu data tiềm năng k mà cho vào", "làm hệ thống cảnh báo cho t nhé"). Monsieur Claude.
// Bối cảnh: 08–11/12 đồng bộ Pancake đứng 4 ngày; soát lại thấy 4 khách tiềm năng QC có đơn Pancake nhưng KHÔNG lên app vì thẻ
// LEAD TIỀM NĂNG job gan-the-qc gắn đã bị gỡ trên Pancake (đơn không SĐT phải có thẻ mới vào Master — luật 27/9).
//
// Mỗi lượt:
//  1. Lấy khách tiềm năng QC = view qc_khach_tiem_nang_ngay, nhom 'tiem_nang' hoặc chua_khai_thac (đúng tệp gan-the-qc gắn LEAD TIỀM NĂNG).
//  2. Nạp app (nap-app, đúng hàm dựng Master) -> khách nào nối được (hội thoại của khách / SĐT 9 số cuối) = CÓ TRÊN APP.
//  3. Khách chưa có:
//     - TikTok / Zalo: không có shop POS, không vào Master, theo dõi ở Daily Task (anh chốt 27/11) -> chỉ đếm theo_doi.
//     - QC chấm lần đầu < 1 ngày mà chưa có đơn: gan-the-qc đang xử lý (10 phút / lượt) -> đếm cho.
//     - Có đơn Pancake: đọc thẻ khách POS THẬT trên Pancake (đọc ngay trước khi ghi — PUT ghi đè cả bộ, bài học 30/9):
//         · đã có thẻ TIỀM NĂNG mà app chưa thấy -> chỉ đồng bộ datahub_orders.customer_tags (tự sửa).
//         · không có thẻ trạng thái nào (chỉ KH SỈ / KH LẺ hoặc trống):
//             - job ĐÃ TỪNG gắn LEAD TIỀM NĂNG (nhật ký pancake_gan_the_qc the_sau có TIỀM NĂNG / gan_lai_luc) = người trên Pancake gỡ tay
//               -> THÔI, không gắn lại, không nút đỏ, chỉ ghi (anh Hải 21/12/2026: "gỡ tay r thì thôi, gỡ lần 1 r thì thôi luôn").
//             - job chưa từng gắn (gan-the-qc lỗi / bỏ qua) -> GẮN LEAD TIỀM NĂNG (tự sửa, nhật ký ket 'gan_lai').
//         · Sale đã đặt thẻ trạng thái khác (CHỐT ĐƠN / LEAD KO ĐẠT / LEAD ĐẠT…) -> tôn trọng Sale, báo để anh biết.
//     - Không có đơn Pancake quá 1 ngày -> báo (gan-the-qc lẽ ra đã tạo).
//  4. Ghi 1 dòng so_qc_tiem_nang (app đọc: còn thiếu / lỗi / quá 26 tiếng không chạy = nút đỏ + popup). job_moc 'so-qc-tiem-nang'.
// Lịch: bước trong sync-datahub.yml, 1 lần / ngày, lượt đầu tiên sau 22h VN (đã qua lượt chấm QC 20h–22h). CHAY_NGAY=1 bỏ lịch.
// KHO=1 chạy thử: không gắn thẻ, không ghi gì.
const fs = require('fs'), path = require('path'), vm = require('vm');
const KEYS = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'supabase-keys.local.txt'), 'utf8'); } catch (e) { return ''; } })();
const TOKEN = process.env.PANCAKE_SESSION_TOKEN || (KEYS.match(/PANCAKE_SESSION_TOKEN[^\n]*\n\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || (KEYS.match(/SERVICE_ROLE_KEY:\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
if (!KHOA || !TOKEN) { console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY / PANCAKE_SESSION_TOKEN'); process.exit(1); }
const SB = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const HSB = { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json' };
const XEM = process.env.KHO === '1';
const THE = 'LEAD TIỀM NĂNG';
const an = s => String(s || '').split(TOKEN).join('***');
const pos = p => `https://pos.pages.fm/api/v1/${p}${p.includes('?') ? '&' : '?'}access_token=${TOKEN}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function lay(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status < 500 && r.status !== 429) return null; } catch (e) { /* thử lại */ }
    await sleep(1500 * (i + 1));
  }
  return null;
}
// LEAD ĐẠT KHÔNG tính là Sale đã quyết: gan-the-qc tự gắn khi QC xếp đạt, QC đổi sang tiềm năng thì job thêm LEAD TIỀM NĂNG (như daXep của gan-the-qc)
const coTrangThai = tags => tags.map(x => String(x).toUpperCase().trim()).find(x => /CHỐT ĐƠN|LEAD KO ĐẠT|TIỀM NĂNG|BÀN GIAO/.test(x)) || null;

(async () => {
  const { napApp, masterCua, tai } = require('./lib/nap-app');
  const now = Date.now(), vn = new Date(now + 7 * 3600e3), homVN = vn.toISOString().slice(0, 10);
  if (process.env.CHAY_NGAY !== '1') {
    if (vn.getUTCHours() < 22) { console.log('So khớp QC: chưa tới giờ (sau 22h VN).'); return; }
    const m = (await tai('job_moc', 'select=luc&ten=eq.so-qc-tiem-nang'))[0];
    if (m && new Date(new Date(m.luc).getTime() + 7 * 3600e3).toISOString().slice(0, 10) === homVN) { console.log('So khớp QC: hôm nay đã chạy.'); return; }
  }
  const ghiMoc = (ghi_chu) => XEM ? null : fetch(`${SB}/rest/v1/job_moc?on_conflict=ten`, { method: 'POST',
    headers: { ...HSB, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ten: 'so-qc-tiem-nang', luc: new Date().toISOString(), ghi_chu }) }).catch(() => null);
  const ghiKq = (row) => XEM ? null : fetch(`${SB}/rest/v1/so_qc_tiem_nang`, { method: 'POST', headers: { ...HSB, Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  try {
    const v = await tai('qc_khach_tiem_nang_ngay', 'select=ngay,nhom,ly_do_nhom,chua_khai_thac,nen_tang,kenh,page_id,pancake_conversation_id,ten_khach,sdt,sale&order=pancake_conversation_id');
    const tn = v.filter(q => q.pancake_conversation_id && (q.nhom === 'tiem_nang' || q.chua_khai_thac === true));
    const ctx = await napApp();
    const conv = new Set(), sdt = new Set();
    for (const L of ['Lẻ', 'Sỉ']) {
      masterCua(ctx, L); ctx.__L = L;
      vm.runInContext(`(()=>{window._rptSlType=__L;window._kiotOrdByCode=null;rptSlXoaCache();
        window.__ds=rptSlBuildMaster().map(r=>({c:bcnPcConvs(r),p:[].concat(r.phones||[],r.phone||[]).map(v=>v&&typeof v==='object'?v.so:v).map(v=>String(v||'')).join(' ')}));})()`, ctx);
      vm.runInContext('window.__ds', ctx).forEach(x => { x.c.forEach(c => conv.add(c)); x.p.split(/[^0-9]+/).filter(p => p.length >= 9).forEach(p => sdt.add(p.slice(-9))); });
    }
    const dhc = {};
    vm.runInContext('dhOrders', ctx).forEach(o => { if (o.conversation_id) (dhc[o.conversation_id] = dhc[o.conversation_id] || []).push(o); });
    // SĐT: view QC hay thiếu (khách gửi số mà QC không ghi) -> lấy thêm SĐT job tạo đơn hội thoại đã đọc (pancake_tu_tao_don.so)
    // vd Ngô Thắm 11/12: view không SĐT, job tạo đơn thấy 0904… = khách cũ (KL CHỊ THẮM KH007866 đã có trên app) nên không tạo đơn
    const soJob = {};
    (await tai('pancake_tu_tao_don', 'select=conversation_id,so&conversation_id=not.is.null&order=conversation_id')).forEach(x => { (soJob[x.conversation_id] = soJob[x.conversation_id] || []).push(String(x.so || '')); });
    const soCua = q => String(q.sdt || '').split(/[^0-9]+/).concat(soJob[q.pancake_conversation_id] || []).filter(p => p.length >= 9).map(p => p.slice(-9));
    const thieuConv = tn.filter(q => !conv.has(q.pancake_conversation_id) && !soCua(q).some(p => sdt.has(p)));
    // lần chấm ĐẦU TIÊN của hội thoại (view chỉ giữ lần mới nhất) + nhật ký gắn lại
    const dauTien = {}, daGanLai = new Set(), daCo = new Set();
    if (thieuConv.length) {
      const ids = thieuConv.map(q => q.pancake_conversation_id);
      for (let i = 0; i < ids.length; i += 40) {
        const g = ids.slice(i, i + 40).map(c => '"' + encodeURIComponent(c) + '"').join(',');
        const rv = await tai('sale_response_review', `select=id,conv_id&conv_id=in.(${g})&order=id`), cuaRv = {};
        rv.forEach(x => cuaRv[x.id] = x.conv_id);
        for (let j = 0; j < rv.length; j += 150)
          (await tai('qc_khach_tiem_nang', 'select=review_id,ngay&review_id=in.(' + rv.slice(j, j + 150).map(x => x.id).join(',') + ')&order=review_id'))
            .forEach(k => { const cv = cuaRv[k.review_id]; if (cv && (!dauTien[cv] || k.ngay < dauTien[cv])) dauTien[cv] = k.ngay; });
        (await tai('pancake_gan_the_qc', `select=conversation_id,gan_lai_luc,the_sau&conversation_id=in.(${g})&order=conversation_id`))
          .forEach(x => { daCo.add(x.conversation_id); if (x.gan_lai_luc || /TIỀM NĂNG/i.test(x.the_sau || '')) daGanLai.add(x.conversation_id); });   // daGanLai = job đã từng gắn thẻ TIỀM NĂNG
      }
    }
    const dem = { tong: tn.length, co_app: tn.length - thieuConv.length, theo_doi: 0, cho: 0, tu_sua: 0 }, ds = [];
    for (const q of thieuConv) {
      const c = q.pancake_conversation_id, dong = { ten: q.ten_khach || '(không tên)', kenh: q.kenh || '', ngay: q.ngay, sale: q.sale || '', conv: c };
      if (q.nen_tang !== 'facebook') { dem.theo_doi++; continue; }
      const don = (dhc[c] || [])[0];
      if (!don) {
        const d0 = dauTien[c] || q.ngay;
        if (now - new Date(d0 + 'T00:00:00+07:00').getTime() < 2 * 864e5) { dem.cho++; continue; }   // chấm hôm qua / hôm nay -> gan-the-qc đang làm
        ds.push({ ...dong, ly_do: 'chưa có đơn Pancake (QC chấm từ ' + d0 + ')', xu_ly: 'báo' }); continue;
      }
      if (String(don.phone || '').replace(/\D/g, '').length >= 9) { ds.push({ ...dong, ly_do: 'đơn có SĐT mà không lên app (đơn huỷ / đã gỡ khỏi báo cáo?) · trạng thái ' + don.order_status, xu_ly: 'báo' }); continue; }
      const jj = await lay(pos(`shops/${don.shop_id}/orders/${don.order_id}`));
      const d = jj && (jj.data || jj), cid = d && d.customer && d.customer.id, cu = d && d.customer && d.customer.shop_customer && d.customer.shop_customer.tags;
      if (!cid || !Array.isArray(cu)) { ds.push({ ...dong, ly_do: 'không đọc được khách POS của đơn ' + don.order_id, xu_ly: 'lỗi' }); continue; }
      const tt = coTrangThai(cu);
      const dongBo = async (the) => XEM ? null : fetch(`${SB}/rest/v1/datahub_orders?shop_id=eq.${don.shop_id}&order_id=eq.${don.order_id}`, { method: 'PATCH',
        headers: { ...HSB, Prefer: 'return=minimal' }, body: JSON.stringify({ customer_tags: the.join(', ') }) }).catch(() => null);
      if (tt && /TIỀM NĂNG/.test(tt)) { dem.tu_sua++; await dongBo(cu); console.log('  đồng bộ thẻ', dong.ten, cu.join(', ')); continue; }
      if (tt) { ds.push({ ...dong, ly_do: 'Sale đã đặt thẻ "' + tt + '" trên Pancake (QC vẫn xếp tiềm năng) — giữ theo Sale', xu_ly: 'sale' }); continue; }
      // job đã từng gắn mà giờ mất thẻ = người trên Pancake gỡ tay (Hoan Thu, Việt Quang page Thời Đại gỡ 18/12 14:57 VN, lúc đó không job nào chạy)
      // -> THÔI từ lần gỡ ĐẦU (anh Hải 21/12/2026: "gỡ tay r thì thôi nhé, gỡ lần 1 r thì thôi luôn"): ghi lại như ca Sale đặt thẻ khác, KHÔNG nút đỏ
      if (daGanLai.has(c)) { ds.push({ ...dong, ly_do: 'thẻ LEAD TIỀM NĂNG job gắn đã bị gỡ tay trên Pancake — thôi, không gắn lại', xu_ly: 'sale' }); continue; }
      const moi = [...cu, THE];
      console.log(`  ${XEM ? 'SẼ gắn lại' : 'gắn lại'} ${THE}`, dong.ten, '·', dong.kenh, '· thẻ cũ:', cu.join(', ') || '(trống)');
      if (XEM) { dem.tu_sua++; continue; }
      const r = await fetch(pos(`shops/${don.shop_id}/customers/${cid}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: { tags: moi } }) });
      if (!r.ok) { ds.push({ ...dong, ly_do: 'gắn lại thẻ lỗi ' + r.status + ': ' + an((await r.text()).slice(0, 80)), xu_ly: 'lỗi' }); continue; }
      dem.tu_sua++; await dongBo(moi);
      // nhật ký: hội thoại đã có dòng -> chỉ đánh dấu gan_lai_luc + thẻ sau (không đổi ket); chưa có -> thêm dòng ket 'gan_lai'
      const gc = 'so khớp cuối ngày ' + homVN + ': khách tiềm năng QC không lên app vì thiếu thẻ -> gắn lại ' + THE;
      const rr = daCo.has(c)
        ? await fetch(`${SB}/rest/v1/pancake_gan_the_qc?conversation_id=eq.${encodeURIComponent(c)}`, { method: 'PATCH', headers: { ...HSB, Prefer: 'return=minimal' },
            body: JSON.stringify({ gan_lai_luc: new Date().toISOString(), the_sau: moi.join(', '), ghi_chu: gc }) })
        : await fetch(`${SB}/rest/v1/pancake_gan_the_qc`, { method: 'POST', headers: { ...HSB, Prefer: 'return=minimal' }, body: JSON.stringify({ conversation_id: c,
            page_id: q.page_id, nhom: 'tiem_nang', ly_do_nhom: q.ly_do_nhom, shop_id: don.shop_id, order_id: String(don.order_id), the_truoc: cu.join(', ') || null,
            the_sau: moi.join(', '), tag_ten: THE + ' (khách POS ' + don.shop_id + '/' + cid + ')', ket: 'gan_lai', ghi_chu: gc, luc: new Date().toISOString(), gan_lai_luc: new Date().toISOString() }) });
      if (!rr.ok) console.log('  ghi nhật ký gắn lại lỗi', rr.status, (await rr.text()).slice(0, 160));
      await sleep(300);
    }
    // CHỈ BÁO (nút đỏ) khi thiếu data mà job KHÔNG tự đưa vào được (anh Hải 11/12/2026: "t chỉ quan tâm ảnh hưởng tới dữ liệu kiểu không thể xử lý
    // được lỗi dẫn tới thiếu data vs hỏng token, ngoài ra t k quan tâm"). Ca Sale tự đổi thẻ (xu_ly 'sale') chỉ ghi lại, không tính.
    const bao = ds.filter(x => x.xu_ly !== 'sale'), coLoi = bao.some(x => x.xu_ly === 'lỗi');
    const row = { trang_thai: coLoi ? 'loi' : bao.length ? 'thieu' : 'ok', ...dem, con_thieu: bao.length, ds,
      ghi_chu: `QC tiềm năng ${dem.tong} · có trên app ${dem.co_app} · TikTok/Zalo ${dem.theo_doi} · đang chờ ${dem.cho} · tự đưa vào ${dem.tu_sua} · Sale tự đổi thẻ ${ds.length - bao.length} · còn thiếu ${bao.length}` };
    console.log('So khớp QC' + (XEM ? ' (KHO=1, không ghi)' : '') + ': ' + row.ghi_chu);
    ds.forEach(x => console.log(x.xu_ly === 'sale' ? '  (Sale)' : '  THIẾU', x.ten, '·', x.kenh, '·', x.sale, '·', x.ly_do));
    const r = await ghiKq(row);
    if (r && !r.ok) throw new Error('ghi so_qc_tiem_nang lỗi ' + r.status + ' ' + (await r.text()).slice(0, 160));
    await ghiMoc(row.trang_thai);
  } catch (e) {
    console.error('So khớp QC lỗi:', an(e && e.message || e));
    await ghiKq({ trang_thai: 'loi', ghi_chu: an(String(e && e.message || e)).slice(0, 300) });
    await ghiMoc('loi');
    process.exitCode = 1;
  }
})();
