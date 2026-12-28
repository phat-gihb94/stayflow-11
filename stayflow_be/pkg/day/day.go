// Package day là ngày thuần "YYYY-MM-DD", không dính múi giờ.
package day

import (
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

type Day string

const layout = "2006-01-02"

// VN luôn là UTC+7, Việt Nam không đổi giờ mùa.
var VN = time.FixedZone("Asia/Ho_Chi_Minh", 7*3600)

var ErrInvalid = errors.New("ngày không hợp lệ, cần dạng YYYY-MM-DD")

func Today() Day         { return Of(time.Now()) }
func Of(t time.Time) Day { return Day(t.In(VN).Format(layout)) }
func Parse(s string) (Day, error) {
	t, err := time.Parse(layout, s)
	if err != nil || t.Year() < 1900 || t.Year() > 2200 {
		return "", ErrInvalid
	}
	return Day(s), nil
}

func (d Day) utc() time.Time { t, _ := time.Parse(layout, string(d)); return t }

func (d Day) Add(n int) Day       { return Day(d.utc().AddDate(0, 0, n).Format(layout)) }
func (d Day) AddMonths(n int) Day { return Day(d.utc().AddDate(0, n, 0).Format(layout)) }

func (d Day) Year() int { return d.utc().Year() }

// YearStart là ngày 1 tháng 1 của năm.
func (d Day) YearStart() Day { return d[:4] + "-01-01" }

func (d Day) MonthStart() Day  { return Day(string(d)[:8] + "01") }
func (d Day) NextMonth() Day   { return d.MonthStart().AddMonths(1) }
func (d Day) Weekday() int     { return int(d.utc().Weekday()) }
func (d Day) Start() time.Time { t, _ := time.ParseInLocation(layout, string(d), VN); return t }
func (d Day) VN() string       { return d.utc().Format("02/01/2006") }
func Between(from, to Day) int { return int(to.utc().Sub(from.utc()).Hours() / 24) }

func (d *Day) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return ErrInvalid
	}
	if s == "" {
		*d = ""
		return nil
	}
	v, err := Parse(s)
	*d = v
	return err
}

func (d *Day) ScanDate(v pgtype.Date) error {
	if !v.Valid {
		*d = ""
		return nil
	}
	*d = Day(v.Time.Format(layout))
	return nil
}

func (d Day) DateValue() (pgtype.Date, error) {
	if d == "" {
		return pgtype.Date{}, nil
	}
	return pgtype.Date{Time: d.utc(), Valid: true}, nil
}

func Max(a, b Day) Day {
	if a > b {
		return a
	}
	return b
}
func Min(a, b Day) Day {
	if a < b {
		return a
	}
	return b
}
