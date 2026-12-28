package tests

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	netmail "net/mail"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func obj(v any) map[string]any { return v.(map[string]any) }

// word trả về nội dung chữ của file Word.
func (e *env) word(path string) string {
	e.Helper()
	code, out := e.do("GET", path, nil)
	raw, _ := out["raw"].([]byte)
	if code != 200 {
		e.Fatal(path, code, out)
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		e.Fatal(err)
	}
	f, err := z.Open("word/document.xml")
	if err != nil {
		e.Fatal(err)
	}
	data, _ := io.ReadAll(f)
	return string(data)
}

func (e *env) upload(path string, data []byte, kind ...string) (int, map[string]any) {
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	_ = w.WriteField("kind", strings.Join(kind, ""))
	f, _ := w.CreateFormFile("file", "a")
	_, _ = f.Write(data)
	_ = w.Close()
	req, _ := http.NewRequest("POST", "/api/v1"+path, &b)
	req.Header.Set("Content-Type", w.FormDataContentType())
	req.Header.Set(middleware.CSRFHeader, "1")
	return e.send(req)
}

func picture(w, h int) []byte {
	var b bytes.Buffer
	_ = png.Encode(&b, image.NewRGBA(image.Rect(0, 0, w, h)))
	return b.Bytes()
}

func TestContract(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P201", "LONG_TERM", d, d.AddMonths(6), map[string]any{"monthly_price": 8_000_000, "deposit_required": 8_000_000, "fees": []any{map[string]any{"name": "Gửi xe", "amount": 100_000, "quantity": 2}}})
	short := e.book("P101", "SHORT_TERM", d, d.Add(2), nil)
	e.expect(400, "INVALID", "GET", path("/papers/contract?id=%d", short), nil)

	p := obj(e.must("GET", path("/papers/contract?id=%d", id), nil))
	if miss := fmt.Sprint(p["missing"]); !strings.Contains(miss, "Bên cho thuê chưa có họ tên, số CCCD, ngày cấp, nơi cấp, địa chỉ") || !strings.Contains(miss, "Khách P201 chưa có ngày cấp, nơi cấp, địa chỉ thường trú") {
		t.Fatal("phải báo còn thiếu gì:", miss)
	}
	own := map[string]any{"owner_name": "Chủ Nhà Mẫu", "owner_id_number": "001 090 000011", "owner_id_issued_on": "2021-05-06", "owner_id_issued_by": "Cục CSQLHC", "owner_address": "Hà Nội", "terms_vi": "Không nuôi thú", "terms_en": "No pets", "version": 1}
	e.must("PUT", "/contract-settings", own)
	e.expect(409, "STALE", "PUT", "/contract-settings", own)
	if got := obj(e.must("GET", "/contract-settings", nil)); got["owner_id_number"] != "001090000011" {
		t.Fatal(got)
	}
	if n := scalar[int](e, "SELECT count(*) FROM contract_settings WHERE position('001090000011'::bytea IN owner_id_enc) > 0"); n != 0 {
		t.Fatal("số CCCD của chủ nhà phải mã hóa")
	}
	if n := scalar[int](e, "SELECT count(*) FROM audit_logs WHERE summary LIKE '%001090000011%'"); n != 0 {
		t.Fatal("nhật ký lộ số CCCD")
	}
	text := fmt.Sprint(e.must("GET", path("/papers/contract?id=%d&sign=2027-02-03", id), nil))
	word := e.word(path("/papers/contract/word?id=%d&sign=2027-02-03&name=BK1", id))
	for _, want := range []string{"Chủ Nhà Mẫu", "001090000011, 06/05/2021, Cục CSQLHC", "001090000099", "Không nuôi thú", "No pets", "Gửi xe × 2 200.000 ₫", "8.000.000 ₫ mỗi tháng (Tám triệu đồng)", "ngày 03/02/2027", "3 February 2027"} {
		if !strings.Contains(text, want) || !strings.Contains(word, want) {
			t.Fatal("trang in và file Word phải cùng có:", want)
		}
	}
	if n := scalar[int](e, "SELECT count(*) FROM audit_logs WHERE action = 'EXPORT' AND summary LIKE 'Tải file Word hợp đồng%'"); n != 1 {
		t.Fatal("tải hợp đồng phải ghi nhật ký")
	}
	e.login("nguoixem", "VIEWER")
	for _, u := range []string{path("/papers/contract?id=%d", id), path("/papers/contract/word?id=%d", id), "/contract-settings", path("/bookings/%d/confirmation", id), path("/papers/deposit?id=%d", id)} {
		e.expect(403, "FORBIDDEN", "GET", u, nil)
	}
}

