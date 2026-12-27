import { addDays, formatDay } from "./dates";
import { taxRange, type Cells, type SectionA, type TaxPeriod, type TaxProfile } from "./tax";
import { escapeXml as x } from "./sheet";

export type TaxXmlData = {
  year: number;
  period: TaxPeriod;
  amend: number;
  day: string;
  taxCode: string;
  profile: TaxProfile;
  a: SectionA;
};

/** Cột (5) và từ cột (8) trở đi là số thuế nên tên thẻ có đuôi _soThue. */
const columns = (prefix: string, c: Cells) => c.map((v, i) => [i + 2, v]).map(([n, v]) => `<${prefix}_${n}${n === 5 || n >= 8 ? "_soThue" : ""}>${v}</${prefix}_${n}${n === 5 || n >= 8 ? "_soThue" : ""}>`).join("");
const zeros = (names: string) => names.split(" ").map((n) => `<${n}>0</${n}>`).join("");
const nil = (names: string) => names.split(" ").map((n) => `<${n} xsi:nil="true" />`).join("");

/**
 * File tờ khai 01/TKN-CNKD theo cấu trúc cổng thuế (maTKhai 1270, phiên bản 2.9.8), chép từ một file mẫu
 * chỉ có doanh thu tại địa điểm cố định. Mục II (cho thuê bất động sản) không có trong file mẫu nên không ghi ở đây;
 * máy chủ chặn tải khi cần khai mục này.
 */
