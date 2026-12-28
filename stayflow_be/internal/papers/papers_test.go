package papers

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestWords(t *testing.T) {
	for n, want := range map[int64]string{0: "Không đồng", 5: "Năm đồng", 21_000: "Hai mươi mốt nghìn đồng", 8_000_000: "Tám triệu đồng", 1_500_000: "Một triệu năm trăm nghìn đồng", 10_005_000: "Mười triệu không trăm linh năm nghìn đồng", 2_000_000_015: "Hai tỷ không trăm mười lăm đồng"} {
		if got := Words(n); got != want {
			t.Errorf("%d: %q, cần %q", n, got, want)
		}
	}
}

func text(p Paper) string {
	var b strings.Builder
	for _, c := range p.Clauses {
		b.WriteString(c.Title.Vi + "\n")
		for _, i := range c.Items {
			b.WriteString(i.Vi + "\n" + i.En + "\n")
		}
	}
	return b.String()
}

func TestContract(t *testing.T) {
	c := Contract{Code: "BK00001", Sign: "2027-01-05", NoticeDays: 30, RefundDays: 7, DueDay: 5, Tenant: Person{Name: "A & B <Test>", Nation: Bi{"Hàn Quốc", "South Korea"}, IDLabel: Bi{"Hộ chiếu", "Passport"}},
		Room: "P201", RoomType: "Studio", Floor: 2, AreaM2: 25, MaxGuests: 2, From: "2027-01-10", To: "2027-07-10", CheckInTime: "14:00", CheckOutTime: "12:00", Price: 8_000_000, Deposit: 8_000_000,
		Tiers: []Tier{{7, 25}, {14, 50}, {21, 75}}, Fees: []Fee{{"Gửi xe", 100_000, 2}}, TermsVi: "Một\nHai", TermsEn: "One"}
	p := c.Paper()
	got := text(p)
	for _, want := range []string{"8.000.000 ₫ mỗi tháng (Tám triệu đồng)", "VND 8,000,000 per month", "từ 22 đêm tính 100%", "Gửi xe × 2 200.000 ₫", "diện tích 25 m²", "Bên A được giữ tiền cọc", "Thỏa thuận riêng", "Điện ………… ₫/kWh", "from 14:00", "trong 7 ngày"} {
		if !strings.Contains(strings.ToLower(got), strings.ToLower(want)) {
			t.Errorf("thiếu %q", want)
		}
	}
	if strings.Contains(got, "Nội quy") {
		t.Error("chưa có nội quy thì không có điều này")
	}
	if p.Parties[0].Rows[0].Value != "" {
		t.Error("chưa có bên cho thuê thì phải để trống")
	}
	c.Deposit = 0
	if got := text(c.Paper()); !strings.Contains(got, "không thu tiền cọc") || strings.Contains(got, "được giữ tiền cọc") {
		t.Error("không thu cọc mà vẫn nói tới giữ cọc")
	}

	raw, err := p.Docx()
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range z.File {
		r, _ := f.Open()
		data, _ := io.ReadAll(r)
		d := xml.NewDecoder(bytes.NewReader(data))
		for {
			if _, err := d.Token(); err == io.EOF {
				break
			} else if err != nil {
				t.Fatalf("%s hỏng: %v", f.Name, err)
			}
		}
		if f.Name == "word/document.xml" && (!bytes.Contains(data, []byte("A &amp; B &lt;Test&gt;")) || !bytes.Contains(data, []byte("Điều 1. Phòng cho thuê"))) {
			t.Error("file Word thiếu nội dung")
		}
	}
}

func TestAddendum(t *testing.T) {
	a := Addendum{Code: "BK00001", Number: 1, Sign: "2027-06-20", From: "2027-01-10", OldTo: "2027-07-10", NewTo: "2028-01-10", OldPrice: 8_000_000, NewPrice: 8_500_000, PriceFrom: day.Day("2027-08-01"), OldDeposit: 8_000_000, NewDeposit: 8_500_000}
	p := a.Paper()
	got := text(p)
	for _, want := range []string{"Từ tháng 08/2027, tiền thuê là 8.500.000 ₫", "From August 2027", "trả thêm 500.000 ₫ (Năm trăm nghìn đồng)", "hết vào ngày 10/07/2027", "to  on 10 January 2028"} {
		if !strings.Contains(got, want) {
			t.Errorf("thiếu %q trong\n%s", want, got)
		}
	}
	if p.Number != "BK00001/PL01" {
		t.Error(p.Number)
	}
	a.NewPrice, a.NewDeposit = a.OldPrice, a.OldDeposit
	if got := text(a.Paper()); !strings.Contains(got, "giữ nguyên 8.000.000 ₫ mỗi tháng") || !strings.Contains(got, "Tiền cọc giữ nguyên") {
		t.Error("giữ giá, giữ cọc phải ghi rõ")
	}
}