func TestRenewal(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	out := d.AddMonths(3)
	id := e.book("P201", "LONG_TERM", d, out, map[string]any{"monthly_price": 8_000_000, "deposit_required": 8_000_000})
	options, create := path("/bookings/%d/renewals", id), path("/bookings/%d/renewals", id)
	e.expect(400, "INVALID", "GET", options, nil) // chưa nhận phòng
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"electric": 100, "water": 10, "deposit": map[string]any{"amount": 8_000_000, "method": "CASH"}, "confirm": true})

	o := obj(e.must("GET", options, nil))
	months := o["price_months"].([]any)
	from := months[len(months)-1]
	body := map[string]any{"check_out": out.AddMonths(6), "price": 8_500_000, "price_from": from, "deposit": 8_000_000, "sign_date": d, "version": o["version"]}
	with := func(k string, v any) map[string]any {
		x := map[string]any{}
		for a, b := range body {
			x[a] = b
		}
		x[k] = v
		return x
	}
	e.expect(400, "INVALID", "POST", create, with("check_out", out))
	e.expect(400, "INVALID", "POST", create, with("deposit", 7_000_000))
	e.expect(400, "INVALID", "POST", create, with("price_from", d.MonthStart()))
	e.expect(409, "STALE", "POST", create, with("version", 99))
	e.expect(409, "CONFIRM", "POST", create, with("deposit", 8_200_000)) // tăng cọc mà vẫn dưới 1 tháng
	first := int64(e.must("POST", create, body).(float64))

	b := obj(e.must("GET", path("/bookings/%d", id), nil))
	if b["check_out"] != string(out.AddMonths(6)) || b["monthly_price"] != float64(8_500_000) || len(b["renewals"].([]any)) != 1 || len(b["changes"].([]any)) != 2 {
		t.Fatal("gia hạn chưa đổi đặt phòng:", b["check_out"], b["monthly_price"], b["changes"])
	}
	// Hợp đồng gốc giữ thỏa thuận ban đầu, phần đổi nằm ở phụ lục.
	if c := e.word(path("/papers/contract/word?id=%d", id)); !strings.Contains(c, "8.000.000 ₫ mỗi tháng") || strings.Contains(c, "8.500.000") || !strings.Contains(c, out.VN()) {
		t.Fatal("hợp đồng gốc bị đổi theo phụ lục")
	}
	if a := e.word(path("/papers/addendum/word?id=%d", first)); !strings.Contains(a, "/PL01") || !strings.Contains(a, "tiền thuê là 8.500.000 ₫") || !strings.Contains(a, out.AddMonths(6).VN()) {
		t.Fatal("phụ lục thiếu nội dung")
	}

	if code, _ := e.upload(path("/renewals/%d/files", first), []byte("chữ thường")); code != 400 {
		t.Fatal("chỉ nhận PDF hoặc ảnh:", code)
	}
	for range 2 { // tải lần hai thay bản cũ
		if code, x := e.upload(path("/renewals/%d/files", first), []byte("%PDF-1.4 mẫu")); code != 200 {
			t.Fatal(code, x)
		}
	}
	if n := scalar[int](e, "SELECT count(*) FROM files WHERE kind = 'ADDENDUM'"); n != 1 {
		t.Fatal("bản đã ký cũ phải được thay:", n)
	}
	e.must("GET", "/files/"+scalar[string](e, "SELECT signed_file_id::text FROM booking_renewals"), nil)

	body["version"], body["check_out"], body["price"] = obj(e.must("GET", options, nil))["version"], out.AddMonths(12), 8_500_000
	second := int64(e.must("POST", create, body).(float64))
	e.expect(400, "INVALID", "POST", path("/renewals/%d/cancel", first), nil) // không phải bản mới nhất
	e.must("POST", path("/renewals/%d/cancel", second), nil)
	e.expect(400, "INVALID", "POST", path("/renewals/%d/cancel", second), nil)
	if code, _ := e.upload(path("/renewals/%d/files", second), []byte("%PDF-1.4")); code != 400 {
		t.Fatal("phụ lục đã hủy không nhận bản ký")
	}
	// Đã lập phiếu theo giá mới thì phải hủy phiếu trước.
	e.sql("INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date) VALUES ('X1', $1, 'MONTHLY', 'x', $2, $2::date + 28, 1, $2)", id, from)
	e.sql("INSERT INTO invoice_items (invoice_id, type, description, unit_price, amount) SELECT id, 'ROOM', 'Tiền phòng tháng ' || to_char(period_start, 'MM/YYYY'), 1, 1 FROM invoices WHERE number = 'X1'")
	e.expect(400, "INVALID", "POST", path("/renewals/%d/cancel", first), nil)
	e.sql("UPDATE invoices SET status = 'VOID' WHERE number = 'X1'")
	e.must("POST", path("/renewals/%d/cancel", first), nil)
	b = obj(e.must("GET", path("/bookings/%d", id), nil))
	if b["check_out"] != string(out) || b["monthly_price"] != float64(8_000_000) || b["deposit_required"] != float64(8_000_000) {
		t.Fatal("hủy phụ lục phải trả về như cũ:", b["check_out"], b["monthly_price"])
	}
}

