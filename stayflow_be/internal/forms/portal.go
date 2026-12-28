package forms

import (
	_ "embed"
	"fmt"
	"regexp"
	"strings"

	"github.com/xuri/excelize/v2"
	"golang.org/x/text/language"
)

// File tải lên của cổng tbltkbtt.bocongan.gov.vn (nút "Danh sách mẫu"). Tên cột và danh mục chép từ bản mẫu mà
// Phòng Quản lý xuất nhập cảnh Công an Lâm Đồng dùng ở huongdankbtt.com, xem ngày 27/12/2026.
// Giữ nguyên cả dấu cách thừa và lỗi chính tả, vì cổng có thể so khớp từng chữ.

//go:embed portal_nations.txt
var nationsFile string

var (
	nations  = strings.Split(strings.TrimSpace(strings.ReplaceAll(nationsFile, "\r", "")), "\n")
	idTypes  = []string{"1 - Thẻ CCCD", "2 - Thẻ CMND", "3 - Giấy phép lái xe", "4 - Hộ chiếu", "5 - Giấy khai sinh", "6 - Thẻ BHYT", "7 - Thông báo số định danh cá nhân", "8 - Thẻ Căn Cước", "9 - Giấy Tờ Khác"}
	genders  = []string{"M - Nam", "F - Nữ"}
	reasons  = []string{"1 - Du lịch", "2 - Công tác", "3 - Học tập", "4 - Thăm viếng", "5 - Hội nghị", "6 - Thăm thân", "7 - Từ thiện", "8 - Tổ chức quốc tế", "9 - Kết hôn", "10 - Lãnh sự quán", "11 - Viện trợ", "12 - Đại sứ quán", "13 - Định cư", "14 - Tiếp thị", "15 - Báo chí, phóng viên", "16 - Thương mại", "17 - Gia hạn thị thực", "18 - Chữa bệnh", "19 - Lao động", "20 - Mục đích khác"}
	twelve   = regexp.MustCompile(`^\d{12}$`)
	oddCodes = map[string]string{"DEU": "D", "XKK": "RKS", "XKX": "RKS"} // mã của cổng khác mã trên hộ chiếu

	portalGender = map[string]string{"MALE": genders[0], "FEMALE": genders[1]}
	portalID     = map[string]string{"CCCD": idTypes[0], "PASSPORT": idTypes[3]}
)

const portalNote = "\r\n(*Lưu ý: Người khai báo chịu trách nhiệm trước pháp luật về các nội dung thông tin cung cấp)"

// PortalReasons là lý do cư trú chọn được trong app. Mục 20 bắt nhập thêm lý do bằng chữ nên không đưa ra.
var PortalReasons = reasons[:len(reasons)-1]

// PortalNation đổi "KR" thành "KOR - Korea (South)". Trả về rỗng khi cổng không có nước đó.
func PortalNation(country string) string {
	r, err := language.ParseRegion(country)
	if err != nil {
		return ""
	}
	code := r.ISO3()
	if odd, ok := oddCodes[code]; ok {
		code = odd
	}
	for _, n := range nations {
		if strings.HasPrefix(n, code+" - ") {
			return n
		}
	}
	return ""
}

// PortalGuest: ngày đã ở dạng DD/MM/YYYY, số giấy tờ không có dấu cách.
type PortalGuest struct {
	Name, Born, Gender, Nationality, IDType, IDNumber, Phone, Room, From, To, Left, PermitUntil string
	Reason                                                                                      int // số thứ tự trong PortalReasons, từ 1; chỉ dùng cho khách Việt Nam
}

// PortalProblems nêu những gì cổng không nhận, ngoài các ô còn thiếu.
func PortalProblems(gender, nationality, idType, idNumber string) []string {
	out := []string{}
	if gender != "" && portalGender[gender] == "" {
		out = append(out, "giới tính Nam hoặc Nữ, vì cổng không có mục Khác")
	}
	switch foreign := nationality != "VN"; {
	case foreign && idType != "PASSPORT":
		out = append(out, "hộ chiếu, vì cổng chỉ nhận số hộ chiếu")
	case !foreign && portalID[idType] == "":
		out = append(out, "CCCD hoặc hộ chiếu, vì đang ghi loại giấy tờ Khác")
	case idType == "CCCD" && idNumber != "" && !twelve.MatchString(idNumber):
		out = append(out, "số CCCD đủ 12 chữ số")
	}
	if PortalNation(nationality) == "" {
		out = append(out, "quốc tịch khác, vì cổng không có nước này trong danh mục")
	}
	return out
}

