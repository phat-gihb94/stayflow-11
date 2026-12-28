package service

import (
	"strings"
	"testing"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestPermitReminder(t *testing.T) {
	p := permitDays{14, 7, 3}
	today := day.Day("2027-01-10")
	for left, want := range map[int]string{15: permitOK, 14: permitSoon, 8: permitSoon, 7: permitHigh, 4: permitHigh, 3: permitUrgent, 0: permitUrgent, -1: permitLate} {
		if got := p.level(today.Add(left), today); got != want {
			t.Errorf("còn %d ngày: %s, cần %s", left, got, want)
		}
	}
	for _, c := range []struct {
		name            string
		expiry, out     int
		reminded, given int // số ngày trước đây đã nhắc; -1 là chưa nhắc. given: hạn lúc nhắc lệch bao nhiêu ngày
		want            bool
	}{
		{"còn lâu", 20, 40, -1, 0, false},
		{"tới mốc đầu", 14, 40, -1, 0, true},
		{"trả phòng đúng ngày hết hạn", 5, 5, -1, 0, false},
		{"trả phòng sau hạn một ngày", 5, 6, -1, 0, true},
		{"đã nhắc ở mốc này", 10, 40, 2, 0, false},
		{"đã nhắc ở mốc trước, nay sang mốc mới", 7, 40, 2, 0, true},
		{"gia hạn rồi, lần nhắc cũ không tính", 10, 40, 1, -30, true},
		{"quá hạn, hôm nay nhắc rồi", -2, 40, 0, 0, false},
		{"quá hạn, hôm qua mới nhắc", -2, 40, 1, 0, true},
		{"quá hạn dù sắp trả phòng", -2, -2, -1, 0, true},
	} {
		expiry := today.Add(c.expiry)
		var on, of *day.Day
		if c.reminded >= 0 {
			on, of = ptr(today.Add(-c.reminded)), ptr(expiry.Add(c.given))
		}
		if got := p.needsReminder(expiry, today.Add(c.out), today, on, of); got != c.want {
			t.Errorf("%s: %v, cần %v", c.name, got, c.want)
		}
	}
	if permitConflict(ptr(today), today.Add(-3), today) != "" || permitConflict(nil, today, today.Add(9)) != "" {
		t.Error("không vượt hạn mà vẫn báo")
	}
	if got := permitConflict(ptr(today), today.Add(-3), today.Add(2)); !strings.Contains(got, "10/01/2027") || !strings.Contains(got, "2 ngày") {
		t.Error("câu báo vượt hạn sai:", got)
	}
	if got := permitConflict(ptr(today), today.Add(1), today.Add(2)); !strings.Contains(got, "trước ngày nhận phòng") {
		t.Error("câu báo hạn cũ sai:", got)
	}
	if m := permitMessage("Anna", "P301", today, 1, "Nhà"); !strings.Contains(m, "(1 day left)") || !strings.Contains(m, "10 January 2027") || !strings.Contains(m, "còn 1 ngày") {
		t.Error("lời nhắc sai:", m)
	}
}

func TestDataRequestDue(t *testing.T) {
	// Thứ Năm nhận thì hạn báo là thứ Hai; nhận Chủ nhật thì hạn là thứ Ba.
	for from, want := range map[day.Day]day.Day{"2027-01-07": "2027-01-11", "2027-01-10": "2027-01-12", "2027-01-04": "2027-01-06"} {
		if got := ackDue(from); got != want {
			t.Errorf("nhận %s: hạn báo %s, cần %s", from, got, want)
		}
	}
	for kind, want := range map[string]day.Day{"VIEW": "2027-01-11", "CORRECT": "2027-01-11", "WITHDRAW": "2027-01-16", "DELETE": "2027-01-21"} {
		if got := dataRequestDue(repo.DataRequest{Kind: kind, ReceivedDate: "2027-01-01"}); got != want {
			t.Errorf("%s: %s, cần %s", kind, got, want)
		}
	}
	if got := dataRequestDue(repo.DataRequest{Kind: "DELETE", ReceivedDate: "2027-01-01", Extended: true}); got != "2027-02-10" {
		t.Error("gia hạn sai:", got)
	}
}
