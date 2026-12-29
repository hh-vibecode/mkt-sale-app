// Đồng bộ hoá đơn KiotViet (doanh thu THỰC NHẬN) vào Supabase bảng kiot_invoices -- thay cho sheet export
// hoá đơn Kiot làm tay mỗi tháng. Schema: supabase-schema-kiot.sql.
//
// Cần biến môi trường:
//   KIOT_CLIENT_ID, KIOT_CLIENT_SECRET -- KiotViet > Thiết lập > Kết nối API (kết nối "sieuthidotho285")
//   SUPABASE_SERVICE_ROLE_KEY          -- ghi vào Supabase (bỏ qua RLS)
//
// Chạy mặc định (KHÔNG set BACKFILL): lấy hoá đơn có modifiedDate trong 3 ngày gần nhất -- bắt đủ hoá đơn mới,
// hoá đơn bị sửa, bị huỷ. BACKFILL=1: quét lại TOÀN BỘ hoá đơn từ MIN_PURCHASE_DATE.
// LƯU Ý API: lọc theo ngày bán phải truyền CẢ fromPurchaseDate LẪN toPurchaseDate, thiếu 1 trong 2 là API
// lặng lẽ bỏ qua bộ lọc và trả toàn bộ lịch sử từ 2021 (đã dò tay 15/9/2026).

// Gọi API qua fetchLai: lỗi mạng thoáng qua sẽ tự thử lại thay vì fail cả lượt chạy.
const { fetchLai } = require('./lib/fetch-lai.js');
const fetch = (u, o) => fetchLai(u, o, { ten: require('path').basename(__filename) });

const SUPABASE_URL = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const KIOT_RETAILER = 'sieuthidotho285';
const CLIENT_ID = process.env.KIOT_CLIENT_ID;
const CLIENT_SECRET = process.env.KIOT_CLIENT_SECRET;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BACKFILL = process.env.BACKFILL === '1';
// Từ 1/1/2026 (anh Hải 02/10/2026: app xem "Tất cả 2026"). Trước 2026 chỉ có SỐ TỔNG ở bảng kiot_luu_tru_thang (khoá).
const MIN_PURCHASE_DATE = '2026-01-01';
// 30/10/2026 (anh Hải duyệt tối ưu): lượt 15 phút lấy hoá đơn + khách VỪA SỬA trong 6 giờ (trước: hoá đơn 3 ngày + TOÀN BỘ 7.700 khách
// mỗi lượt -> 780 nghìn lần ghi bảng khách). BACKFILL=1 (lượt toàn bộ khung 7h + 22h VN): hoá đơn THÁNG NÀY + ĐỦ 3 THÁNG TRƯỚC (29/12/2026,
// anh Hải: "cuối ngày vẫn chạy lại 1 lượt toàn bộ 3 tháng gần nhất, để các phiếu chuẩn thông tin dù đã sửa"; trước chỉ tháng hiện tại) +
// toàn bộ khách; CHỦ NHẬT: hoá đơn toàn bộ từ MIN_PURCHASE_DATE (phòng hoá đơn cũ bị huỷ / sửa tiền mà sót).
const GIO_LUI = 6;
const gioVN = msLui => new Date(Date.now() + 7 * 3600e3 - msLui).toISOString().slice(0, 19);
const PAGE_SIZE = 100;

