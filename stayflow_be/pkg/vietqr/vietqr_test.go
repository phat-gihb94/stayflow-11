package vietqr

import "testing"

func TestCRC(t *testing.T) {
	if crc16([]byte("123456789")) != 0x29B1 { // giá trị kiểm tra chuẩn của CRC-16/CCITT-FALSE
		t.Fatal("CRC sai")
	}
}

func TestPayload(t *testing.T) {
	got := Payload("970436", "0123456789", 1_300_000, "HD000001")
	want := "00020101021238540010A00000072701240006970436011001234567890208QRIBFTTA5303704540713000005802VN62120808HD0000016304"
	if got[:len(got)-4] != want {
		t.Fatalf("\n%s\n%s", got, want)
	}
}