// Phiếu tháng tính đúng giá theo phụ lục và bù phần ở thêm của tháng đã lập phiếu theo ngày trả cũ.
func TestMonthlyAfterRenewal(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	id := e.book("P201", "LONG_TERM", day.Today(), day.Today().AddMonths(6), map[string]any{"monthly_price": 8_000_000, "deposit_required": 0, "confirm": true})
	e.sql("UPDATE bookings SET status = 'CHECKED_IN', check_in = '2025-01-01', check_out = '2025-03-10' WHERE id = $1", id)
	e.sql("INSERT INTO meter_readings (room_id, booking_id, read_date, kind, electric, water) SELECT room_id, id, '2025-01-01', 'MOVE_IN', 100, 10 FROM bookings WHERE id = $1", id)
	bill := func(month string, electric int) (total int64) {
		t.Helper()
		e.must("POST", "/monthly", map[string]any{"month": month, "due_date": month, "readings": []any{map[string]any{"booking_id": id, "electric": electric, "water": 10}}})
		return scalar[int64](e, "SELECT i.amount FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id WHERE v.booking_id = $1 AND v.period_start = $2::text::date AND i.description LIKE 'Tiền phòng tháng%'", id, month)
	}
	if got := bill("2025-03-01", 100); got != 4_000_000 {
		t.Fatal("tháng 3 ở 9 đêm phải là 50%:", got)
	}
	e.sql("INSERT INTO booking_renewals (booking_id, number, sign_date, room_number, old_check_out, new_check_out, old_price, new_price, price_from, old_deposit, new_deposit) VALUES ($1, 1, '2025-03-05', 'P201', '2025-03-10', '2025-09-10', 8000000, 9000000, '2025-05-01', 0, 0)", id)
	e.sql("UPDATE bookings SET check_out = '2025-09-10', monthly_price = 9000000 WHERE id = $1", id)
	if got := bill("2025-04-01", 100); got != 8_000_000 {
		t.Fatal("tháng 4 vẫn giá cũ:", got)
	}
	if got := scalar[int64](e, "SELECT i.amount FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id WHERE v.booking_id = $1 AND i.description = 'Tiền phòng ở thêm tháng 03/2025 (31 đêm, 100%)'", id); got != 4_000_000 {
		t.Fatal("phần ở thêm tháng 3:", got)
	}
	if got := bill("2025-05-01", 100); got != 9_000_000 {
		t.Fatal("tháng 5 phải theo giá mới:", got)
	}
	if n := scalar[int](e, "SELECT count(*) FROM invoice_items WHERE description LIKE 'Tiền phòng ở thêm%'"); n != 1 {
		t.Fatal("phần ở thêm chỉ tính một lần:", n)
	}
}

