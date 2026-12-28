// CHỐT CHI PHÍ QUẢNG CÁO THÁNG THEO THƯƠNG HIỆU -> mkt_ads_chot_thang (app Kế toán đọc). Anh Hải yêu cầu 07/12/2026. Monsieur Claude.
// Số trước VAT lấy THẲNG Ads Manager cả tháng (Meta tự cộng cả kỳ, cấp chiến dịch, từng tài khoản), chia thương hiệu theo tên chiến dịch
// (cùng luật detectBrand của mkt_spend); chiến dịch tuyển dụng tách dòng 'Tuyển dụng'. Kiểm tổng chiến dịch = tổng cấp tài khoản.
// VAT: Meta API KHÔNG trả biên lai / thuế. Biên lai Meta T11/2026 (anh tải 07/12, 5 biên lai FBADS-125-...) ghi "VAT ... (Thuế suất: 10%)"
//   trên MỌI lần thu, và tổng phí biên lai khớp chi tiêu Ads Manager cùng kỳ (02/11–01/12: 72.869.637 vs 72.877.232, lệch 0,01%)
//   -> VAT = THUE_SUAT (mặc định 10% theo biên lai) × chi tiêu Ads Manager từng dòng. Meta đổi thuế suất thì đặt THUE_SUAT mới.
//   VAT_JSON='{"act_...":123456,...}' : ghi đè bằng VAT cả tháng cộng từ biên lai từng tài khoản -> chia thương hiệu theo tỉ lệ chi tiêu.
const THUE_SUAT = process.env.THUE_SUAT ? Number(process.env.THUE_SUAT) : 0.10;
// Chạy: THANG=2026-11 node scripts/chot-ads-thang.js   (bỏ THANG = tháng trước theo giờ VN)   KHO=1 : chỉ in, không ghi.
// Mỗi lượt XOÁ rồi ghi lại trọn tháng + 1 tin ở ads_2app_tin (tam / da_chot; tháng đã có số trước đó -> da_sua).
const fs = require('fs'), path = require('path');
const { detectBrand, brandKeToan, laTuyenDung } = require('./lib/meta-brand.js');
const V = 'v21.0', SB = 'https://bcrpxfvvjsjpvbksqzls.supabase.co';
const tep = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'supabase-keys.local.txt'), 'utf8'); } catch (e) { return ''; } })();
const TOKEN = process.env.META_ACCESS_TOKEN || (tep.match(/META_ACCESS_TOKEN(?:_NEW)?\s*[:=]\s*(EA[A-Za-z0-9]+)/) || [])[1];
const KHOA = process.env.SUPABASE_SERVICE_ROLE_KEY || (tep.match(/SERVICE_ROLE_KEY:\s*(eyJ[A-Za-z0-9._-]+)/) || [])[1];
const KHO = process.env.KHO === '1';
const VAT = process.env.VAT_JSON ? JSON.parse(process.env.VAT_JSON) : {};

const thangTruoc = () => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const THANG = process.env.THANG || thangTruoc();
const [y, m] = THANG.split('-').map(Number);
const TU = `${THANG}-01`, DEN = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

const goi = async u => { const j = await (await fetch(u + '&access_token=' + TOKEN)).json(); if (j.error) throw new Error('Meta API: ' + j.error.message); return j; };
const tatCa = async u => { let ra = [], j = await goi(u); ra = ra.concat(j.data || []); while (j.paging && j.paging.next) { j = await (await fetch(j.paging.next)).json(); if (j.error) throw new Error('Meta API: ' + j.error.message); ra = ra.concat(j.data || []); } return ra; };
const sb = (duong, opt = {}) => fetch(SB + '/rest/v1/' + duong, { ...opt, headers: { apikey: KHOA, Authorization: 'Bearer ' + KHOA, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(opt.headers || {}) } });
const tien = n => Math.round(n).toLocaleString('vi-VN');

