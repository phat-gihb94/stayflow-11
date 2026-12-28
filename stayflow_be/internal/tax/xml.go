package tax

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"strconv"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Payer là phần đầu tờ khai: người nộp thuế, cơ quan thuế và địa điểm kinh doanh.
type Payer struct {
	TaxCode, Name, Address, WardCode, WardName, ProvinceCode, ProvinceName, OfficeCode, OfficeName, PlaceCode, PlaceName string
}

type XMLData struct {
	Payer
	Year    int
	Period  string
	Amend   int32
	Day     day.Day // ngày lập
	Section Section
}

func esc(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s)) // ghi vào bộ nhớ, không có lỗi
	return b.String()
}

// columns: cột (5) và từ cột (8) trở đi là số thuế nên tên thẻ có đuôi _soThue.
func columns(prefix string, c Cells) string {
	var b strings.Builder
	for i, v := range c {
		tag := prefix + "_" + strconv.Itoa(i+2)
		if i+2 == 5 || i+2 >= 8 {
			tag += "_soThue"
		}
		fmt.Fprintf(&b, "<%s>%d</%s>", tag, v, tag)
	}
	return b.String()
}

func each(names, format string) string {
	var b strings.Builder
	for _, n := range strings.Fields(names) {
		b.WriteString(strings.ReplaceAll(format, "#", n))
	}
	return b.String()
}
func zeros(names string) string { return each(names, "<#>0</#>") }
func empty(names string) string { return each(names, `<# xsi:nil="true" />`) }

// XML là file tờ khai 01/TKN-CNKD theo cấu trúc cổng thuế (maTKhai 1270, phiên bản 2.9.8), chép từ một file mẫu
// chỉ có doanh thu tại địa điểm cố định. Mục II (cho thuê bất động sản) không có trong file mẫu nên không ghi ở đây;
// service chặn tải khi cần khai mục này.
func XML(d XMLData) []byte {
	r := RangeOf(d.Year, d.Period)
	last, isNew := r.To.Add(-1), d.Period != Year
	kind := "C"
	if d.Amend > 0 {
		kind = "B"
	}
	period := map[string]string{Year: "", FirstHalf: "1/", SecondHalf: "2/"}[d.Period] + strconv.Itoa(d.Year)
	lines, total := "", ""
	for _, l := range d.Section.Fixed {
		lines += "<CTietDoanhThu><ct08_ma>" + l.Code + "</ct08_ma><ct08_1_ma>" + l.Group + "</ct08_1_ma><ct08_1_ten>" + l.Name + "</ct08_1_ten>" + columns("ct08", l.Cells) + "</CTietDoanhThu>"
	}
	for i, v := range d.Section.C13 {
		total += fmt.Sprintf("<ct_13_%d>%d</ct_13_%d>", i+1, v, i+1)
	}
	return fmt.Appendf(nil, form,
		kind, d.Amend, period, r.From.VN(), last.VN(), r.From.VN()[3:], last.VN()[3:], esc(d.OfficeCode), esc(d.OfficeName), d.Day.VN(), string(d.Day), esc(d.TaxCode), esc(d.Name), esc(d.Address), esc(d.WardName), esc(d.WardCode), esc(d.ProvinceCode), esc(d.ProvinceName), !isNew, isNew, empty("ct6_ten ct6_1_ma ct6_2_so ct6_2_ngay"), esc(d.PlaceCode), esc(d.PlaceCode+" - "+d.PlaceName), columns("tong_ct08", d.Section.C08), lines, columns("tong_ct09", d.Section.C09), columns("tong_ct12", d.Section.C12), total, zeros("SoThueTNCNGiamCT14 SoThueTNCNConPhaiNopCT15 SoThueTNCNMienCT16 SoThueTNCNCPNMienCT17"), d.Section.C18, zeros("SoThueTNCNGiamCT20 SoThueTNCNThuaCT21"), zeros("tongCT23_1 tongCT23_2"), zeros("soThueMienCT24 soThueConPhaiNopCT25"), zeros("tongCongCT27 soThueMienCT28 soThueConPhaiNopCT29"), zeros("tongCongCT31 soThueMienCT32 soThueConPhaiNopCT33"), zeros("tongCongCT35 soThueMienCT36 soThueConPhaiNopCT37"), zeros("tongTienCT46"), zeros("ct49_soTienDNH ct49_1_ThueGTGT ct49_2_ThueTNCN ct49_3_ThueTNCN ct49_4_TongCong"), empty("soTaiKhoan maNganHang tenNganHang"), zeros("ct50_1_ThueGTGT ct50_2_ThueTNCN ct50_3_ThueTNCN ct50_4_TongCong"), zeros("tong_ct62 tong_ct63 tong_ct64"))
}

