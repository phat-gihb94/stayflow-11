package tax

import (
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func same(t *testing.T, name string, got, want any) {
	t.Helper()
	if g, w := fmt.Sprint(got), fmt.Sprint(want); g != w {
		t.Errorf("%s: được %s, cần %s", name, g, w)
	}
}

func TestPeriods(t *testing.T) {
	same(t, "kỳ khai", [][]string{Periods(2026, ""), Periods(2026, "2025-03-01"), Periods(2026, "2026-03-01"), Periods(2026, "2026-07-01")}, "[[Y] [Y] [H1 H2] [H2]]")
	// 31/01/2027 là Chủ nhật, 31/07/2027 là thứ Bảy.
	same(t, "hạn nộp", []day.Day{Deadline(2026, Year), Deadline(2026, FirstHalf), Deadline(2027, FirstHalf)}, "[2027-02-01 2026-07-31 2027-08-02]")
	for _, c := range [][3]string{{"2027-01-20", "2026-09-01", "2026 H2"}, {"2026-07-15", "2026-02-01", "2026 H1"}, {"2026-08-15", "2026-02-01", "2026 H2"}, {"2027-03-01", "2026-02-01", "2027 Y"}} {
		year, period := DefaultPeriod(day.Day(c[0]), day.Day(c[1]))
		same(t, "kỳ mặc định ngày "+c[0], fmt.Sprint(year, " ", period), c[2])
	}
}

// Đúng 1 tỷ vẫn không phải nộp; mức chọn cách tính lên 10 tỷ từ 2027.
func TestGroups(t *testing.T) {
	var got []int
	for _, r := range []int64{billion, billion + 1, 3 * billion, 5 * billion, 60 * billion} {
		got = append(got, GroupOf(2026, billion, r))
	}
	same(t, "nhóm 2026", got, "[1 2 2 3 4]")
	same(t, "nhóm 2027", GroupOf(2027, billion, 5*billion), 2)
	same(t, "tên nhóm", Groups(2026, 1_500_000_000)[1].Range, "Trên 1.5 tỷ đến 3 tỷ")
}

func TestEstimate(t *testing.T) {
	at := EstimateYear(2026, billion, Amounts{Lodging: billion}, 0)
	if at.Over || at.Separate.Total != 0 || at.OnProfit != nil {
		t.Errorf("đúng ngưỡng mà vẫn tính thuế: %+v", at)
	}
	over := EstimateYear(2026, billion, Amounts{Lodging: 1_500_000_000}, 700_000_000)
	if !over.Over || over.Separate != (Due{75_000_000, 7_000_000, 82_000_000}) || *over.OnProfit != (OnProfit{0.15, 700_000_000, 84_000_000, false}) {
		t.Errorf("vượt ngưỡng: %+v %+v", over, over.OnProfit)
	}
	same(t, "2028 hết giảm 30%", EstimateYear(2028, billion, Amounts{Lodging: 1_500_000_000}, 0).Separate.PIT, 10_000_000)
	// Lưu trú và cho thuê: tính cả hai cách hiểu, ngưỡng trừ vào phần thuế suất cao trước.
	both := EstimateYear(2028, billion, Amounts{Lodging: 800_000_000, Rental: 600_000_000}, 0)
	if both.Over || both.RentalOver || !both.Unclear || both.Separate.Total != 0 || both.Combined != (Due{70_000_000, 8_000_000, 78_000_000}) {
		t.Errorf("vừa lưu trú vừa cho thuê: %+v", both)
	}
	same(t, "hàng hóa", EstimateYear(2028, billion, Amounts{Lodging: billion, Goods: 100_000_000}, 0).Separate, Due{51_000_000, 500_000, 51_500_000})
}

func TestQuarters(t *testing.T) {
	var got []string
	for _, q := range QuartersDue(2026, billion, [4]int64{400_000_000, 500_000_000, 200_000_000, 0}) {
		got = append(got, fmt.Sprint(q.Quarter, " ", q.Deadline))
	}
	same(t, "quý phải khai", got, "[3 2026-11-02 4 2027-02-01]")
}

// Hộ từ 1 tỷ trở xuống: cột 2, 6, 7 bằng nhau, thuế 0, thuế kênh đã trừ là nộp thừa.
func TestSectionA(t *testing.T) {
	a := SectionA(Amounts{Lodging: 700, Goods: 100, PlatformSelf: 50, PlatformPaid: 150, Rental: 30}, 8, 3, false)
	same(t, "dòng 1", []any{a.Fixed[0].Code, a.Fixed[0].Cells[0]}, "[[08.1] 100]")
	same(t, "dòng 2", []any{a.Fixed[1].Code, a.Fixed[1].Cells[0]}, "[[08.2] 700]")
	same(t, "[13]", a.C13, "[1000 0 0 0 1000 1000 0 0 0 8 3 0 0 8 3]")
	same(t, "[18], [19]", []int64{a.C18, a.C19[0], SectionA(Amounts{Rental: 30}, 0, 0, true).C19[0]}, "[3 0 30]")
	zero := int64(0)
	same(t, "số sửa tay, 0 khác với để trống", Input{Goods: &zero}.Apply(Amounts{Lodging: 5, Goods: 9}), Amounts{Lodging: 5})
}

func TestCode(t *testing.T) {
	for v, want := range map[string]bool{"0123456789": true, "0123456789-001": true, "0123456789001": true, "012345678901": true, "": false, "12345": false, "01234567890": false} {
		same(t, "mã số thuế "+v, IsCode(v), want)
	}
}

// Đủ thẻ và đúng thứ tự như file mẫu của cổng thuế.
func TestXML(t *testing.T) {
	raw := string(XML(XMLData{Payer: Payer{TaxCode: "0123456789", Name: "HỘ KINH DOANH NHÀ <MẪU>", Address: "9 Đường Thử", WardCode: "10101001", WardName: "Phường Mẫu", ProvinceCode: "101", ProvinceName: "Thành phố Mẫu", OfficeCode: "10100", OfficeName: "Thuế Thành phố Mẫu", PlaceCode: "00001", PlaceName: "Nhà Mẫu"},
		Year: 2026, Period: SecondHalf, Day: "2027-01-05", Section: SectionA(Amounts{Lodging: 1_500_000}, 0, 0, false)}))
	var tags []string
	level := 0
	for d := xml.NewDecoder(strings.NewReader(raw)); ; {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		switch x := tok.(type) {
		case xml.StartElement:
			tags = append(tags, strings.Repeat("  ", level)+x.Name.Local)
			level++
		case xml.EndElement:
			level--
		}
	}
	sample, err := os.ReadFile("testdata/to-khai-01-tkn-cnkd.txt")
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Split(strings.TrimSpace(strings.ReplaceAll(string(sample), "\r", "")), "\n")
	if !slices.Equal(tags, want) {
		for i := range min(len(tags), len(want)) {
			if tags[i] != want[i] {
				t.Fatalf("thẻ thứ %d: được %q, mẫu ghi %q", i+1, tags[i], want[i])
			}
		}
		t.Fatalf("có %d thẻ, mẫu có %d", len(tags), len(want))
	}
	for _, s := range []string{
		"<loaiTKhai>C</loaiTKhai><soLan>0</soLan>",
		"<kyKKhai>2/2026</kyKKhai><kyKKhaiTuNgay>01/07/2026</kyKKhaiTuNgay><kyKKhaiDenNgay>31/12/2026</kyKKhaiDenNgay><kyKKhaiTuThang>07/2026</kyKKhaiTuThang><kyKKhaiDenThang>12/2026</kyKKhaiDenThang>",
		"<ngayLapTKhai>05/01/2027</ngayLapTKhai><nguoiKy /><ngayKy>2027-01-05</ngayKy>",
		"<tenNNT>HỘ KINH DOANH NHÀ &lt;MẪU&gt;</tenNNT>",
		"<hkd_DTduoi1ty>false</hkd_DTduoi1ty><hkd_moi_DTduoi1ty>true</hkd_moi_DTduoi1ty>",
		"<ct08_ma>[08.2]</ct08_ma><ct08_1_ma>02</ct08_1_ma>",
		"<ct08_2>1500000</ct08_2><ct08_3>0</ct08_3><ct08_4>0</ct08_4><ct08_5_soThue>0</ct08_5_soThue><ct08_6>1500000</ct08_6><ct08_7>1500000</ct08_7><ct08_8_soThue>0</ct08_8_soThue>",
		"<ct_13_1>1500000</ct_13_1>",
	} {
		if !strings.Contains(raw, s) {
			t.Error("thiếu", s)
		}
	}
	if again := string(XML(XMLData{Year: 2027, Period: Year, Amend: 2})); !strings.Contains(again, "<loaiTKhai>B</loaiTKhai><soLan>2</soLan>") || !strings.Contains(again, "<kyKKhai>2027</kyKKhai>") {
		t.Error("tờ khai bổ sung, cả năm ghi sai")
	}
}
