-- Nhóm khách hàng Sỉ: thêm CTV + NPP (Jaycie đề nghị 08/12/2026, anh Hải giao 09/12/2026). Monsieur Claude.
-- Danh mục sửa tiếp được ngay trong app (bút ✏ cạnh "Nhóm KH" — tài khoản toàn quyền).
insert into danh_muc(loai,gia_tri,mau,thu_tu)
select v.loai,v.gia_tri,v.mau,v.thu_tu from (values ('si_nhom_kh','CTV','#16a34a',4),('si_nhom_kh','NPP','#f97316',5)) v(loai,gia_tri,mau,thu_tu)
where not exists (select 1 from danh_muc d where d.loai=v.loai and d.gia_tri=v.gia_tri);