func TestConfirmSlip(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	guest := foreigner("Anna Muller", "C01X9", d.Add(60))
	guest["guest"].(map[string]any)["email"] = "anna@example.com"
	id := e.book("P301", "SHORT_TERM", d.Add(3), d.Add(6), guest)
	url := path("/bookings/%d/confirmation", id)
	x := obj(e.must("GET", url, nil))
	text := x["text"].(string)
	if !strings.HasPrefix(text, "BOOKING CONFIRMATION") || !strings.Contains(text, "Dear Anna Muller") || !strings.Contains(text, "XÁC NHẬN ĐẶT PHÒNG") || strings.Contains(fmt.Sprint(x), "C01X9") {
		t.Fatal("khách nước ngoài: tiếng Anh trước, không có số giấy tờ:", text)
	}
	sums := x["sums"].([]any)
	if total := scalar[int64](e, "SELECT total FROM invoices WHERE booking_id = $1", id); obj(sums[0])["amount"] != float64(total) || obj(sums[2])["amount"] != float64(total) {
		t.Fatal("tiền trên phiếu phải khớp hóa đơn:", sums)
	}
	if !strings.Contains(fmt.Sprint(x["missing"]), "chính sách hủy") {
		t.Fatal(x["missing"])
	}
	e.expect(400, "INVALID", "PUT", "/confirm-settings", map[string]any{"greeting_vi": "Chào {so_giay_to}", "version": 1})
	e.must("PUT", "/confirm-settings", map[string]any{"title_en": "Your stay at {co_so}", "cancel_vi": "Báo trước 3 ngày", "cancel_en": "Tell us 3 days before", "version": 1})

	// Logo và ảnh bìa không lẫn vào trang giới thiệu.
	before := len(obj(e.must("GET", "/public/property", nil))["photos"].([]any))
	for slot, size := range map[string][2]int{"LOGO": {400, 120}, "SLIP_COVER": {1200, 800}} {
		if code, out := e.upload("/site-photos/"+slot, picture(size[0], size[1])); code != 200 {
			t.Fatal(slot, code, out)
		}
	}
	pub := obj(e.must("GET", "/public/property", nil))
	if len(pub["photos"].([]any)) != before || pub["logo_id"] == "" {
		t.Fatal("logo, ảnh bìa lẫn vào ảnh trang giới thiệu:", pub["photos"], pub["logo_id"])
	}

	send := path("/bookings/%d/confirmation/email", id)
	e.expect(400, "INVALID", "POST", send, map[string]any{}) // chưa cấu hình email
	e.Config.Email = config.Email{SMTP: "x", User: "x@example.com", Password: "x"}
	var raw []byte
	fail := true
	e.Service.SetMailer(func(_ context.Context, _ config.Email, _ string, to []string, m mail.Mail) (err error) {
		if fail {
			return fmt.Errorf("mất mạng")
		}
		raw, err = mail.Build(netmail.Address{Address: "x@example.com"}, to, m)
		return
	})
	if info := obj(e.must("GET", send, nil)); fmt.Sprint(info["langs"]) != "[vi en]" || info["lang"] != "en" {
		t.Fatal(info)
	}
	e.expect(400, "INVALID", "POST", send, map[string]any{})
	if n := scalar[int](e, "SELECT count(*) FROM bookings WHERE confirm_sent_at IS NOT NULL"); n != 0 {
		t.Fatal("gửi lỗi mà vẫn đánh dấu đã gửi")
	}
	fail = false
	e.must("POST", send, map[string]any{})
	if got := string(raw); !strings.Contains(got, "logo") || !strings.Contains(got, "banner") || !strings.Contains(got, "anna@example.com") || strings.Contains(got, "C01X9") {
		t.Fatal("thư thiếu ảnh hoặc lộ số giấy tờ")
	}
	x = obj(e.must("GET", url, nil))
	if x["sent_via"] != "EMAIL" || x["sent_by"] == "" || obj(x["title"])["en"] == "Booking confirmation" || !strings.Contains(x["text"].(string), "Tell us 3 days before") {
		t.Fatal(x["sent_via"], x["sent_by"], x["title"])
	}
	e.must("POST", path("/bookings/%d/confirmation/sent", id), nil)
	if v := scalar[string](e, "SELECT confirm_sent_via FROM bookings WHERE id = $1", id); v != "HAND" {
		t.Fatal(v)
	}
	e.must("POST", path("/bookings/%d/cancel", id), map[string]any{"reason": "khách đổi ý"})
	e.expect(400, "INVALID", "GET", url, nil)
	e.expect(400, "INVALID", "POST", send, map[string]any{})
}