type portalSheet struct {
	name, title string
	rows        [][]string // dòng đầu là tên cột
}

// PortalFile tạo file đúng mẫu của cổng. Khách Việt Nam ở sheet đầu, từ dòng 5; khách nước ngoài ở sheet KBTT, từ dòng 4.
func PortalFile(vietnamese bool, guests []PortalGuest) ([]byte, error) {
	if vietnamese {
		return portalBook(vietnameseSheets(guests))
	}
	return portalBook(foreignSheets(guests))
}

func at(list []string, i int) string {
	if i < len(list) {
		return list[i]
	}
	return ""
}

func vietnameseSheets(guests []PortalGuest) []portalSheet {
	main := portalSheet{name: "DS_KHACH_VIET_NAM_LUU_TRU", title: "DANH SÁCH THÔNG BÁO LƯU TRÚ CHO CÔNG DÂN VIỆT NAM" + portalNote, rows: [][]string{
		{"STT", "HỌ TÊN (*)", "NGÀY SINH (*)", "GIỚI TÍNH (*)", "QUỐC TỊCH (*)", "LOẠI GIẤY TỜ (*)", "TÊN GIẤY TỜ", "SỐ GIẤY TỜ (*)", "SỐ ĐIỆN THOẠI", "NƠI CƯ TRÚ HIỆN NAY", "TỈNH/ THÀNH PHỐ ", "PHƯỜNG/ XÃ/ ĐẶC KHU ", "ĐỊA CHỈ CHI TIẾT", "NGÀY ĐẾN (*)", "NGÀY ĐI DỰ KIẾN (*)", "SỐ PHÒNG/ KHOA (*)", " LÝ DO CƯ TRÚ (*)", "NHẬP LÝ DO", "GHI CHÚ"},
		// Hai dòng hướng dẫn và ví dụ có sẵn trong mẫu, phải giữ để dữ liệu nằm đúng dòng.
		{"Mẫu dữ liệu", "<Họ và tên gồm chữ cái và ký tự>", "<Giá trị: dd/mm/yyyy>", "<Giá trị: F - Nữ, M - Nam>", "<Chọn Quốc tịch theo  Sheet [DANH_MUC]>", "<Chọn Loại Giấy Tờ theo  Sheet [DANH_MUC]>", "<Bắt buộc nhập với Giấy tờ khác >", "<Bắt buộc nhập: Số giấy tờ>", "<Không bắt buộc>", "<Chọn Nơi cư trú  Sheet [DANH_MUC]>", "<Chọn Tỉnh/Thành phố  Sheet [TINH_THANH]>", "<Chọn Phường/Xã/Đặc khu  Sheet [PHUONG_XA]>", "<Nhập thông tin địa chỉ chi tiết>", "<dd/MM/yyyy>", "<dd/MM/yyyy>", "< Nhập tên Phòng/Khoa>", "<Chọn Lý do cư trú theo  Sheet [DANH_MUC]>", "<Bắt buộc nhập với Lý do cư\r\ntrú là Mục đích khác >", ""},
		{"[EXAMPLE]", "[TEST] NGUYỄN QUANG MINH", "10/02/1999", "M - Nam", "VNM - Viet Nam", "1 - Thẻ CCCD", "", "034099009984", "03669541874", "1 - Thường trú", "101 - TP. Hà Nội", "101900565 - Xã Gia Lâm", "Ngõ 3/6A", "20/03/2026", "30/04/2026", "205A0", "3 - Học tập", "", ""},
	}}
	for i, g := range guests {
		main.rows = append(main.rows, []string{fmt.Sprint(i + 1), g.Name, g.Born, portalGender[g.Gender], PortalNation(g.Nationality), portalID[g.IDType], "", g.IDNumber, g.Phone, "", "", "", "", g.From, g.To, g.Room, at(PortalReasons, g.Reason-1), "", ""})
	}
	list := portalSheet{name: "DANH_MUC", rows: [][]string{{"LOẠI GIẤY TỜ", "NƠI CƯ TRÚ HIỆN NAY", "LÝ DO CƯ TRÚ", "GIỚI TÍNH", "QUỐC TỊCH"}}}
	for i, n := range nations {
		list.rows = append(list.rows, []string{at(idTypes, i), at([]string{"1 - Thường trú", "2 - Tạm trú", "3 - Khác"}, i), at(reasons, i), at(genders, i), n})
	}
	// Địa chỉ không bắt buộc và app để trống, nên hai danh mục này chỉ giữ tên cột.
	return []portalSheet{main,
		{name: "TINH_THANH", rows: [][]string{{"MATT", "TENTT", "DISPLAY"}}},
		{name: "PHUONG_XA", rows: [][]string{{"MA_PHUONG_XA", "TEN_PHUONG_XA", "MATT", "DISPLAY"}}}, list}
}

