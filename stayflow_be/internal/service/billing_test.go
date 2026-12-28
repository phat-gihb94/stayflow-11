package service

import (
	"testing"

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
