package cryptox

import (
	"testing"
	"time"
)

// Số mẫu trong phụ lục B của RFC 6238, lấy 6 số cuối.
func TestTOTP(t *testing.T) {
	secret := []byte("12345678901234567890")
	for at, want := range map[int64]string{59: "287082", 1111111109: "081804", 1111111111: "050471", 1234567890: "005924", 2000000000: "279037", 20000000000: "353130"} {
		if got := TOTPCode(secret, at/30); got != want {
			t.Errorf("giây %d: %s, cần %s", at, got, want)
		}
	}
	now := time.Unix(1_800_000_000, 0)
	step := now.Unix() / 30
	for shift, want := range map[int64]bool{-2: false, -1: true, 0: true, 1: true, 2: false} {
		if _, ok := TOTPMatch(secret, TOTPCode(secret, step+shift), now, 0); ok != want {
			t.Errorf("lệch %d nhịp: %v", shift, ok)
		}
	}
	if _, ok := TOTPMatch(secret, TOTPCode(secret, step), now, step); ok {
		t.Error("một mã dùng được hai lần")
	}
}
