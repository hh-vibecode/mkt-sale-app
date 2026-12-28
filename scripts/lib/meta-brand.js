// Nhận brand từ TÊN CHIẾN DỊCH Meta -- dùng chung cho sync-mkt-from-meta.js (mkt_spend) và sync-mkt-vung.js (mkt_spend_vung)
// để 2 bảng chia brand giống hệt nhau. App (index.html) có hàm detectBrand cùng luật.
function detectBrand(name) {
  const n = (name || '').trim();
  if (/ming\s*y[io]ng|hoàng dương|hoang duong/i.test(n)) return 'HD';   // anh chốt 28/12/2026: Hoàng Dương / Mingying là thương hiệu riêng (07/12 tính vào CT)
  if (/tự tại viên|tu tai vien|nến bơ|nen bo/i.test(n)) return 'TTV';
  if (/^HT[\s\-–]|^HT$|hiền thu[ỷy]|hiến thu[ỷy]|hien thuy/i.test(n)) return 'HT';
  if (/shidai/i.test(n)) return 'Shidai';
  if (/chánh tâm|chanh tam|^CT[\s\-–]/i.test(n)) return 'CT';
  return 'CT';
}
// BRAND GHI CHO KẾ TOÁN (mkt_spend.brand + mkt_ads_chot_thang): view kt_v_chi_ht của app Kế toán chia P&L theo mã này, gặp mã lạ là rơi vào
// "không phân bổ". Kế toán chưa có đơn vị Hoàng Dương -> Mingying VẪN ghi CT ở 2 bảng đó (anh chốt 07/12/2026). App MKT nhận brand theo TÊN
// chiến dịch nên vẫn tách HD. Khi Kế toán có đơn vị riêng thì bỏ hàm này, dùng thẳng detectBrand.
const brandKeToan = name => { const b = detectBrand(name); return b === 'HD' ? 'CT' : b; };
// Chiến dịch tuyển dụng không phải chi phí bán hàng (chốt 22/9/2026) -- cùng luật rptMktBoQua trong app.
const laTuyenDung = ten => /tuyển\s*dụng|tuyen\s*dung|tuyển\s*nhân|recruit/i.test(String(ten || ''));
module.exports = { detectBrand, brandKeToan, laTuyenDung };
