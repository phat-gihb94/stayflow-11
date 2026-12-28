package service

import (
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/pdf"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
)

// Thiếu một câu ở một thứ tiếng thì khách nhận thư có chỗ trống.
func TestMailWords(t *testing.T) {
	for key, list := range mailWords {
		for i, text := range list {
			if text == "" && !(i == 0 && strings.HasPrefix(key, "item_")) && !(i < 2 && key == "tax") {
				t.Errorf("%s thiếu tiếng %s", key, mailLangs[i])
			}
			if strings.Count(text, "%s") != strings.Count(list[1], "%s") {
				t.Errorf("%s tiếng %s sai số chỗ điền", key, mailLangs[i])
			}
			if !pdf.Covers(mailLangs[i], text) {
				t.Errorf("phông chữ của PDF thiếu ký tự cho %s tiếng %s: %s", key, mailLangs[i], text)
			}
		}
	}
	if a, b, c := mailMoney("en", 1500000), mailMoney("vi", 1500000), mailMoney("en", -500); a != "1,500,000\u00a0VND" || b != "1.500.000 ₫" || c != "-500\u00a0VND" {
		t.Error(a, b, c)
	}
}

// Khách nước ngoài không được thấy mô tả tiếng Việt do app tự ghi.
func TestItemDetail(t *testing.T) {
	services := []repo.Service{{NameVi: "Giặt ủi", NameEn: "Laundry", Unit: "kg"}}
	for _, c := range [][4]string{
		{"ROOM", "Tiền phòng 28/12/2026 – 31/12/2026", "ru", "28.12.2026 – 31.12.2026"},
		{"ROOM", "Tiền phòng tháng 12/2026 (9 đêm, 50%)", "en", "12/2026 (Nights: 9, 50%)"},
		{"ROOM", "Tiền phòng tháng 12/2026", "ko", "12/2026"},
		{"ELECTRIC", "Tiền điện 01/12/2026 – 31/12/2026 (kWh)", "ko", "2026-12-01 – 2026-12-31"},
		{"SERVICE", "Giặt ủi (kg)", "zh", "Laundry"},
		{"DISCOUNT", "Điều chỉnh: khách quen", "es", "Ajuste"},
		{"EXTRA", "Coca Cola", "ru", "Coca Cola"},
		{"DAMAGE", damageText("DAMAGED", "Ấm siêu tốc", "Electric kettle", 1), "ko", "파손: Ấm siêu tốc (Electric kettle)"},
		{"DAMAGE", damageText("LOST", "Ly", "", 2), "en", "Lost: Ly × 2"},
		{"DAMAGE", removedPrefix + damageText("LOST", "Ly", "Glass", 2), "en", "Reversed: Ly (Glass) × 2"},
		{"DAMAGE", damageText("LOST", "Ly", "Glass", 2), "vi", "Bồi thường mất: Ly (Glass) × 2"},
		{"DAMAGE", "Vỡ gương", "en", "Vỡ gương"},
	} {
		if got := itemDetail(repo.InvoiceItem{Type: c[0], Description: c[1]}, c[2], services); got != c[3] {
			t.Errorf("%s: %q", c[1], got)
		}
	}
}
