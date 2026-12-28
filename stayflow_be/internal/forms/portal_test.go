package forms

import (
	"slices"
	"testing"
)

// Danh mục nước chép từ mẫu của cổng; mã nước trong app phải tìm được đúng dòng.
func TestPortalNation(t *testing.T) {
	for code, want := range map[string]string{"VN": "VNM - Viet Nam", "KR": "KOR - Korea (South)", "DE": "D - Germany", "HK": "", "MO": "", "??": ""} {
		if got := PortalNation(code); got != want {
			t.Errorf("%s = %q, cần %q", code, got, want)
		}
	}
	missing := []string{}
	for _, code := range []string{"US", "GB", "AU", "CA", "NZ", "JP", "CN", "TW", "SG", "MY", "TH", "ID", "PH", "LA", "KH", "MM", "IN", "PK", "BD", "LK", "NP", "FR", "NL", "BE", "CH", "AT", "IT", "ES", "PT", "IE", "SE", "NO", "DK", "FI", "IS", "PL", "CZ", "SK", "HU", "RO", "BG", "GR",
		"UA", "RU", "BY", "KZ", "TR", "IL", "AE", "SA", "QA", "EG", "ZA", "NG", "KE", "MA", "BR", "AR", "CL", "CO", "PE", "MX", "CU", "XK"} {
		if PortalNation(code) == "" {
			missing = append(missing, code)
		}
	}
	if len(missing) > 0 {
		t.Error("cổng thiếu các nước:", missing)
	}
	if len(nations) < 200 || slices.Contains(nations, "") {
		t.Error("danh mục nước bị hỏng:", len(nations))
	}
}

func TestPortalProblems(t *testing.T) {
	for _, c := range []struct {
		gender, nation, kind, number string
		want                         int
	}{
		{"MALE", "VN", "CCCD", "034099009984", 0}, {"MALE", "VN", "PASSPORT", "C1234567", 0}, {"FEMALE", "KR", "PASSPORT", "M1234", 0},
		{"MALE", "VN", "CCCD", "123", 1}, {"OTHER", "VN", "CCCD", "123", 2}, {"MALE", "VN", "OTHER", "1", 1}, {"MALE", "KR", "OTHER", "1", 1}, {"MALE", "HK", "PASSPORT", "1", 1},
	} {
		if got := PortalProblems(c.gender, c.nation, c.kind, c.number); len(got) != c.want {
			t.Errorf("%v: %v", c, got)
		}
	}
}
