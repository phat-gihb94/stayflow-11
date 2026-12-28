// Package cryptox: AES-256-GCM cho dữ liệu, scrypt cho mật khẩu.
package cryptox

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"golang.org/x/crypto/scrypt"
	"golang.org/x/text/unicode/norm"
)

// Box mã hóa cho MỘT mục đích. Mỗi mục đích có khóa con riêng, sinh từ khóa gốc.
type Box struct {
	aead cipher.AEAD
	mac  []byte
}

func NewBox(master []byte, purpose string) (*Box, error) {
	key, err := hkdf.Key(sha256.New, master, nil, "stayflow:"+purpose, 32)
	if err != nil {
		return nil, err
	}
	mac, err := hkdf.Key(sha256.New, master, nil, "stayflow:"+purpose+":index", 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	return &Box{aead: aead, mac: mac}, err
}

var ErrDecrypt = errors.New("không giải mã được: sai khóa hoặc dữ liệu đã bị thay đổi")

// Seal gắn dữ liệu với context (VD "file:<id>") để không tráo được giữa hai bản ghi.
func (b *Box) Seal(plain []byte, context string) []byte {
	nonce := make([]byte, b.aead.NonceSize())
	_, _ = rand.Read(nonce)
	return b.aead.Seal(nonce, nonce, plain, []byte(context))
}

func (b *Box) Open(data []byte, context string) ([]byte, error) {
	n := b.aead.NonceSize()
	if len(data) < n {
		return nil, ErrDecrypt
	}
	plain, err := b.aead.Open(nil, data[:n], data[n:], []byte(context))
	if err != nil {
		return nil, ErrDecrypt
	}
	return plain, nil
}

// Index cho phép tìm đúng một giá trị đã mã hóa mà không cần giải mã cả bảng.
func (b *Box) Index(value string) string {
	m := hmac.New(sha256.New, b.mac)
	m.Write([]byte(value))
	return hex.EncodeToString(m.Sum(nil))
}

func Token() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func HashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

const (
	scryptN = 1 << 16
	scryptR = 8
	scryptP = 1
)

// Mỗi lần băm tốn 64 MB RAM, nên giới hạn số lần chạy cùng lúc.
var hashSlots = make(chan struct{}, 4)

func derive(password string, salt []byte, n, r, p int) ([]byte, error) {
	hashSlots <- struct{}{}
	defer func() { <-hashSlots }()
	return scrypt.Key([]byte(norm.NFKC.String(password)), salt, n, r, p, 32)
}

func HashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	key, err := derive(password, salt, scryptN, scryptR, scryptP)
	if err != nil {
		return "", err
	}
	e := base64.RawURLEncoding
	return fmt.Sprintf("scrypt$%d$%d$%d$%s$%s", scryptN, scryptR, scryptP, e.EncodeToString(salt), e.EncodeToString(key)), nil
}

func VerifyPassword(password, stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 6 || parts[0] != "scrypt" {
		return false
	}
	var n, r, p int
	if _, err := fmt.Sscanf(strings.Join(parts[1:4], " "), "%d %d %d", &n, &r, &p); err != nil {
		return false
	}
	salt, err1 := base64.RawURLEncoding.DecodeString(parts[4])
	want, err2 := base64.RawURLEncoding.DecodeString(parts[5])
	if err1 != nil || err2 != nil {
		return false
	}
	got, err := derive(password, salt, n, r, p)
	return err == nil && subtle.ConstantTimeCompare(got, want) == 1
}

// TempPassword dễ đọc qua điện thoại: bỏ các ký tự dễ nhầm.
func TempPassword() string {
	const chars = "abcdefghjkmnpqrstuvwxyz23456789"
	out := make([]byte, 0, 14)
	for i := range 12 {
		if i > 0 && i%4 == 0 {
			out = append(out, '-')
		}
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		out = append(out, chars[n.Int64()])
	}
	return string(out)
}