async function getToken() {
  const res = await fetch('https://id.kiotviet.vn/connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ scopes: 'PublicApi.Access', grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`KiotViet token lỗi: ${JSON.stringify(json).slice(0, 200)}`);
  return json.access_token;
}

async function fetchInvoices(token, filter) {
  const headers = { Retailer: KIOT_RETAILER, Authorization: 'Bearer ' + token };
  let offset = 0, total = Infinity, all = [];
  while (offset < total) {
    const qs = new URLSearchParams({ pageSize: PAGE_SIZE, currentItem: offset, orderBy: 'purchaseDate', orderDirection: 'Asc', ...filter });
    const res = await fetch(`https://public.kiotapi.com/invoices?${qs}`, { headers });
    if (!res.ok) throw new Error(`KiotViet invoices lỗi ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    total = json.total || 0;
    const data = json.data || [];
    all = all.concat(data);
    if (!data.length) break;
    offset += PAGE_SIZE;
    await new Promise(r => setTimeout(r, 150));
  }
  return all;
}

// DANH SÁCH KHÁCH HÀNG Kiot (tương đương sheet "7.DATA KIOT" của luồng cũ) -- cần cho 2 việc:
//   1) gắn SĐT vào hoá đơn (hoá đơn không có sẵn SĐT)
//   2) nối tự động Pancake <-> Kiot bằng 9 SỐ CUỐI SĐT, để khỏi phải nhờ Sale gõ Mã KH
// Bắt buộc có includeCustomerGroup (lấy "Khách lẻ"/"Khách buôn") + includeTotal (lấy Tổng bán trừ trả lại).
const phoneKeyOf = s => { const d = (s || '').toString().replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : null; };
// Lượt nhanh: tải lại từng khách có hoá đơn / đơn đặt hàng vừa đổi (tối đa 80 khách / lượt), gộp vào danh sách khách để upsert.
// donKho = đơn đặt hàng vừa đổi lấy từ kho chung (29/12/2026); null thì hỏi /orders như cũ.
async function themKhachVuaGiaoDich(token, since, invoices, customers, donKho) {
  const headers = { Retailer: KIOT_RETAILER, Authorization: 'Bearer ' + token };
  const co = new Set(customers.map(c => c.code));
  const ma = new Set(invoices.map(i => i.customerCode).filter(Boolean));
  if (donKho) donKho.forEach(x => { if (x.du_lieu.customerCode) ma.add(x.du_lieu.customerCode); });
  else try {
    const qs = new URLSearchParams({ pageSize: PAGE_SIZE, currentItem: 0, orderBy: 'modifiedDate', orderDirection: 'Desc', lastModifiedFrom: since });
    const r = await fetch(`https://public.kiotapi.com/orders?${qs}`, { headers });
    if (r.ok) ((await r.json()).data || []).forEach(o => { if (o.customerCode) ma.add(o.customerCode); });
  } catch (e) { console.warn('Đọc đơn vừa đổi để làm mới khách lỗi (bỏ qua):', e.message); }
  const can = [...ma].filter(c => !co.has(c)).slice(0, 80);
  let them = 0;
  for (const code of can) {
    // /customers/code/{ma} trả 401 với kết nối này (thử 30/10) -> dùng danh sách lọc ?code= (trả đủ nhóm khách / nợ / tổng mua), khớp ĐÚNG mã
    const r = await fetch(`https://public.kiotapi.com/customers?${new URLSearchParams({ code, includeCustomerGroup: 'true', includeTotal: 'true', pageSize: 20 })}`, { headers });
    if (!r.ok) continue;
    const c = ((await r.json()).data || []).find(x => x.code === code);
    if (c) { customers.push(c); them++; }
    await new Promise(x => setTimeout(x, 100));
  }
  console.log(`Làm mới thêm ${them}/${can.length} khách có phiếu vừa đổi (nợ / cọc / tổng mua).`);
}
async function fetchCustomers(token, since) {
  const headers = { Retailer: KIOT_RETAILER, Authorization: 'Bearer ' + token };
  let offset = 0, total = Infinity, all = [];
  while (offset < total) {
    const qs = new URLSearchParams({ pageSize: PAGE_SIZE, currentItem: offset, includeCustomerGroup: 'true', includeTotal: 'true', ...(since ? { lastModifiedFrom: since } : {}) });
    const res = await fetch(`https://public.kiotapi.com/customers?${qs}`, { headers });
    if (!res.ok) throw new Error(`KiotViet customers lỗi ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    total = json.total || 0;
    const data = json.data || [];
    all = all.concat(data);
    if (!data.length) break;
    offset += PAGE_SIZE;
    await new Promise(r => setTimeout(r, 120));
  }
  return all;
}
const chu = v => { const t = String(v == null ? '' : v).trim(); return t || null; };
function mapCustomer(c) {
  return {
    id: c.id, code: c.code, name: c.name || null,
    phone: c.contactNumber || null, phone_key: phoneKeyOf(c.contactNumber),
    // "Nợ cần thu từ khách" -- ÂM nghĩa là khách đã cọc trước; dùng để biết phiếu tạm nào là đơn thật
    debt: Number(c.debt || 0),
    customer_group: c.groups || null, branch_id: c.branchId || null,
    location_name: c.locationName || null, ward_name: c.wardName || null, address: c.address || null,   // address: suy Tỉnh/TP (29/9/2026)
    total_revenue: c.totalRevenue ?? null, total_invoiced: c.totalInvoiced ?? null, debt: c.debt ?? null,
    kiot_created_date: vnTime(c.createdDate), kiot_modified_date: vnTime(c.modifiedDate),
    // MỌI THÔNG TIN KHÁCH TRÊN KIOT (23/12/2026, supabase-schema-khach-kiot-day-du.sql). KHÔNG lấy số CCCD + tài khoản ngân hàng (nhạy cảm).
    email: chu(c.email), gioi_tinh: c.gender === true ? 'Nam' : c.gender === false ? 'Nữ' : null, ngay_sinh: c.birthDate ? String(c.birthDate).slice(0, 10) : null,
    sdt_phu: chu(c.subNumber), cong_ty: chu(c.organization) || chu(c.legalName), ma_so_thue: chu(c.taxCode), ghi_chu: chu(c.comments), diem: c.rewardPoint ?? null,
    hd_ten: chu(c.nameEInvoice), hd_dia_chi: chu(c.addressEInvoice), hd_email: chu(c.emailEInvoice), hd_sdt: chu(c.contactNumberEInvoice),
  };
}
const { docKho, boBanCu } = require('./lib/kho-kiot.js');   // kho chung Kiot của app Vận hành đơn (29/12/2026), chỉ lượt 15 phút
const { khuTrung } = require('./lib/khu-trung.js');   // bỏ dòng trùng khoá trước khi upsert
async function upsertRows(table, rows, conflict) {
  rows = khuTrung(rows, (r) => String(conflict).split(',').map((k) => r[k.trim()]).join('|'));
  if (!rows.length) return;
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=${conflict}`, {
      method: 'POST',
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + CHUNK)),
    });
    if (!res.ok) throw new Error(`Supabase upsert ${table} lỗi ${res.status}: ${(await res.text()).slice(0, 400)}`);
  }
}

