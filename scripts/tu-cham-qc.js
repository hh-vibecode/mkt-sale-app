// LƯỢT CHĂM SÓC ĐẦU TIÊN = TÓM TẮT HỘI THOẠI CỦA QC (anh Hải 07/12/2026):
//   "xử lý lại phần tin nhắn của các kh tiềm năng, t muốn nhờ qc tổng hợp luôn nội dung trao đổi với các khách hàng tiềm năng và gắn luôn
//    vào lượt chăm sóc đầu tiên của khách đấy khi push lên app, thay vì để tin nhắn dài dòng như này" (ảnh ô "Nhắn Pancake — Khách: … Sale: …"
//    ở Báo cáo công việc).
// Đối tượng: khách app (Lẻ + Sỉ, trừ vãng lai) TẠO TỪ 1/11/2026, có hội thoại Pancake QC đã đánh giá (qc_khach_tiem_nang), CHƯA có lượt chăm
//   sóc nào (mọi Lead ID / Mã KH / SĐT của khách -- rptSlCsRows của app).
// Sale đã nhắn hay chưa: ĐÚNG luật Báo cáo công việc (bcnPcKq của app, 25/11/2026): verdict dung / sai / loi_nen_tang (hoặc khong_lien_quan có
//   câu Sale đáp) = đã chăm; nhắn sót / chỉ bot / nhắn chưa hết = CHƯA chăm -> KHÔNG ghi (chờ Sale nhắn đủ, lượt sau xét lại).
// Ghi: 1 dòng salesi_crm: trang_thai 'Chăm sóc định kỳ', hinh_thuc 'Nhắn Pancake', noi_dung = tóm tắt QC (qc_khach_tiem_nang.tom_tat của lần
//   đánh giá mới nhất; QC chưa có cột / chưa viết thì tạm ly_do), ngày chăm = ngày Sale nhắn (lùi về ngày khách lên app nếu nhắn trước đó),
//   sales = Sale phụ trách, created_by 'Monsieur Claude (tóm tắt QC)'. 1 hội thoại xử lý 1 lần (bảng cham_tom_tat_qc).
// Sau này QC có tom_tat cho dòng đang dùng ly_do -> tự thay nội dung, CHỈ KHI Sale chưa sửa dòng đó.
// Dòng job ghi KHÔNG tính là "Sale đã cập nhật khách" ở gan-the-qc.js / tu-khong-tiem-nang.js, không tính lượt chăm của Sale ở Báo cáo cuối ngày.
// Lịch: bước trong sync-datahub.yml; bước rẻ (đọc vài bảng nhỏ) mỗi lượt, chỉ khi có hội thoại mới cần xét mới nạp app -- tối đa 1 lần / 60 phút,
//   7h–22h VN. KHO=1 chạy thử (in từng ca, không ghi). CHAY_NGAY=1 bỏ lịch.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { sbAll } = require('./lib/sb');
const KEYS = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'supabase-keys.local.txt'), 'utf8'); } catch (e) { return ''; } })();
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || (KEYS.match(/SERVICE_ROLE_KEY:\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
const SB = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const XEM = process.env.KHO === '1';
const AI = 'Monsieur Claude (tóm tắt QC)', TU_NGAY = '2026-11-01', HT = 'Nhắn Pancake', TT = 'Chăm sóc định kỳ';
const HSB = { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sach = s => String(s || '').trim();

(async () => {
  if (!KHOA) { console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
  // ── bước rẻ: đánh giá QC, hội thoại đã xử lý, hội thoại có đơn Pancake có SĐT (= khách đã lên app) ──
  const [tn, rv, daXuLy, donSo] = await Promise.all([
    sbAll(SB, KHOA, 'qc_khach_tiem_nang', `select=*&ngay=gte.${TU_NGAY}&order=review_id`),
    sbAll(SB, KHOA, 'sale_response_review', `select=id,conv_id,reviewed_at&conv_date=gte.${TU_NGAY}&order=id`),
    sbAll(SB, KHOA, 'cham_tom_tat_qc', 'select=*&order=conversation_id'),
    sbAll(SB, KHOA, 'datahub_orders', 'select=conversation_id,updated_at&conversation_id=not.is.null&order=id'),
  ]);
  const convCuaRv = {}, moiNhat = {};   // moiNhat: hội thoại -> lúc dữ liệu QC / đơn Pancake đổi gần nhất
  const moi = (c, t) => { if (c && t && String(t) > String(moiNhat[c] || '')) moiNhat[c] = t; };
  rv.forEach(x => { convCuaRv[x.id] = x.conv_id; moi(x.conv_id, x.reviewed_at); });
  donSo.forEach(x => moi(x.conversation_id, x.updated_at));
  const tnTheoConv = {};   // hội thoại -> các lần đánh giá QC, mới nhất trước
  tn.forEach(t => { const c = convCuaRv[t.review_id]; if (c) { (tnTheoConv[c] = tnTheoConv[c] || []).push(t); moi(c, t.danh_gia_luc); } });
  Object.values(tnTheoConv).forEach(a => a.sort((p, q) => String(q.danh_gia_luc || '').localeCompare(String(p.danh_gia_luc || '')) || q.review_id - p.review_id));
  // tóm tắt của 1 hội thoại: lần đánh giá mới nhất; tom_tat (QC thêm 07/12) > ly_do
  const tomTat = c => { const t = (tnTheoConv[c] || [])[0]; if (!t) return null;
    return sach(t.tom_tat) ? { nd: sach(t.tom_tat), nguon: 'tom_tat', review_id: t.review_id } : sach(t.ly_do) ? { nd: sach(t.ly_do), nguon: 'ly_do', review_id: t.review_id } : null; };
  // 'cho' (chưa đủ điều kiện: Sale chưa nhắn đủ / chưa có tóm tắt / chưa thấy khách trên app) -> chỉ xét lại khi dữ liệu QC / đơn đổi sau lần xét,
  // hoặc đã quá 24 giờ -- khỏi lượt nào cũng nạp cả app
  const daSet = new Set(daXuLy.filter(x => x.ket !== 'cho' || (Date.parse(moiNhat[x.conversation_id] || 0) <= Date.parse(x.luc) && Date.now() - Date.parse(x.luc) < 864e5)).map(x => x.conversation_id));
  const coDon = new Set(donSo.map(x => x.conversation_id));
  const can = Object.keys(tnTheoConv).filter(c => coDon.has(c) && !daSet.has(c));

  // ── THAY ly_do BẰNG tom_tat khi QC đã viết, nếu Sale chưa sửa dòng ──
  let thay = 0;
  const choThay = daXuLy.filter(x => x.ket === 'ghi' && x.nguon === 'ly_do' && x.crm_id).map(x => {
    const cung = (tnTheoConv[x.conversation_id] || []).find(t => t.review_id === x.review_id && sach(t.tom_tat));
    const moi = cung ? { nd: sach(cung.tom_tat), review_id: cung.review_id } : (() => { const m = tomTat(x.conversation_id); return m && m.nguon === 'tom_tat' ? m : null; })();
    return moi ? Object.assign({}, x, { moi }) : null; }).filter(Boolean);
  if (choThay.length) {
    const crm = {};
    for (let i = 0; i < choThay.length; i += 80)
      (await sbAll(SB, KHOA, 'salesi_crm', 'select=id,noi_dung,created_by&id=in.(' + choThay.slice(i, i + 80).map(x => Number(x.crm_id)).join(',') + ')&order=id')).forEach(r => { crm[r.id] = r; });
    for (const x of choThay) {
      const r = crm[x.crm_id];
      if (!r || sach(r.created_by) !== AI || sach(r.noi_dung) !== sach(x.noi_dung)) continue;   // Sale đã sửa / xoá -> không đụng
      thay++;
      if (XEM) { console.log(`  THAY #${x.crm_id} ${x.ten}: ${x.moi.nd}`); continue; }
      const p = await fetch(`${SB}/rest/v1/salesi_crm?id=eq.${Number(x.crm_id)}`, { method: 'PATCH', headers: { ...HSB, Prefer: 'return=minimal' },
        body: JSON.stringify({ noi_dung: x.moi.nd, updated_at: new Date().toISOString() }) });
      if (!p.ok) { console.log('  thay lỗi #' + x.crm_id, p.status); continue; }
      await fetch(`${SB}/rest/v1/cham_tom_tat_qc?conversation_id=eq.${encodeURIComponent(x.conversation_id)}`, { method: 'PATCH', headers: { ...HSB, Prefer: 'return=minimal' },
        body: JSON.stringify({ nguon: 'tom_tat', review_id: x.moi.review_id, noi_dung: x.moi.nd, cap_nhat_luc: new Date().toISOString() }) });
    }
  }
  console.log(`Tóm tắt QC -> lượt chăm đầu: hội thoại QC đánh giá ${Object.keys(tnTheoConv).length} · đã xử lý ${daXuLy.filter(x => x.ket !== 'cho').length} · cần xét ${can.length} · thay ly_do -> tom_tat ${thay}${XEM ? ' (KHO=1: chạy thử)' : ''}`);
  if (!can.length) return;

  if (process.env.CHAY_NGAY !== '1') {
    const gio = new Date(Date.now() + 7 * 3600e3).getUTCHours();
    if (gio < 7 || gio > 22) { console.log('Ngoài 7h–22h VN — chưa nạp app'); return; }
    const { gianhMoc } = require('./lib/gianh-moc');
    if (!XEM && !(await gianhMoc(SB, KHOA, 'tu-cham-qc', 60))) { console.log('Chưa đủ 60 phút từ lượt nạp app trước — bỏ qua'); return; }
  }

  // ── nạp app, tìm khách của các hội thoại cần xét ──
  const { napApp, masterCua } = require('./lib/nap-app');
  const ctx = await napApp();
  ctx.__can = new Set(can);
  const kh = [];
  for (const L of ['Lẻ', 'Sỉ']) {
    masterCua(ctx, L);
    ctx.__L = L;
    vm.runInContext(`(()=>{window._rptSlType=__L;window._kiotOrdByCode=null;rptSlXoaCache();
      window.__ds=rptSlBuildMaster().filter(r=>!r.vangLai).map(r=>{const convs=bcnPcConvs(r);if(!convs.some(c=>__can.has(c)))return null;
        return {key:r.key,lead:r.leadId,ten:r.name,kh:r.kh||null,so:((r.phones||[])[0]||{}).so||r.phone||null,nguon:r.nguon||null,kenh:r.kenh||null,
          staff:r.staff||null,d:cvNgayTao(r),convs,nCs:rptSlCsRows(r).length};}).filter(Boolean);})()`, ctx);
    vm.runInContext('window.__ds', ctx).forEach(x => kh.push(Object.assign(x, { loai: L })));
  }
  // nạp kết luận QC từng ngày của MỌI hội thoại của các khách này (bcnPcKq cần đủ, thiếu 1 hội thoại là trả null)
  const tatConv = [...new Set(kh.flatMap(x => x.convs))], bcn = {};
  tatConv.forEach(c => { bcn[c] = []; });
  for (let i = 0; i < tatConv.length; i += 40) {
    const g = tatConv.slice(i, i + 40);
    (await sbAll(SB, KHOA, 'sale_response_review', 'select=id,conv_id,conv_date,verdict,customer_ask,sale_reply,issue,noi_bo&conv_id=in.('
      + g.map(c => '"' + encodeURIComponent(c) + '"').join(',') + `)&conv_date=gte.${TU_NGAY}&order=id.desc`)).forEach(x => { (bcn[x.conv_id] = bcn[x.conv_id] || []).push(x); });
  }
  Object.values(bcn).forEach(a => a.sort((p, q) => q.id - p.id));
  ctx.__bcn = bcn;
  vm.runInContext('window._bcnPc=__bcn;window._bcnPcCan=new Set();', ctx);
  // kết luận "Sale đã nhắn" từng khách -- dựng Master 1 lần / loại
  // Sale nhắn trước ngày khách lên app > 3 ngày -> bcnPcKq(d) không thấy -> xét lại từ ngày QC chấm đầu tiên
  const pc = {};
  for (const L of ['Lẻ', 'Sỉ']) {
    const ds = kh.filter(x => x.loai === L && x.nCs === 0 && x.d >= TU_NGAY);
    if (!ds.length) continue;
    masterCua(ctx, L);
    ctx.__L = L; ctx.__ks = ds.map(x => [x.key, x.d]);
    Object.assign(pc, vm.runInContext(`(()=>{window._rptSlType=__L;const M={},out={};rptSlBuildMaster().forEach(r=>{M[r.key]=r;});
      __ks.forEach(([k,d])=>{const r=M[k];if(!r)return;let p=bcnPcKq(r,d);
        if(!p){const ns=bcnPcConvs(r).flatMap(c=>(window._bcnPc[c]||[]).map(v=>String(v.conv_date||'').slice(0,10))).filter(Boolean).sort();
          if(ns.length)p=bcnPcKq(r,bcnCong(ns[0],3));}
        out[__L+'|'+k]=p?JSON.parse(JSON.stringify(p)):null;});return out;})()`, ctx));
  }

  const dem = { ghi: 0, co_cs: 0, truoc: 0, chua_nhan: 0, chua_tt: 0, loi: 0 }, xong = new Set(), ghiNhat = [];
  const danhDau = (c, x, ket, ly, them) => ghiNhat.push(Object.assign({ conversation_id: c, lead_id: x.lead, ten: x.ten, loai: x.loai, ket, ly_do: ly || null,
    crm_id: null, review_id: null, nguon: null, noi_dung: null, ngay_cham: null, luc: new Date().toISOString(), cap_nhat_luc: null }, them || {}));
  for (const x of kh) {
    const cs = x.convs.filter(c => ctx.__can.has(c) && !xong.has(c));
    if (!cs.length) continue;
    cs.forEach(c => xong.add(c));
    if (x.nCs > 0) { dem.co_cs++; cs.forEach(c => danhDau(c, x, 'bo_qua', 'khách đã có lượt chăm sóc')); continue; }
    if (!x.d || x.d < TU_NGAY) { dem.truoc++; cs.forEach(c => danhDau(c, x, 'bo_qua', 'khách lên app trước 1/11/2026')); continue; }
    const p = pc[x.loai + '|' + x.key];
    if (!p || !p.ok) { dem.chua_nhan++; const ly = p ? (p.l === 'thieu' ? 'Sale nhắn chưa hết' : 'Sale nhắn sót') : 'QC chưa có kết luận ngày';
      if (XEM) console.log(`  CHỜ ${x.loai} ${x.lead} ${x.ten} · ${ly}`); cs.forEach(c => danhDau(c, x, 'cho', ly)); continue; }
    const cTt = [p.conv].concat(cs).find(c => tomTat(c)), t = cTt && tomTat(cTt);
    if (!t) { dem.chua_tt++; cs.forEach(c => danhDau(c, x, 'cho', 'QC chưa có tóm tắt')); continue; }
    const ngay = p.ngay > x.d ? p.ngay : x.d;
    const row = { lead_id: x.lead, kiot_code: x.kh, customer_name: x.ten, phone: x.so, ngay_cham: ngay, nguon: x.nguon, kenh: x.kenh, sales: x.staff,
      hinh_thuc: HT, noi_dung: t.nd, trang_thai: TT, loai: x.loai, created_by: AI };
    dem.ghi++;
    if (XEM) { console.log(`  GHI ${x.loai} ${x.lead} ${x.ten} · ${ngay} · ${x.staff || '(chưa Sale)'} · [${t.nguon}] ${t.nd}`); continue; }
    try {
      const r = await fetch(`${SB}/rest/v1/salesi_crm`, { method: 'POST', headers: { ...HSB, Prefer: 'return=representation' }, body: JSON.stringify([row]) });
      if (!r.ok) throw new Error('ghi salesi_crm ' + r.status + ' ' + (await r.text()).slice(0, 150));
      const id = ((await r.json()) || [])[0]?.id || null;   // CSDL chặn trùng (chan_trung) -> không có dòng
      cs.forEach(c => danhDau(c, x, id ? 'ghi' : 'bo_qua', id ? (c === cTt ? null : 'ghi chung qua hội thoại ' + cTt) : 'CSDL chặn trùng',
        id ? { crm_id: id, review_id: t.review_id, nguon: t.nguon, noi_dung: t.nd, ngay_cham: ngay } : null));
    } catch (e) { dem.loi++; dem.ghi--; console.log('  lỗi', x.lead, e.message); }
    await sleep(100);
  }
  // hội thoại chưa thấy khách trên app -> chờ (xét lại khi đơn / QC đổi)
  can.filter(c => !xong.has(c)).forEach(c => danhDau(c, { lead: null, ten: null, loai: null }, 'cho', 'chưa thấy khách trên app'));
  if (!XEM && ghiNhat.length) {
    for (let i = 0; i < ghiNhat.length; i += 200) {
      const r = await fetch(`${SB}/rest/v1/cham_tom_tat_qc?on_conflict=conversation_id`, { method: 'POST', headers: { ...HSB, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(ghiNhat.slice(i, i + 200)) });
      if (!r.ok) { dem.loi++; console.log('  ghi cham_tom_tat_qc lỗi', r.status, (await r.text()).slice(0, 150)); }
    }
  }
  console.log(`Tóm tắt QC xong: ${XEM ? 'SẼ ' : ''}ghi ${dem.ghi} lượt chăm · bỏ qua: đã có lượt chăm ${dem.co_cs}, lên app trước 1/11 ${dem.truoc}`
    + ` · chờ: Sale chưa nhắn đủ / QC chưa chấm ngày ${dem.chua_nhan}, chưa có tóm tắt ${dem.chua_tt} · không thấy khách trên app ${can.length - xong.size} hội thoại · lỗi ${dem.loi}`);
  if (dem.loi) process.exitCode = 1;
})().catch(e => { console.error(e && e.message || e); process.exit(1); });
