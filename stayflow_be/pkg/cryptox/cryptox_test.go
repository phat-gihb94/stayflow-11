package cryptox

import (
	"bytes"
	"testing"
)

func TestBox(t *testing.T) {
	b, _ := NewBox(bytes.Repeat([]byte{1}, 32), "a")
	other, _ := NewBox(bytes.Repeat([]byte{1}, 32), "b")
	sealed := b.Seal([]byte("001090000001"), "x")
	if got, err := b.Open(sealed, "x"); err != nil || string(got) != "001090000001" {
		t.Fatal(err)
	}
	if _, err := b.Open(sealed, "y"); err == nil {
		t.Fatal("tráo được context")
	}
	if _, err := other.Open(sealed, "x"); err == nil {
		t.Fatal("khóa của mục đích khác mở được")
	}
	sealed[len(sealed)-1] ^= 1
	if _, err := b.Open(sealed, "x"); err == nil {
		t.Fatal("dữ liệu bị sửa vẫn mở được")
	}
}

func TestPassword(t *testing.T) {
	h, _ := HashPassword("mật khẩu dài")
	if !VerifyPassword("mật khẩu dài", h) || VerifyPassword("sai", h) || VerifyPassword("x", "rác") {
		t.Fatal("kiểm tra mật khẩu sai")
	}
}
