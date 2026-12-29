// KHO CHUNG KIOT (29/12/2026, phiên app Vận hành đơn nhắn: anh Hải chốt 3 app xài chung 1 lượt hỏi Kiot).
// App Vận hành đơn hỏi Kiot 30 giây / lần (6h-22h giờ VN; đêm 15 phút / lần) rồi cất nguyên bản vào bảng vh_kiot_goc
// (loai 'don' = đơn đặt hàng, 'hd' = hoá đơn). Script bên này CHỈ ĐỌC, bảng do app Vận hành đơn sở hữu.
// Mốc ở vh_kiot_moc: k='don' = lượt hỏi gần nhất đọc + ghi xong CẢ đơn lẫn hoá đơn; k='goc_tu' = kho có đủ mọi thay đổi từ lúc đó.
// Kho đứng quá 20 phút / không đủ khoảng cần lấy / đọc lỗi -> trả null, nơi gọi tự hỏi thẳng Kiot như trước (không để thiếu đơn).
const { sbAll } = require('./sb.js');
const CU_TOI_DA_PHUT = 20;

async function khoMoi(url, key, tu) {
  const moc = {};
  (await sbAll(url, key, 'vh_kiot_moc', 'select=k,luc&k=in.(don,goc_tu)&order=k')).forEach(r => { moc[r.k] = r.luc; });
  const phut = moc.don ? (Date.now() - new Date(moc.don).getTime()) / 60000 : Infinity;
  if (!(phut <= CU_TOI_DA_PHUT)) throw new Error('kho đứng ' + (Number.isFinite(phut) ? Math.round(phut) + ' phút' : '(không có mốc)'));
  if (!moc.goc_tu || !(new Date(moc.goc_tu) <= new Date(tu))) throw new Error('kho chỉ đủ dữ liệu từ ' + (moc.goc_tu || '(không có mốc)') + ', cần từ ' + tu);
  return phut;
}

// Phiếu có NỘI DUNG đổi trong `gio` giờ gần nhất. null = không dùng được kho.
async function docKho(url, key, loai, gio) {
  if (process.env.KHO_CHUNG === '0') { console.log('Kho chung: đang tắt (KHO_CHUNG=0) -> hỏi thẳng Kiot'); return null; }
  try {
    const tu = new Date(Date.now() - gio * 3600e3).toISOString();
    const phut = await khoMoi(url, key, tu);
    const ds = await sbAll(url, key, 'vh_kiot_goc', `select=id,ma,kenh_id,kenh_ten,du_lieu,doc_luc&loai=eq.${loai}&doi_luc=gte.${tu}&order=id`);
    if (ds.some(x => !x.du_lieu || String(x.du_lieu.id) !== String(x.id) || !x.du_lieu.code)) throw new Error('dữ liệu gốc thiếu id / mã phiếu');
    console.log(`Kho chung: ${ds.length} phiếu '${loai}' đổi trong ${gio} giờ, kho mới ${phut.toFixed(1)} phút trước`);
    return ds;
  } catch (e) { console.warn(`Kho chung không dùng được (${e.message}) -> hỏi thẳng Kiot`); return null; }
}

// KHÔNG ĐÈ NGƯỢC: dòng app ghi SAU lúc kho đọc phiếu (lượt quét toàn bộ, so khớp tự sửa) thì bỏ bản trong kho -- CHỈ KHI
// ngày sửa trên Kiot của bản kho không mới hơn dòng app. (Giờ ghi của app trễ hơn giờ đọc vài giây; phiếu sửa đúng khe đó mà chỉ so giờ
// thì bị bỏ mãi vì kho không đọc lại phiếu nếu nó không đổi nữa.)
async function boBanCu(url, key, bang, cotLuc, cotSua, ds) {
  const cu = {}, ms = s => (s ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s + '+07:00').getTime() : 0);   // Kiot trả giờ VN không kèm múi giờ
  for (let i = 0; i < ds.length; i += 100) {
    const ids = ds.slice(i, i + 100).map(x => x.id).join(',');
    (await sbAll(url, key, bang, `select=id,${cotLuc},${cotSua}&id=in.(${ids})&order=id`)).forEach(r => { cu[r.id] = r; });
  }
  const giu = ds.filter(x => { const r = cu[x.id]; return !r || ms(r[cotLuc]) <= ms(x.doc_luc) || ms(x.du_lieu.modifiedDate) > ms(r[cotSua]); });
  if (giu.length < ds.length) console.log(`Kho chung: bỏ ${ds.length - giu.length} phiếu app đã có bản đọc sau kho`);
  return giu;
}
module.exports = { docKho, boBanCu };