func foreignSheets(guests []PortalGuest) []portalSheet {
	main := portalSheet{name: "KBTT", title: "DANH SÁCH HỒ SƠ KBTT" + portalNote, rows: [][]string{
		{"STT", "HỌ TÊN ", "NGÀY SINH", "NGÀY SINH ĐÚNG ĐẾN", "GIỚI TÍNH", "MÃ QUỐC TỊCH", "SỐ HỘ CHIẾU", "SỐ PHÒNG", "NGÀY ĐẾN ", "THỜI GIAN DỰ KIẾN TẠM TRÚ TẠI CSLT", "NGÀY TRẢ PHÒNG", "THỜI HẠN ĐƯỢC PHÉP TẠM TRÚ TẠI VIỆT NAM"},
		{"1", "[TEST] SAMPLE", "01/01/1990", "D - Ngày", "F - Nữ", "VNM - Viet Nam", "[TEST] AVAD123", "P134", "20/10/2026", "22/10/2026", "22/10/2026", "30/10/2026"},
	}}
	for i, g := range guests {
		main.rows = append(main.rows, []string{fmt.Sprint(i + 1), g.Name, g.Born, "D - Ngày", portalGender[g.Gender], PortalNation(g.Nationality), g.IDNumber, g.Room, g.From, g.To, g.Left, g.PermitUntil})
	}
	lookup := portalSheet{name: "Lookup"}
	for i, n := range nations {
		lookup.rows = append(lookup.rows, []string{n, at([]string{genders[1], genders[0]}, i), at([]string{"D - Ngày", "M - Tháng", "Y - Năm"}, i)})
	}
	return []portalSheet{lookup, main}
}

// portalBook ghi mọi ô dạng chữ, để số 0 ở đầu số giấy tờ và số điện thoại còn nguyên.
func portalBook(sheets []portalSheet) ([]byte, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	text, e1 := f.NewStyle(&excelize.Style{NumFmt: 49})
	head, e2 := f.NewStyle(&excelize.Style{NumFmt: 49, Font: &excelize.Font{Bold: true}, Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true}})
	if e1 != nil || e2 != nil {
		return nil, fmt.Errorf("tạo kiểu ô: %v %v", e1, e2)
	}
	for i, s := range sheets {
		if i == 0 {
			if err := f.SetSheetName("Sheet1", s.name); err != nil {
				return nil, err
			}
		} else if _, err := f.NewSheet(s.name); err != nil {
			return nil, err
		}
		if err := s.write(f, text, head); err != nil {
			return nil, err
		}
	}
	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func (s portalSheet) write(f *excelize.File, text, head int) error {
	last, err := excelize.ColumnNumberToName(len(s.rows[0]))
	if err != nil {
		return err
	}
	if err := f.SetColStyle(s.name, "A:"+last, text); err != nil {
		return err
	}
	if err := f.SetColWidth(s.name, "A", last, 22); err != nil {
		return err
	}
	first := 1
	if s.title != "" {
		first = 2
		if err := f.SetCellStr(s.name, "A1", s.title); err != nil {
			return err
		}
		if err := f.MergeCell(s.name, "A1", last+"1"); err != nil {
			return err
		}
		if err := f.SetCellStyle(s.name, "A1", last+"1", head); err != nil {
			return err
		}
		if err := f.SetRowHeight(s.name, 1, 42); err != nil {
			return err
		}
	}
	for r, row := range s.rows {
		for c, v := range row {
			cell, err := excelize.CoordinatesToCellName(c+1, r+first)
			if err != nil {
				return err
			}
			if err := f.SetCellStr(s.name, cell, v); err != nil {
				return err
			}
			if err := f.SetCellStyle(s.name, cell, cell, text); err != nil {
				return err
			}
		}
	}
	if s.title != "" {
		return f.SetCellStyle(s.name, "A2", last+"2", head)
	}
	return nil
}