(async () => {
  if (!TOKEN || !KHOA) { console.error('Thiếu META_ACCESS_TOKEN / SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
  const tr = encodeURIComponent(JSON.stringify({ since: TU, until: DEN }));
  // Cloud: danh sách tài khoản trong secret META_AD_ACCOUNT_ID; máy anh: mọi tài khoản token thấy.
  const ids = (process.env.META_AD_ACCOUNT_ID || '').split(',').map(x => x.trim()).filter(Boolean).map(x => x.startsWith('act_') ? x : 'act_' + x);
  const tk = ids.length ? await Promise.all(ids.map(id => goi(`https://graph.facebook.com/${V}/${id}?fields=id,name,currency,timezone_name`)))
    : await tatCa(`https://graph.facebook.com/${V}/me/adaccounts?fields=id,name,currency,timezone_name&limit=100`);
  const dong = [];
  let tongTatCa = 0;
  for (const a of tk) {
    if (a.currency !== 'VND' || a.timezone_name !== 'Asia/Ho_Chi_Minh') throw new Error(`${a.id}: tiền tệ ${a.currency} / múi ${a.timezone_name} khác VND / giờ VN — cần xem lại cách chốt`);
    const acc = await tatCa(`https://graph.facebook.com/${V}/${a.id}/insights?level=account&fields=spend&time_range=${tr}`);
    const chiTk = acc.reduce((s, r) => s + Number(r.spend || 0), 0);
    const cd = await tatCa(`https://graph.facebook.com/${V}/${a.id}/insights?level=campaign&fields=campaign_name,spend&time_range=${tr}&limit=500`);
    const theoTh = {}, tenTd = []; let chiHd = 0;   // chiHd: phần Hoàng Dương / Mingying nằm trong CT, ghi rõ ở ghi_chu
    // tenTd: chiến dịch tuyển dụng (Kế toán đưa vào chi phí tuyển dụng, cần biết cho cơ sở nào -> ghi tên vào ghi_chu)
    cd.forEach(r => { const td = laTuyenDung(r.campaign_name), th = td ? 'Tuyển dụng' : brandKeToan(r.campaign_name);
      if (!td && detectBrand(r.campaign_name) === 'HD') chiHd += Number(r.spend || 0);
      if (td && Number(r.spend) > 0) tenTd.push(`${r.campaign_name} ${tien(Number(r.spend))}`);
      theoTh[th] = (theoTh[th] || 0) + Number(r.spend || 0); });
    const congCd = Object.values(theoTh).reduce((s, x) => s + x, 0);
    if (Math.abs(congCd - chiTk) > 1) throw new Error(`${a.id}: tổng chiến dịch ${congCd} ≠ tổng tài khoản ${chiTk}`);
    if (!chiTk) continue;
    tongTatCa += chiTk;
    const vatTk = VAT[a.id];
    Object.entries(theoTh).forEach(([th, chi]) => {
      const vat = vatTk == null ? Math.round(chi * THUE_SUAT) : Math.round(vatTk * chi / chiTk);
      dong.push({ thang: THANG, thuong_hieu: th, tai_khoan_qc: a.id, ten_tai_khoan: a.name, nen_tang: 'Meta', chi_truoc_vat: Math.round(chi),
        vat, tong: vat == null ? null : Math.round(chi) + vat, trang_thai: vat == null ? 'cho_vat' : 'du',
        ghi_chu: vatTk == null ? `VAT ${THUE_SUAT * 100}% = thuế suất in trên biên lai Meta (đã đối chiếu biên lai T11: tổng phí khớp Ads Manager, lệch 0,01%)`
          : `VAT theo biên lai Meta cả tháng của tài khoản (${tien(vatTk)}), chia theo tỉ lệ chi tiêu thương hiệu` });
      if (th === 'TTV') dong[dong.length - 1].ghi_chu += ' · TTV = Tự Tại Viên (gồm page Nến Bơ, Shopee Tự Tại Viên): thương hiệu riêng, không có chi nhánh Kiot';
      if (th === 'CT' && chiHd > 0) dong[dong.length - 1].ghi_chu += ` · Trong đó Hoàng Dương / Ming Ying ${tien(chiHd)} (app MKT tách thương hiệu riêng từ 28/12/2026, Kế toán vẫn tính Chánh Tâm)`;
      if (th === 'Tuyển dụng' && tenTd.length) dong[dong.length - 1].ghi_chu += ' · Chiến dịch: ' + tenTd.join('; ');
    });
  }
  // bù lệch làm tròn VAT để tổng VAT từng tài khoản đúng bằng biên lai
  for (const [id, v] of Object.entries(VAT)) {
    const ds = dong.filter(d => d.tai_khoan_qc === id); if (!ds.length) continue;
    const lech = v - ds.reduce((s, d) => s + d.vat, 0); if (lech) { const lon = ds.sort((a, b) => b.chi_truoc_vat - a.chi_truoc_vat)[0]; lon.vat += lech; lon.tong += lech; }
  }
  console.log(`Tháng ${THANG} (${TU} → ${DEN}) · ${dong.length} dòng · tổng trước VAT ${tien(tongTatCa)}`);
  dong.forEach(d => console.log(`  ${d.ten_tai_khoan.padEnd(24)} ${d.thuong_hieu.padEnd(11)} ${tien(d.chi_truoc_vat).padStart(14)}  VAT ${d.vat == null ? 'chờ' : tien(d.vat)}${d.thuong_hieu === 'Tuyển dụng' ? '  | ' + d.ghi_chu : ''}`));
  if (KHO) { console.log('KHO=1: không ghi.'); return; }

  const cu = await (await sb(`mkt_ads_chot_thang?thang=eq.${THANG}&select=thang&limit=1`, { headers: { Prefer: '' } })).json();
  let r = await sb(`mkt_ads_chot_thang?thang=eq.${THANG}`, { method: 'DELETE' });
  if (!r.ok) throw new Error('Xoá tháng cũ lỗi: ' + await r.text());
  r = await sb('mkt_ads_chot_thang', { method: 'POST', body: JSON.stringify(dong) });
  if (!r.ok) throw new Error('Ghi lỗi: ' + await r.text());
  const du = dong.every(d => d.trang_thai === 'du');
  const theoTh = {}; dong.forEach(d => { theoTh[d.thuong_hieu] = (theoTh[d.thuong_hieu] || 0) + d.chi_truoc_vat; });
  const tom = Object.entries(theoTh).map(([k, v]) => `${k} ${tien(v)}`).join(' · ');
  const loai = Array.isArray(cu) && cu.length ? 'da_sua' : (du ? 'da_chot' : 'tam');
  const noi = `${loai === 'da_sua' ? 'Ghi lại' : 'Chốt'} chi phí Meta T${m}/${y} trước VAT ${tien(tongTatCa)} (${tom}). ` +
    (du ? `Gồm VAT ${THUE_SUAT * 100}% theo thuế suất trên biên lai Meta; đã đối chiếu 5 biên lai T11 (FBADS-125-106786050 … 106964054), tổng phí khớp Ads Manager lệch 7.595đ (0,01%).` : 'CHƯA có VAT: Meta API không trả biên lai, đang chờ biên lai thật — số tạm, chưa đưa vào P&L.');
  r = await sb('ads_2app_tin', { method: 'POST', body: JSON.stringify({ thang: THANG, ben: 'mkt', loai, noi_dung: noi, so_tien: Math.round(tongTatCa) }) });
  if (!r.ok) throw new Error('Ghi tin lỗi: ' + await r.text());
  console.log('Đã ghi + tin', loai);
})().catch(e => { console.error(e.message); process.exit(1); });