func TestDepositSlipAndMessages(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P201", "LONG_TERM", d, d.AddMonths(1), map[string]any{"monthly_price": 8_000_000, "deposit_required": 8_000_000})
	slip := path("/papers/deposit?id=%d", id)
	if x := obj(e.must("GET", slip, nil)); x["qr"] != "" || x["amount"] != float64(8_000_000) {
		t.Fatal("chưa có tài khoản thì không có mã QR:", x)
	}
	e.sql("UPDATE settings SET bank_bin = '970436', bank_account_no = '0123456789', bank_account_name = 'NGUYEN VAN MAU'")
	x := obj(e.must("GET", slip+"&amount=3000000", nil))
	if qr := x["qr"].(string); !strings.Contains(qr, "54073000000") || !strings.Contains(qr, fmt.Sprint("COC ", x["code"])) || x["left"] != float64(5_000_000) {
		t.Fatal("mã QR phải đúng số tiền và nội dung:", x)
	}
	e.expect(400, "INVALID", "GET", slip+"&amount=9000000", nil)

	names := func() string {
		var out []string
		for _, m := range items(e.must("GET", path("/bookings/%d/messages", id), nil)) {
			if m["needed"] == true {
				out = append(out, m["used_for"].(string))
			}
		}
		return strings.Join(out, " ")
	}
	if got := names(); got != "ARRIVAL ARRIVAL" {
		t.Fatal("chưa tới: cần tin nhận phòng:", got)
	}
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"electric": 1, "water": 1, "deposit": map[string]any{"amount": 8_000_000, "method": "CASH"}, "confirm": true})
	e.sql("UPDATE bookings SET check_out = $2 WHERE id = $1", id, d.Add(20))
	if got := names(); got != "PAYMENT RENEWAL" {
		t.Fatal("còn nợ và sắp hết hạn:", got)
	}
	m := items(e.must("GET", path("/bookings/%d/messages", id), nil))[0]
	number := scalar[string](e, "SELECT number FROM invoices WHERE booking_id = $1", id)
	if vi, en := m["vi"].(string), m["en"].(string); !strings.Contains(vi, "Nội dung: "+number) || !strings.Contains(vi, "0123456789") || !strings.Contains(en, "Transfer note: "+number) || !strings.Contains(en, "VND") || len(m["missing"].([]any)) != 0 {
		t.Fatal(vi, en, m["missing"])
	}
	e.expect(400, "INVALID", "GET", slip, nil) // đã nộp đủ cọc
}