// Kiot XOÁ khách rồi CẤP LẠI mã cho khách mới (15/12/2026: KH007936 KB Tâm An HP bị xoá -> mã thành KL Đức Anh Vũ, id khác)
// -> dòng cũ cùng mã khác id chặn upsert (unique code) và làm job tự tạo gắn đơn khách mới cho khách cũ.
// Mã trên Kiot là duy nhất: khách nào vừa tải về mang mã X thì dòng CSDL mang mã X mà khác id là khách đã bị xoá -> bỏ, in ra log.
async function boKhachCuMaTaiCap(custRows) {
  const h = { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY };
  const idTheoMa = {}; custRows.forEach(c => { idTheoMa[c.code] = String(c.id); });
  const ma = Object.keys(idTheoMa);
  for (let i = 0; i < ma.length; i += 100) {
    const ds = ma.slice(i, i + 100).map(c => '"' + String(c).replace(/"/g, '') + '"').join(',');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/kiot_customers?select=id,code,name&code=in.(${encodeURIComponent(ds)})&limit=1000&offset=0`, { headers: h });
    if (!res.ok) throw new Error('Đọc khách theo mã lỗi ' + res.status);
    const cu = (await res.json()).filter(r => String(r.id) !== idTheoMa[r.code]);
    for (const r of cu) {
      console.log(`Kiot cấp lại mã ${r.code}: bỏ khách cũ "${r.name}" (id ${r.id}, đã xoá trên Kiot) -> khách mới id ${idTheoMa[r.code]}`);
      const d = await fetch(`${SUPABASE_URL}/rest/v1/kiot_customers?id=eq.${r.id}`, { method: 'DELETE', headers: { ...h, Prefer: 'return=minimal' } });
      if (!d.ok) throw new Error('Xoá khách cũ ' + r.code + ' lỗi ' + d.status);
    }
  }
}

// KiotViet trả giờ VN không kèm múi giờ ("2026-09-15T15:11:24.97") -- gắn +07:00 để Postgres không hiểu nhầm là UTC.
const vnTime = s => (s ? (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s + '+07:00') : null);

// Danh mục kênh bán (id -> tên). Hoá đơn chỉ trả saleChannelId; không có = 0 = Bán trực tiếp (2/10/2026).
async function danhMucKenh(token) {
  const m = { 0: 'Bán trực tiếp' };
  const res = await fetch('https://public.kiotapi.com/salechannel?pageSize=100', { headers: { Retailer: KIOT_RETAILER, Authorization: 'Bearer ' + token } });
  if (res.ok) ((await res.json()).data || []).forEach(c => { m[c.id] = c.name; });
  return m;
}
function mapInvoice(i, dm = {}) {
  const kenhId = i.saleChannelId ?? 0;
  return {
    id: i.id,
    sale_channel_id: kenhId,
    sale_channel: dm[kenhId] || null,
    code: i.code,
    purchase_date: vnTime(i.purchaseDate),
    branch_id: i.branchId || null,
    branch_name: i.branchName || null,
    sold_by_id: i.soldById || null,
    sold_by_name: i.soldByName || null,
    customer_id: i.customerId || null,
    customer_code: i.customerCode || null,
    customer_name: i.customerName || null,
    order_code: i.orderCode || null,
    total: i.total ?? null,
    total_payment: i.totalPayment ?? null,
    discount: i.discount ?? null,
    status: i.status ?? null,
    status_value: i.statusValue || null,
    description: i.description || null,
    items: (i.invoiceDetails || []).map(d => ({
      code: d.productCode, name: d.productName, category: d.categoryName,
      qty: d.quantity, price: d.price, discount: d.discount, subtotal: d.subTotal,
    })),
    kiot_modified_date: vnTime(i.modifiedDate),
  };
}

async function logSyncStart() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sync_log`, {
    method: 'POST',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ source: 'KiotViet - Hoá đơn', status: 'running' }),
  });
  const data = await res.json().catch(() => null);
  return data && data[0] ? data[0].id : null;
}
async function logSyncEnd(id, { status, recordsCreated, errorMessage }) {
  if (!id) return;
  await fetch(`${SUPABASE_URL}/rest/v1/sync_log?id=eq.${id}`, {
    method: 'PATCH',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished_at: new Date().toISOString(), status, records_created: recordsCreated || 0, records_updated: 0, error_message: errorMessage || null }),
  }).catch(e => console.warn('Ghi sync_log lỗi (bỏ qua, không chặn job chính):', e.message));
}

// Job so khớp (scripts/so-khop-kiot.js, 10/11/2026) dùng lại các hàm này; chạy thẳng file thì vẫn như cũ.
module.exports = { mapInvoice, danhMucKenh, upsertRows, getToken, fetchInvoices };
if (require.main === module) (async () => {
  if (!CLIENT_ID || !CLIENT_SECRET || !SERVICE_ROLE_KEY) {
    console.error('Thiếu KIOT_CLIENT_ID / KIOT_CLIENT_SECRET / SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }
  const logId = await logSyncStart().catch(e => { console.warn('logSyncStart lỗi (bỏ qua):', e.message); return null; });
  try {
    const token = await getToken();
    let filter, sinceKhach = null, cheDo;
    const homNay = new Date(Date.now() + 7 * 3600e3), tomorrow = new Date(Date.now() + 7 * 3600e3 + 86400000).toISOString().slice(0, 10);
    if (BACKFILL && homNay.getUTCDay() === 0) {
      filter = { fromPurchaseDate: MIN_PURCHASE_DATE, toPurchaseDate: tomorrow }; cheDo = 'CHỦ NHẬT: hoá đơn toàn bộ từ ' + MIN_PURCHASE_DATE;
    } else if (BACKFILL) {
      const d = new Date(Date.UTC(homNay.getUTCFullYear(), homNay.getUTCMonth() - 3, 1)).toISOString().slice(0, 10);
      filter = { fromPurchaseDate: d < MIN_PURCHASE_DATE ? MIN_PURCHASE_DATE : d, toPurchaseDate: tomorrow }; cheDo = 'hằng ngày: hoá đơn tháng này + 3 tháng trước, từ ' + filter.fromPurchaseDate;
    } else {
      sinceKhach = gioVN(GIO_LUI * 3600e3);
      filter = { lastModifiedFrom: sinceKhach }; cheDo = 'nhanh: hoá đơn + khách sửa từ ' + sinceKhach + ' (giờ VN)';
    }
    console.log('Chế độ: ' + cheDo + (sinceKhach ? '' : ' · khách: toàn bộ'));
    const [khoHd, khoDon] = sinceKhach ? await Promise.all(['hd', 'don'].map(l => docKho(SUPABASE_URL, SERVICE_ROLE_KEY, l, GIO_LUI))) : [null, null];
    const [invoices, customers] = await Promise.all([khoHd ? khoHd.map(x => x.du_lieu) : fetchInvoices(token, filter), fetchCustomers(token, sinceKhach)]);
    // Nợ / cọc của khách đổi khi có phiếu mới nhưng Kiot CHƯA CHẮC đánh dấu khách "vừa sửa" -> lượt nhanh tải lại riêng các khách
    // có HOÁ ĐƠN hoặc ĐƠN ĐẶT HÀNG vừa đổi (app dùng nợ âm = đã cọc cho luật dấu vết tiền).
    if (sinceKhach) await themKhachVuaGiaoDich(token, sinceKhach, invoices, customers, khoDon);
    const phoneByCode = {};
    customers.forEach(c => { if (c.code && c.contactNumber) phoneByCode[c.code] = c.contactNumber; });
    // lượt nhanh chỉ có khách vừa sửa -> SĐT các khách khác đọc lại từ CSDL, KHÔNG để hoá đơn bị ghi đè SĐT trống
    if (sinceKhach) {
      const thieu = [...new Set(invoices.map(i => i.customerCode).filter(c => c && !(c in phoneByCode)))];
      for (let i = 0; i < thieu.length; i += 100) {
        const ds = thieu.slice(i, i + 100).map(c => '"' + String(c).replace(/"/g, '') + '"').join(',');
        const res = await fetch(`${SUPABASE_URL}/rest/v1/kiot_customers?select=code,phone&code=in.(${encodeURIComponent(ds)})&limit=1000&offset=0`,
          { headers: { apikey: SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SERVICE_ROLE_KEY } });
        if (!res.ok) throw new Error('Đọc SĐT khách đã có lỗi ' + res.status);
        (await res.json()).forEach(c => { if (c.phone) phoneByCode[c.code] = c.phone; });
      }
    }
    // kho chung có sẵn tên kênh từng phiếu; thiếu tên nào thì mới hỏi danh mục kênh của Kiot
    const dm = khoHd && khoHd.every(x => x.kenh_ten) ? khoHd.reduce((m, x) => { m[x.kenh_id ?? 0] = x.kenh_ten; return m; }, { 0: 'Bán trực tiếp' }) : await danhMucKenh(token);
    const ghi = khoHd ? (await boBanCu(SUPABASE_URL, SERVICE_ROLE_KEY, 'kiot_invoices', 'updated_at', 'kiot_modified_date', khoHd)).map(x => x.du_lieu) : invoices;
    const rows = ghi.map(i => mapInvoice(i, dm)).filter(r => r.purchase_date && r.purchase_date.slice(0, 10) >= MIN_PURCHASE_DATE);
    rows.forEach(r => { r.customer_phone = r.customer_code ? (phoneByCode[r.customer_code] || null) : null; });
    if (rows.length) await upsertRows('kiot_invoices', rows, 'id');
    const custRows = customers.map(mapCustomer).filter(c => c.code);
    if (custRows.length) await boKhachCuMaTaiCap(custRows);
    if (custRows.length) await upsertRows('kiot_customers', custRows, 'id');
    const le = custRows.filter(c => (c.customer_group || '').trim().toLowerCase() === 'khách lẻ').length;
    console.log(`XONG. Hoá đơn (${khoHd ? 'kho chung' : 'hỏi Kiot'}): đọc ${invoices.length}, upsert ${rows.length} (từ ${MIN_PURCHASE_DATE}), ${rows.filter(r => r.customer_phone).length} có SĐT.`);
    console.log(`      Khách hàng: upsert ${custRows.length} (${le} nhóm "Khách lẻ", ${custRows.filter(c => c.phone_key).length} có SĐT dùng để nối với Pancake).`);
    await logSyncEnd(logId, { status: 'success', recordsCreated: rows.length });
  } catch (e) {
    console.error('LỖI:', e.message);
    await logSyncEnd(logId, { status: 'failed', errorMessage: e.message.slice(0, 500) });
    process.exit(1);
  }
})();
