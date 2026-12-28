// ════════ TỰ TẠO DATA NHẬP TAY TỪ ĐƠN KIOT ════════
// Chạy sau mỗi lượt kéo đơn Kiot. Bộ lọc do anh Hải chốt 23/9/2026:
//   khách LẺ: MỌI kênh (từ 2/10/2026, trước chỉ online) -- online thì nguồn "Online", mua ở cửa hàng thì "Offline"
//   khách SỈ : MỌI kênh -- online thì nguồn "Online", "Bán trực tiếp" thì nguồn "Offline"
//   (chung: chưa có mặt trong app · có dấu vết tiền thật -- dấu vết tiền chỉ đòi với đơn từ 1/6/2026)
//   LẺ: chỉ đơn từ 1/6/2026. SỈ: FULL LỊCH SỬ (anh Hải 29/9/2026, luật "Sỉ lấy full lịch sử") -- trước đây Sỉ cũng cắt
//   1/6 nên 41 khách chỉ mua trước mốc (NPP, khách buôn, đại lý…) không có hồ sơ, rơi ~2 tỷ khỏi báo cáo Sale Sỉ.
// Sỉ Offline vẫn vào BÁO CÁO SALE SỈ nhưng KHÔNG vào báo cáo MKT -- app tự lọc theo cột nguồn.
// -> mỗi khách 1 dòng datahub_manual, để doanh thu về đúng báo cáo Sale/MKT mà Sale không phải gõ tay.
//
// KHÔNG lấy: đơn huỷ · phiếu tạm không có dấu vết tiền (chưa trả đồng nào và khách cũng không cọc)
//            · khách đã có dòng nhập tay hoặc đã có Mã KH trong ghi chú Pancake.
// 23/9/2026 mở rộng: trước chỉ lấy khách LẺ, giờ lấy CẢ KHÁCH SỈ nguồn online (gồm kênh Facebook Shidai)
// -- vì bóc lệch tháng 9 thấy khách sỉ online như ANH DŨNG-HY (39,2tr, có hoá đơn) bị rơi khỏi báo cáo.
// Chạy tay: node scripts/tu-tao-nhap-tay.js        (KHO=1 để chỉ xem trước, không ghi)
// Đọc dữ liệu (GET) tự THỬ LẠI khi mạng chập / Supabase 5xx (28/9/2026: 'Gateway Timeout' làm đỏ cả lượt Kiot).
// Ghi (POST/PATCH) KHÔNG thử lại: máy chủ có thể đã ghi rồi mới báo lỗi, thử lại dễ sinh dòng trùng.
const { fetchLai } = require('./lib/fetch-lai.js');
const fetch = (u, o) => (!o || !o.method || o.method === 'GET') ? fetchLai(u, o, { ten: 'tu-tao-nhap-tay' }) : globalThis.fetch(u, o);
const SUPABASE_URL = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MOC = '2026-06-01';      // dấu vết tiền chỉ đòi từ mốc này
const MOC_LE = '2026-01-01';   // khách Lẻ lấy từ 1/1/2026 (anh Hải 02/10/2026, app xem "Tất cả 2026"); Sỉ vẫn full lịch sử
const CHI_XEM = process.env.KHO === '1';