export function taxXml({ year, period, amend, day, taxCode, profile: p, a }: TaxXmlData) {
  const { from, to } = taxRange(year, period);
  const last = addDays(to, -1);
  const month = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const isNew = period !== "Y";
  return `<?xml version="1.0" encoding="utf-8"?>
<HSoThueDTu xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue"><HSoKhaiThue><TTinChung><TTinDVu><maDVu>StayFlow</maDVu><tenDVu>StayFlow</tenDVu><pbanDVu>1.0.0</pbanDVu><ttinNhaCCapDVu>StayFlow</ttinNhaCCapDVu></TTinDVu><TTinTKhaiThue><TKhaiThue><maTKhai>1270</maTKhai><tenTKhai>Thông báo doanh thu/Tờ khai thuế năm (TT89/2026)</tenTKhai><moTaBMau>01/TKN-CNKD</moTaBMau><pbanTKhaiXML>2.9.8</pbanTKhaiXML><loaiTKhai>${amend ? "B" : "C"}</loaiTKhai><soLan>${amend}</soLan><KyKKhaiThue><kieuKy>N</kieuKy><kyKKhai>${period === "Y" ? year : `${period === "H1" ? 1 : 2}/${year}`}</kyKKhai><kyKKhaiTuNgay>${formatDay(from)}</kyKKhaiTuNgay><kyKKhaiDenNgay>${formatDay(last)}</kyKKhaiDenNgay><kyKKhaiTuThang>${month(from)}</kyKKhaiTuThang><kyKKhaiDenThang>${month(last)}</kyKKhaiDenThang></KyKKhaiThue><maCQTNoiNop>${x(p.officeCode)}</maCQTNoiNop><tenCQTNoiNop>${x(p.officeName)}</tenCQTNoiNop><ngayLapTKhai>${formatDay(day)}</ngayLapTKhai><nguoiKy /><ngayKy>${day}</ngayKy><nganhNgheKD /></TKhaiThue><NNT><mst>${x(taxCode)}</mst><tenNNT>${x(p.taxName)}</tenNNT><dchiNNT>${x(p.taxAddress)}</dchiNNT><tenXaNNT>${x(p.wardName)}</tenXaNNT><maXaNNT>${x(p.wardCode)}</maXaNNT><maHuyenNNT /><tenHuyenNNT /><maTinhNNT>${x(p.provinceCode)}</maTinhNNT><tenTinhNNT>${x(p.provinceName)}</tenTinhNNT><dthoaiNNT /><faxNNT /><emailNNT /></NNT></TTinTKhaiThue></TTinChung><CTieuTKhaiChinh><mst_cu /><Header><hkd_DTduoi1ty>${!isNew}</hkd_DTduoi1ty><hkd_moi_DTduoi1ty>${isNew}</hkd_moi_DTduoi1ty><hkd_PP_ThueSuat>false</hkd_PP_ThueSuat><canhan_XSBHDC>false</canhan_XSBHDC><dieuChinhBoSung>false</dieuChinhBoSung><danhSachToKhaiDieuChinh /><giamThue>false</giamThue><ToChucCNNopThueThay>${nil("ct6_ten ct6_1_ma ct6_2_so ct6_2_ngay")}</ToChucCNNopThueThay><loaiToKhai>01</loaiToKhai></Header><KhaiThueGTGTTNCN><truSoChinh>true</truSoChinh><mst_diaDiemKD /><ma_diaDiemKD>${x(p.placeCode)}</ma_diaDiemKD><ten_diaDiemKD>${x(`${p.placeCode} - ${p.placeName}`)}</ten_diaDiemKD><Muc_I><ChiTietMucI><KinhDoanhDiaDiemCoDinh>${columns("tong_ct08", a.c08)}${a.fixed.map((l) => `<CTietDoanhThu><ct08_ma>${l.code}</ct08_ma><ct08_1_ma>${l.group}</ct08_1_ma><ct08_1_ten>${l.name}</ct08_1_ten>${columns("ct08", l.cells)}</CTietDoanhThu>`).join("")}</KinhDoanhDiaDiemCoDinh><KinhDoanhTMDT>${columns("tong_ct09", a.c09)}</KinhDoanhTMDT><HoatDongXSBHDC /><HoatDongMoiGioi /><HoatDongHopTacKD>${columns("tong_ct12", a.c12)}</HoatDongHopTacKD></ChiTietMucI><TongCongCT13>${a.c13.map((v, i) => `<ct_13_${i + 1}>${v}</ct_13_${i + 1}>`).join("")}</TongCongCT13>${zeros("SoThueTNCNGiamCT14 SoThueTNCNConPhaiNopCT15 SoThueTNCNMienCT16 SoThueTNCNCPNMienCT17")}<SoThueTNCNThuaCT18>${a.c18}</SoThueTNCNThuaCT18></Muc_I><Muc_II><ChiTietMucII><HoatDongBDS /></ChiTietMucII>${zeros("SoThueTNCNGiamCT20 SoThueTNCNThuaCT21")}</Muc_II></KhaiThueGTGTTNCN><KKhaiThueTTDB><TongCongCT23>${zeros("tongCT23_1 tongCT23_2")}</TongCongCT23>${zeros("soThueMienCT24 soThueConPhaiNopCT25")}</KKhaiThueTTDB><KKhaiTaiNguyen><ThueTaiNguyen>${zeros("tongCongCT27 soThueMienCT28 soThueConPhaiNopCT29")}</ThueTaiNguyen><ThueBVMT>${zeros("tongCongCT31 soThueMienCT32 soThueConPhaiNopCT33")}</ThueBVMT><PhiBVMT>${zeros("tongCongCT35 soThueMienCT36 soThueConPhaiNopCT37")}</PhiBVMT></KKhaiTaiNguyen><HoTroThongTinNopThue>${zeros("tongTienCT46")}</HoTroThongTinNopThue><XuLyNopThua><HoanTra>${zeros("ct49_soTienDNH ct49_1_ThueGTGT ct49_2_ThueTNCN ct49_3_ThueTNCN ct49_4_TongCong")}<HinhThucHoanTra><chuyenKhoan>true</chuyenKhoan><tenChuTaiKhoan />${nil("soTaiKhoan maNganHang tenNganHang")}</HinhThucHoanTra></HoanTra><BuTruKySau>${zeros("ct50_1_ThueGTGT ct50_2_ThueTNCN ct50_3_ThueTNCN ct50_4_TongCong")}</BuTruKySau><DeNghiBuTru><BangBuTru>${zeros("tong_ct62 tong_ct63 tong_ct64")}</BangBuTru></DeNghiBuTru></XuLyNopThua></CTieuTKhaiChinh></HSoKhaiThue><CKyDTu /></HSoThueDTu>
`;
}
