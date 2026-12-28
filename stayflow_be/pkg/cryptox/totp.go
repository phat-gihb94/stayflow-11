package cryptox

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"time"
)

// Mã đăng nhập đổi mỗi 30 giây theo chuẩn RFC 6238, dùng được với Google Authenticator, Microsoft Authenticator và các app tương tự.
// SHA-1 là thuật toán các app đó mặc định hỗ trợ; ở đây nó chỉ nằm trong HMAC nên vẫn an toàn.

const totpSeconds = 30

func TOTPSecret() []byte {
	b := make([]byte, 20)
	_, _ = rand.Read(b)
	return b
}

func TOTPText(secret []byte) string {
	return base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(secret)
}

// TOTPLink là nội dung mã QR để app điện thoại quét.
func TOTPLink(secret []byte, issuer, account string) string {
	return "otpauth://totp/" + url.PathEscape(issuer+":"+account) + "?secret=" + TOTPText(secret) + "&issuer=" + url.QueryEscape(issuer)
}

func TOTPCode(secret []byte, step int64) string {
	mac := hmac.New(sha1.New, secret)
	_ = binary.Write(mac, binary.BigEndian, step)
	sum := mac.Sum(nil)
	at := sum[len(sum)-1] & 0x0f
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(sum[at:at+4])&0x7fffffff)%1_000_000)
}

// TOTPMatch nhận mã của lúc này và một nhịp trước, sau, phòng đồng hồ điện thoại lệch. Trả về nhịp của mã, chỉ nhận nhịp mới hơn used.
func TOTPMatch(secret []byte, code string, now time.Time, used int64) (step int64, ok bool) {
	current := now.Unix() / totpSeconds
	for s := current - 1; s <= current+1; s++ {
		if subtle.ConstantTimeCompare([]byte(TOTPCode(secret, s)), []byte(code)) == 1 && s > used {
			step, ok = s, true
		}
	}
	return
}
