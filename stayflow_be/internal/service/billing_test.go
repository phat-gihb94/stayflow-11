package service

import (
	"fmt"
	"testing"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

var tiers = []Tier{{7, 25}, {14, 50}, {21, 75}, {31, 100}}

func TestMonthCharge(t *testing.T) {
	for _, c := range []struct {
		in, out, month day.Day
		nights         int
		percent        int64
	}{
		{"2027-01-20", "2027-07-20", "2027-01-01", 12, 50}, {"2027-01-20", "2027-07-20", "2027-02-01", 28, 100}, {"2027-01-01", "2027-07-20", "2027-01-01", 31, 100},
		{"2027-01-25", "2027-07-20", "2027-01-01", 7, 25}, {"2027-01-24", "2027-07-20", "2027-01-01", 8, 50}, {"2027-01-18", "2027-07-20", "2027-01-01", 14, 50},
		{"2027-01-17", "2027-07-20", "2027-01-01", 15, 75}, {"2027-01-11", "2027-07-20", "2027-01-01", 21, 75}, {"2027-01-10", "2027-07-20", "2027-01-01", 22, 100},
		{"2027-01-20", "2027-07-20", "2027-07-01", 19, 75}, {"2027-01-20", "2027-07-01", "2027-07-01", 0, 0}, {"2028-02-01", "2028-03-01", "2028-02-01", 29, 100},
	} {
		n, p, amount := monthCharge(8_000_000, tiers, c.in, c.out, c.month)
		if n != c.nights || p != c.percent || amount != 80_000*c.percent {
			t.Errorf("%+v: được %d đêm, %d%%, %d", c, n, p, amount)
		}
	}
}

func TestUtilitySkipsMeterChange(t *testing.T) {
	e, w := int64(3500), int64(20000)
	list := []repo.MeterReading{{ID: 1, Kind: "MOVE_IN", Electric: 100, Water: 10}, {ID: 2, Kind: "OLD_END", Electric: 150, Water: 12}, {ID: 3, Kind: "NEW_START", Electric: 5000, Water: 0}, {ID: 4, Kind: "MONTHLY", Electric: 5010.5, Water: 1}}
	items, last, err := utilityItems(list, 0, &e, &w)
	if err != nil || *last != 4 || sum(items) != 50*3500+2*20000+36750+20000 {
		t.Fatalf("sai: %v %v %v", items, last, err)
	}
	if items, _, _ := utilityItems(list, 4, &e, &w); len(items) != 0 {
		t.Fatal("tính lại đoạn đã thu tiền")
	}
	if _, _, err := utilityItems(list, 0, nil, nil); err == nil {
		t.Fatal("chưa có đơn giá mà vẫn tính được")
	}
}

func TestNightPrices(t *testing.T) {
	room := repo.Room{DailyPrice: 500_000, WeekendPrice: 600_000}
	// 2027-01-01 là thứ Sáu
	got := nightPrices(room, []repo.RoomRate{{Date: "2027-01-02", Price: 900_000, Label: "Tết"}}, []int32{5, 6}, "2026-12-31", "2027-01-04")
	for i, want := range []int64{500_000, 600_000, 900_000, 500_000} {
		if got[i].Price != want {
			t.Errorf("%s: %d, cần %d", got[i].Date, got[i].Price, want)
		}
	}
}

func TestVND(t *testing.T) {
	for n, want := range map[int64]string{0: "0 ₫", 999: "999 ₫", 4_500_000: "4.500.000 ₫", -12_000: "-12.000 ₫"} {
		if vnd(n) != want {
			t.Errorf("%d → %s", n, vnd(n))
		}
	}
}

// Phụ lục đổi giá từ tháng 8, khách ở thêm sau khi phiếu tháng 7 đã lập theo số đêm cũ.
func TestRentAfterRenewal(t *testing.T) {
	price := int64(9_000_000)
	b := repo.Booking{CheckIn: "2027-01-10", CheckOut: "2028-07-10", MonthlyPrice: &price}
	now := time.Now()
	renewals := []repo.BookingRenewal{ // mới nhất đứng đầu
		{OldPrice: 9_000_000, NewPrice: 9_500_000, PriceFrom: "2028-08-01", CancelledAt: &now},
		{OldPrice: 8_500_000, NewPrice: 9_000_000, PriceFrom: "2028-02-01"},
		{OldPrice: 8_000_000, NewPrice: 8_500_000, PriceFrom: "2027-08-01"},
	}
	for month, want := range map[day.Day]int64{"2027-07-01": 8_000_000, "2027-07-31": 8_000_000, "2027-08-01": 8_500_000, "2028-01-15": 8_500_000, "2028-02-01": 9_000_000, "2028-09-01": 9_000_000} {
		if got := rentAt(b, renewals, month); got != want {
			t.Errorf("giá tháng %s: %d, cần %d", month, got, want)
		}
	}
	tiers := []Tier{{7, 25}, {14, 50}, {21, 75}}
	billed := []repo.BilledRentRow{{Description: "Tiền phòng tháng 06/2027", Amount: 8_000_000}, {Description: "Tiền phòng tháng 07/2027 (9 đêm, 50%)", Amount: 4_000_000}}
	more := extraRent(b, tiers, renewals, billed, "2027-08-01")
	if len(more) != 1 || more[0].Amount != 4_000_000 || more[0].Description != "Tiền phòng ở thêm tháng 07/2027 (31 đêm, 100%)" {
		t.Fatal("phần ở thêm của tháng 7:", more)
	}
	billed = append(billed, repo.BilledRentRow{Description: more[0].Description, Amount: more[0].Amount})
	if again := extraRent(b, tiers, renewals, billed, "2027-09-01"); len(again) != 0 {
		t.Fatal("đã tính rồi mà tính lại:", again)
	}
}

func TestLeaveCredit(t *testing.T) {
	tiers := []Tier{{7, 25}, {14, 50}, {21, 75}}
	b := repo.Booking{CheckIn: "2027-05-10", CheckOut: "2027-07-10"}
	billed := []repo.BilledRentRow{{Description: "Tiền phòng tháng 06/2027", Amount: 8_000_000, InvoiceID: 1},
		{Description: "Tiền phòng tháng 07/2027 (20 đêm, 75%)", Amount: 6_000_000, InvoiceID: 2}, {Description: "Tiền phòng ở thêm tháng 07/2027 (31 đêm, 100%)", Amount: 1_600_000, InvoiceID: 3}, // đã bớt 400.000
		{Description: "Tiền phòng tháng 08/2027", Amount: 8_000_000, InvoiceID: 3}}
	got := leaveCredit(b, tiers, billed)
	// Tháng 7 ở 9 đêm còn 50% của 7.600.000: trừ hết phần ở thêm rồi mới trừ phiếu trước. Tháng 8 không ở nên trừ hết.
	if len(got) != 2 || len(got[2]) != 1 || got[2][0].Amount != -2_200_000 || len(got[3]) != 2 || got[3][0].Amount != -1_600_000 || got[3][1].Amount != -8_000_000 {
		t.Fatal(got)
	}
	if text := got[2][0].Description; text != "Tiền phòng tháng 07/2027 (9 đêm, 50%), điều chỉnh từ 100%" {
		t.Fatal(text)
	}
	b.CheckOut = "2027-10-01"
	if again := leaveCredit(b, tiers, billed); len(again) != 0 {
		t.Fatal("ở đủ mà vẫn trừ:", again)
	}
}

func TestPriceMonths(t *testing.T) {
	for _, c := range []struct {
		out    day.Day
		billed []day.Day
		want   string
	}{{"2027-07-10", nil, "[2027-07-01 2027-08-01]"}, {"2027-07-01", nil, "[2027-07-01]"}, {"2027-07-10", []day.Day{"2027-07-01"}, "[2027-08-01]"}, {"2027-07-01", []day.Day{"2027-07-01"}, "[2027-08-01]"}} {
		billed := map[day.Day]repo.BilledRentRow{}
		for _, m := range c.billed {
			billed[m] = repo.BilledRentRow{InvoiceID: 1}
		}
		if got := fmt.Sprint(priceMonths(c.out, billed)); got != c.want {
			t.Errorf("%s %v: %s, cần %s", c.out, c.billed, got, c.want)
		}
	}
}
