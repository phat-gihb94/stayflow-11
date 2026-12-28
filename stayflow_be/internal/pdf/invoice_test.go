package pdf

import (
	"bytes"
	"sync"
	"testing"
)

func sample(lang string) Invoice {
	return Invoice{Lang: lang, Word: func(key string) Label { return Label{Main: key, Alt: key} }, Number: "HD1", Name: "Nhà Thử",
		Left: []Label{{Main: "Khách", Alt: "Guest", Value: "김민수 王伟 Иван Nguyễn 😀"}}, Head: "1", Sums: []Label{{Main: "Tổng", Value: "1"}}}
}

func TestFit(t *testing.T) {
	for _, c := range [][4]string{
		{"vn", "Nguyễn Văn Ánh", "vn", "Nguyễn Văn Ánh"},
		{"vn", "김민수", "kr", "김민수"}, // tên Hàn trên phiếu tiếng Anh
		{"vn", "王伟", "sc", "王伟"},
		{"kr", "Иван", "ns", "Иван"},
		{"vn", "A😀", "vn", "A?"},
	} {
		if name, s := fit(c[0], c[1]); name != c[2] || s != c[3] {
			t.Errorf("%s: %s %s", c[1], name, s)
		}
	}
}

// Nhiều người gửi hóa đơn cùng lúc, mỗi người một thứ tiếng.
func TestRenderTogether(t *testing.T) {
	var wg sync.WaitGroup
	for _, lang := range []string{"vi", "en", "ko", "zh", "es", "ru", "ko", "zh"} {
		wg.Go(func() {
			if b, err := sample(lang).Render(); err != nil || !bytes.HasPrefix(b, []byte("%PDF")) {
				t.Error(lang, err)
			}
		})
	}
	wg.Wait()
}

func BenchmarkRender(b *testing.B) {
	b.ReportAllocs()
	for b.Loop() {
		if _, err := sample("zh").Render(); err != nil {
			b.Fatal(err)
		}
	}
}