const H = { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
const ONLINE = /facebook|tiktok|website|instagram|shopee|google|haravan/i;
const CN_SI = /tổng kho|tong kho|shidai|sỉ/i;
const NHOM_SI = /buôn|buon|npp|ctv|phân phối|thị trường|đại lý|đại lí/i;
const NHOM_LE = /khách lẻ|khach le/i;
const vn = n => Math.round(n || 0).toLocaleString('vi');
const maKH = s => { const m = /KH\s*0*(\d{3,7})/i.exec(s || ''); return m ? 'KH' + m[1].padStart(6, '0') : ''; };
const brand = k => /ming\s*y[io]ng|hoàng dương|hoang duong/i.test(k) ? 'HD'   // thương hiệu riêng từ 28/12/2026
  : /chánh tâm|chanh tam/i.test(k) ? 'CT'
  : /hiền th[uủ]|hien thu/i.test(k) ? 'HT'   // chi nhánh Kiot viết "Hiền Thủy", kênh viết "Hiền Thuỷ"
  : /nến bơ|nen bo|tự tại|tu tai/i.test(k) ? 'TTV'   // 13/10/2026: trước nằm SAU dấu // ở dòng trên nên không chạy (VIEC #29)
  : /shidai|thời đại|thoi dai/i.test(k) ? 'Shidai' : null;   // cùng luật dhManualBrand trong app

async function doc(bang, cot) {
  let ra = [], tu = 0;
  for (;;) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${bang}?select=${cot}&limit=1000&offset=${tu}`, { headers: H });
    const j = await r.json();
    if (!Array.isArray(j)) throw new Error(bang + ': ' + JSON.stringify(j).slice(0, 150));
    ra = ra.concat(j);
    if (j.length < 1000) return ra;
    tu += 1000;
  }
}

async function ghiLog(body, id) {
  const url = id ? `${SUPABASE_URL}/rest/v1/sync_log?id=eq.${id}` : `${SUPABASE_URL}/rest/v1/sync_log`;
  const r = await fetch(url, { method: id ? 'PATCH' : 'POST', headers: { ...H, Prefer: 'return=representation' },
    body: JSON.stringify(id ? body : { source: 'Tự tạo data nhập tay', started_at: new Date().toISOString(), ...body }) });
  const j = await r.json().catch(() => null);
  return Array.isArray(j) && j[0] ? j[0].id : null;
}

(async () => {
  // CHỈ CHẠY KHI DỮ LIỆU ĐỔI (29/9/2026): hỏi "dấu vân tay" các cột script sẽ đọc (1 chuỗi 32 ký tự) -- trùng lần trước
  // thì thoát, khỏi đọc 3–4 MB mỗi 15 phút (vượt quota tải ra Supabase). Vẫn chạy chắc 6 giờ/lần. CHAY_NGAY=1 để chạy tay.
  if (!SERVICE_ROLE_KEY) { console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
  const luot = CHI_XEM ? { chay: true, xong: async () => {}, loi: async () => {} }   // xem trước: không giành lượt
    : await require('./lib/gianh-moc').gianhKhiDoi(SUPABASE_URL, SERVICE_ROLE_KEY, 'tu-tao-nhap-tay');
  if (!luot.chay) { console.log('Dữ liệu không đổi từ lần chạy trước — bỏ qua lượt này.'); return; }
  const logId = CHI_XEM ? null : await ghiLog({ status: 'running' }).catch(() => null);
  try {
    const [don, kh, hd, dm, dh] = await Promise.all([
      doc('kiot_orders', 'code,customer_code,customer_name,purchase_date,total,total_payment,status,branch_name,sale_channel,sold_by_name&kiot_da_xoa=is.null'),
      doc('kiot_customers', 'code,name,phone,debt,customer_group'),
      doc('kiot_invoices', 'code,customer_code,customer_name,purchase_date,total,total_payment,status,branch_name,sale_channel,sold_by_name,order_code'),
      doc('datahub_manual', 'id,kiot_code,sale_type,note,customer_name'),
      doc('datahub_orders', 'internal_note'),
    ]);
    const byCode = {}; kh.forEach(c => { byCode[c.code] = c; });
    // Sỉ hay Lẻ: nhóm khách nếu ghi rõ, không thì theo CHI NHÁNH của các đơn (Tổng kho sỉ = Sỉ).
    const cn = {};
    don.forEach(o => { if (!o.customer_code) return;
      const b = cn[o.customer_code] = cn[o.customer_code] || { si: 0, le: 0 };
      if (CN_SI.test(o.branch_name || '')) b.si++; else b.le++; });
    // KHÁCH GOM ĐƠN SHOPEE (anh Hải 02/10/2026): cửa hàng ghi đơn Shopee dưới 1 khách chung tên có chữ "shopee"
    // (KH005025 "KL Đơn Shopee (HT)", KH007202 "KL Shopee CT"), kênh hay để "Bán trực tiếp" -> luôn là Lẻ · Online · Shopee.
    const laShopee = c => /shopee/i.test((c && c.name) || '');
    const loai = c => { if (!c) return 'Lẻ';
      if (laShopee(c)) return 'Lẻ';
      const g = c.customer_group || '';
      if (NHOM_SI.test(g)) return 'Sỉ';
      if (NHOM_LE.test(g)) return 'Lẻ';
      const b = cn[c.code];
      return b && (b.si || b.le) ? (b.si > b.le ? 'Sỉ' : 'Lẻ') : 'Lẻ'; };
    const coCoc = c => { const x = byCode[c]; return !!(x && Number(x.debt || 0) < 0); };
    // NGOẠI LỆ NẾN BƠ / TỰ TẠI VIÊN (anh Hải 13/10/2026): đơn nến giá trị nhỏ, thường không bắt cọc -> có đơn (khớp được khách) là TÍNH, kể cả phiếu tạm chưa tiền.
    // Tự Tại Viên: phiếu tạm tính trong 14 ngày đầu, quá 14 ngày chưa ra hoá đơn thì thôi (13/10/2026)
    const laNenTTV = o => /nến bơ|nen bo|tự tại viên|tu tai vien|\bttv\b/i.test(o.sale_channel || '') && (o.status !== 1 || (Date.now() + 7 * 3600e3 - new Date(String(o.purchase_date).slice(0, 10)).getTime()) / 86400000 <= 14);
    const phieuBaoGia = o => o.status === 1 && Number(o.total_payment || 0) <= 0 && !coCoc(o.customer_code) && !laNenTTV(o);
    const daCo = new Set([...dm.map(r => r.kiot_code), ...dh.map(o => maKH(o.internal_note))].filter(Boolean));

    // HOÁ ĐƠN BÁN THẲNG (anh Hải 2/10/2026): khách đến cửa hàng thường được xuất HOÁ ĐƠN luôn, không qua phiếu tạm /
    // đơn đặt hàng như khách online (vd KH007691 KL Chị Duyên, Facebook Hiền Thuỷ, 20,6tr). Luật: khách có đơn đặt hàng
    // thì theo đơn đặt hàng; hoá đơn KHÔNG gắn đơn đặt hàng (order_code trống) mà đã hoàn thành thì tính thẳng hoá đơn.
    // Hoá đơn có order_code là hoá đơn của 1 đơn đặt hàng -> bỏ, tránh tính 2 lần.
    const banThang = hd.filter(i => i.status === 1 && !i.order_code && i.customer_code)
      .map(i => ({ ...i, status: 3, hoaDon: true }));   // status 3 = đã hoàn thành (không phải phiếu tạm 1, không phải huỷ 4)
    const gom = {};
    don.concat(banThang).forEach(o => {
      const ngay = String(o.purchase_date || '').slice(0, 10);
      if (o.status === 4 || phieuBaoGia(o)) return;
      if (!o.customer_code || daCo.has(o.customer_code)) return;
      const c = byCode[o.customer_code];
      if (/^\s*khách lẻ\s*$/i.test((c && c.name) || o.customer_name || '')) return;   // mã khách chung "khách lẻ" -- không phải 1 người
      if (ngay < MOC_LE && loai(c) !== 'Sỉ') return;       // Lẻ: từ 1/1/2026; Sỉ: full lịch sử
      if (laShopee(c) && !/shopee/i.test(o.sale_channel || ''))
        o = { ...o, sale_channel: /hiền th|hien th/i.test(o.branch_name || '') ? 'Shopee Hiền Thuỷ' : /chánh tâm|chanh tam/i.test(o.branch_name || '') ? 'Shopee Chánh Tâm' : 'Shopee' };
      const online = ONLINE.test(o.sale_channel || '') || /shidai/i.test(o.sale_channel || '');
      // Lẻ: từ 2/10/2026 nhận CẢ khách mua trực tiếp ở cửa hàng (= nguồn Offline) -- anh Hải: "báo cáo lẻ add thêm nguồn off
      // bên cửa hàng"; khách đến cửa hàng đã có trên Kiot thì Sale không phải tạo tay. Sỉ vẫn như cũ (cả 2 nguồn).
      const g = gom[o.customer_code] = gom[o.customer_code] || { ma: o.customer_code,
        ten: (c && c.name) || o.customer_name || '', sdt: (c && c.phone) || null, loai: loai(c), nguon: online ? 'Online' : 'Offline',
        ngay, kenh: o.sale_channel, cn: o.branch_name, sale: o.sold_by_name || null, don: 0, tien: 0 };
      if (ngay < g.ngay) { g.ngay = ngay; g.kenh = o.sale_channel; g.cn = o.branch_name; g.sale = o.sold_by_name || null; g.nguon = online ? 'Online' : 'Offline'; }
      g.don++; g.tien += Number(o.total || 0);
      if (ngay < MOC) g.truocMoc = true;
    });
    // ── CHỐT CHẶN CUỐI: KHÁCH PHẢI CÓ DẤU VẾT TIỀN THẬT ───────────────────────────────────────
    // Đơn "Hoàn thành" hay "Phiếu tạm" chỉ là trạng thái Sale đặt tay, chưa chắc là mua thật.
    // Chỉ nhận khách có ÍT NHẤT MỘT trong ba: đã trả tiền trên đơn · có hoá đơn hoàn thành ·
    // có nợ cần thu âm (đã đặt cọc). Không có gì cả thì để ngoài, chờ có tiền mới đưa vào báo cáo.
    const traTheoKhach = {}, hdTheoKhach = {};
    don.forEach(o => { if (o.customer_code && o.status !== 4)
      traTheoKhach[o.customer_code] = (traTheoKhach[o.customer_code] || 0) + Number(o.total_payment || 0); });
    hd.forEach(i => { if (i.customer_code && i.status === 1)
      hdTheoKhach[i.customer_code] = (hdTheoKhach[i.customer_code] || 0) + 1; });
    const bangChung = m => {
      const t = traTheoKhach[m] || 0, n = hdTheoKhach[m] || 0, c = Number((byCode[m] || {}).debt || 0);
      const l = [];
      if (t > 0) l.push('đã trả ' + vn(t));
      if (n > 0) l.push(n + ' hoá đơn');
      if (c < 0) l.push('cọc ' + vn(-c));
      return l.join(' · ');
    };
    const loaiRa = [];
    // dấu vết tiền chỉ áp từ 1/6/2026 -> khách Sỉ có đơn trước mốc thì không đòi
    Object.keys(gom).forEach(m => { if (!bangChung(m) && !gom[m].truocMoc) { loaiRa.push(gom[m]); delete gom[m]; } });
    if (loaiRa.length) {
      console.log(`Loại ${loaiRa.length} khách chưa có dấu vết tiền (chưa trả, chưa có hoá đơn, chưa cọc):`);
      loaiRa.forEach(x => console.log(`   - ${x.ma} ${x.ten} · ${vn(x.tien)} đ`));
    }

    const ds = Object.values(gom).sort((a, b) => b.tien - a.tien);
    const dem = l => ds.filter(x => x.loai === l);
    console.log(`Đủ điều kiện: ${ds.length} khách · ${vn(ds.reduce((s, x) => s + x.tien, 0))} đ`
      + ` (Lẻ ${dem('Lẻ').length} · ${vn(dem('Lẻ').reduce((s, x) => s + x.tien, 0))} đ`
      + ` | Sỉ ${dem('Sỉ').length} · ${vn(dem('Sỉ').reduce((s, x) => s + x.tien, 0))} đ)`);
    ds.forEach(x => console.log(`   [${x.loai}] ${x.ngay} ${x.ma} ${String(x.ten).slice(0, 26)} · ${x.kenh} · ${x.don} đơn · ${vn(x.tien)} · ${bangChung(x.ma)}`));

    // ── KHÁCH KIOT ĐỔI NHÓM LẺ <-> BUÔN (anh Hải 16/10/2026, ca KH006468 "KB CÔ LÀ"): dòng job TỰ TẠO vẫn nằm loại cũ -> báo cáo Lẻ
    // gạt đơn của khách nhóm buôn (luật 24/9) mà bên Sỉ không có dòng -> 7,7tr rơi khỏi cả 2 bên. Anh chọn "tự chuyển theo Kiot":
    // CHỈ dòng tự tạo (note "Tự tạo từ đơn Kiot"), CHỈ khi nhóm Kiot GHI RÕ buôn / lẻ (không đoán theo chi nhánh) -> đổi sale_type
    // + lượt chăm sóc (loai) theo, ghi activity_log để soát. Dòng Sale nhập tay / khách Pancake không tự đụng.
    // 23/12/2026: khách đã CHỌN TAY nhóm Lẻ / Sỉ trong app (saleretail_manual.loai_sua) -> giữ lựa chọn đó, không đổi ngược theo Kiot.
    const chonTay = new Set((await doc('saleretail_manual', 'lead_id,loai_sua&loai_sua=not.is.null')).filter(x => String(x.loai_sua || '').trim()).map(x => x.lead_id));
    const doiLoai = dm.filter(r => /^Tự tạo từ đơn Kiot/i.test(r.note || '') && r.kiot_code && byCode[r.kiot_code] && !chonTay.has('M-' + String(r.id).padStart(4, '0'))).map(r => {
      const c = byCode[r.kiot_code], g = c.customer_group || '';
      const dich = laShopee(c) ? 'Lẻ' : NHOM_SI.test(g) ? 'Sỉ' : NHOM_LE.test(g) ? 'Lẻ' : null;
      return dich && dich !== (r.sale_type || 'Lẻ') ? { r, c, dich, cu: r.sale_type || 'Lẻ' } : null; }).filter(Boolean);
    if (doiLoai.length) {
      console.log(`Đổi loại theo nhóm khách Kiot: ${doiLoai.length} khách`);
      doiLoai.forEach(x => console.log(`   M-${String(x.r.id).padStart(4, '0')} ${x.r.kiot_code} ${x.c.name} · nhóm "${x.c.customer_group}" · ${x.cu} -> ${x.dich}`));
    }
    if (CHI_XEM) { console.log('(KHO=1 -> chỉ xem trước, không ghi)'); return; }
    for (const x of doiLoai) {
      const leadId = 'M-' + String(x.r.id).padStart(4, '0');
      const r1 = await fetch(`${SUPABASE_URL}/rest/v1/datahub_manual?id=eq.${Number(x.r.id)}`, { method: 'PATCH',
        headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ sale_type: x.dich, updated_at: new Date().toISOString() }) });
      if (!r1.ok) { console.error('  lỗi đổi loại', leadId, r1.status); continue; }
      await fetch(`${SUPABASE_URL}/rest/v1/salesi_crm?lead_id=eq.${encodeURIComponent(leadId)}&loai=neq.${encodeURIComponent(x.dich)}`, { method: 'PATCH',
        headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ loai: x.dich }) }).catch(() => {});
      await fetch(`${SUPABASE_URL}/rest/v1/activity_log`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' },
        body: JSON.stringify({ who: 'Monsieur Claude', act: 'U', tbl: 'datahub_manual', ref: leadId, label: x.r.customer_name || x.c.name,
          fld: 'Loại khách (theo nhóm Kiot "' + x.c.customer_group + '")', old_v: x.cu, new_v: x.dich }) }).catch(() => {});
    }
    if (doiLoai.length) console.log(`Đã đổi loại ${doiLoai.length} khách theo nhóm Kiot.`);
    if (!ds.length) { console.log('Không có gì mới.'); await ghiLog({ finished_at: new Date().toISOString(), status: 'success', records_created: 0 }, logId); return; }

    const rows = ds.map(x => ({ created_date: x.ngay, sale_type: x.loai, nguon: x.nguon, kenh: x.kenh,
      // brand theo kênh; kênh không nói brand (Bán trực tiếp…) thì theo CỬA HÀNG bán (Chánh Tâm -> CT, Hiền Thủy -> HT)
      brand: brand(x.kenh) || (x.loai === 'Lẻ' ? brand(x.cn) : null), customer_name: x.ten, phone: x.sdt, staff_name: x.sale, kiot_code: x.ma,
      status: 'Chốt đơn', note: 'Tự tạo từ đơn Kiot · kênh ' + x.kenh, created_by: 'Monsieur Claude' }));
    let ok = 0;
    for (let i = 0; i < rows.length; i += 100) {
      const lo = rows.slice(i, i + 100);
      const r = await fetch(`${SUPABASE_URL}/rest/v1/datahub_manual`, { method: 'POST',
        headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(lo) });
      if (r.ok) ok += lo.length; else console.error('  lỗi lô', i, (await r.text()).slice(0, 200));
    }
    console.log(`XONG. Đã tạo ${ok} dòng nhập tay.`);
    await ghiLog({ finished_at: new Date().toISOString(), status: 'success', records_created: ok }, logId);
    if (!CHI_XEM) await luot.xong().catch(() => {});
  } catch (e) {
    console.error('LỖI:', e.message);
    await ghiLog({ finished_at: new Date().toISOString(), status: 'failed', error_message: e.message.slice(0, 500) }, logId);
    await luot.loi().catch(() => {});
    process.exit(1);
  }
})();