const form = `<?xml version="1.0" encoding="utf-8"?>
<HSoThueDTu xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue"><HSoKhaiThue><TTinChung><TTinDVu><maDVu>StayFlow</maDVu><tenDVu>StayFlow</tenDVu><pbanDVu>1.0.0</pbanDVu><ttinNhaCCapDVu>StayFlow</ttinNhaCCapDVu></TTinDVu><TTinTKhaiThue><TKhaiThue><maTKhai>1270</maTKhai><tenTKhai>Thông báo doanh thu/Tờ khai thuế năm (TT89/2026)</tenTKhai><moTaBMau>01/TKN-CNKD</moTaBMau><pbanTKhaiXML>2.9.8</pbanTKhaiXML><loaiTKhai>%v</loaiTKhai><soLan>%v</soLan><KyKKhaiThue><kieuKy>N</kieuKy><kyKKhai>%v</kyKKhai><kyKKhaiTuNgay>%v</kyKKhaiTuNgay><kyKKhaiDenNgay>%v</kyKKhaiDenNgay><kyKKhaiTuThang>%v</kyKKhaiTuThang><kyKKhaiDenThang>%v</kyKKhaiDenThang></KyKKhaiThue><maCQTNoiNop>%v</maCQTNoiNop><tenCQTNoiNop>%v</tenCQTNoiNop><ngayLapTKhai>%v</ngayLapTKhai><nguoiKy /><ngayKy>%v</ngayKy><nganhNgheKD /></TKhaiThue><NNT><mst>%v</mst><tenNNT>%v</tenNNT><dchiNNT>%v</dchiNNT><tenXaNNT>%v</tenXaNNT><maXaNNT>%v</maXaNNT><maHuyenNNT /><tenHuyenNNT /><maTinhNNT>%v</maTinhNNT><tenTinhNNT>%v</tenTinhNNT><dthoaiNNT /><faxNNT /><emailNNT /></NNT></TTinTKhaiThue></TTinChung><CTieuTKhaiChinh><mst_cu /><Header><hkd_DTduoi1ty>%v</hkd_DTduoi1ty><hkd_moi_DTduoi1ty>%v</hkd_moi_DTduoi1ty><hkd_PP_ThueSuat>false</hkd_PP_ThueSuat><canhan_XSBHDC>false</canhan_XSBHDC><dieuChinhBoSung>false</dieuChinhBoSung><danhSachToKhaiDieuChinh /><giamThue>false</giamThue><ToChucCNNopThueThay>%v</ToChucCNNopThueThay><loaiToKhai>01</loaiToKhai></Header><KhaiThueGTGTTNCN><truSoChinh>true</truSoChinh><mst_diaDiemKD /><ma_diaDiemKD>%v</ma_diaDiemKD><ten_diaDiemKD>%v</ten_diaDiemKD><Muc_I><ChiTietMucI><KinhDoanhDiaDiemCoDinh>%v%v</KinhDoanhDiaDiemCoDinh><KinhDoanhTMDT>%v</KinhDoanhTMDT><HoatDongXSBHDC /><HoatDongMoiGioi /><HoatDongHopTacKD>%v</HoatDongHopTacKD></ChiTietMucI><TongCongCT13>%v</TongCongCT13>%v<SoThueTNCNThuaCT18>%v</SoThueTNCNThuaCT18></Muc_I><Muc_II><ChiTietMucII><HoatDongBDS /></ChiTietMucII>%v</Muc_II></KhaiThueGTGTTNCN><KKhaiThueTTDB><TongCongCT23>%v</TongCongCT23>%v</KKhaiThueTTDB><KKhaiTaiNguyen><ThueTaiNguyen>%v</ThueTaiNguyen><ThueBVMT>%v</ThueBVMT><PhiBVMT>%v</PhiBVMT></KKhaiTaiNguyen><HoTroThongTinNopThue>%v</HoTroThongTinNopThue><XuLyNopThua><HoanTra>%v<HinhThucHoanTra><chuyenKhoan>true</chuyenKhoan><tenChuTaiKhoan />%v</HinhThucHoanTra></HoanTra><BuTruKySau>%v</BuTruKySau><DeNghiBuTru><BangBuTru>%v</BangBuTru></DeNghiBuTru></XuLyNopThua></CTieuTKhaiChinh></HSoKhaiThue><CKyDTu /></HSoThueDTu>
`
