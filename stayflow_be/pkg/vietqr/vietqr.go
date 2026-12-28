// Package vietqr tự sinh nội dung mã VietQR (chuẩn EMVCo/Napas), không gọi dịch vụ ngoài.
package vietqr

import (
	"fmt"
	"strconv"
)

func tlv(id, value string) string { return fmt.Sprintf("%s%02d%s", id, len(value), value) }

// Payload trả về chuỗi để vẽ mã QR. info chỉ dùng chữ không dấu và số.
func Payload(bin, account string, amount int64, info string) string {
	s := tlv("00", "01") + tlv("01", "12") +
		tlv("38", tlv("00", "A000000727")+tlv("01", tlv("00", bin)+tlv("01", account))+tlv("02", "QRIBFTTA")) +
		tlv("53", "704") + tlv("54", strconv.FormatInt(amount, 10)) + tlv("58", "VN") + tlv("62", tlv("08", info)) + "6304"
	return s + fmt.Sprintf("%04X", crc16([]byte(s)))
}

// CRC-16/CCITT-FALSE.
func crc16(data []byte) uint16 {
	crc := uint16(0xFFFF)
	for _, b := range data {
		crc ^= uint16(b) << 8
		for range 8 {
			if crc&0x8000 != 0 {
				crc = crc<<1 ^ 0x1021
			} else {
				crc <<= 1
			}
		}
	}
	return crc
}
