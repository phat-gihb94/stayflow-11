package service

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// ───────────── Thông số hệ thống ─────────────

type configMap map[string]string

func (c configMap) days(key string) int {
	n, _ := strconv.Atoi(c[key]) // SaveConfig đã chặn giá trị sai
	return n
}

func (s *Service) config(ctx context.Context) (configMap, error) {
	rows, err := s.q.ListConfig(ctx)
	out := configMap{}
	for _, r := range rows {
		out[r.Key] = r.Value
	}
	return out, err
}

func (s *Service) ListConfig(ctx context.Context, _ *Actor) ([]repo.ConfigValue, error) {
	return s.q.ListConfig(ctx)
}

type ConfigInput struct {
	Items []struct {
		Key   string `json:"key" binding:"required,max=60"`
		Value string `json:"value" binding:"max=500"`
		Old   string `json:"old" binding:"max=500"` // giá trị người sửa đang thấy, để không ghi đè lên người khác
	} `json:"items" binding:"required,min=1,max=100,dive"`
}

func (s *Service) SaveConfig(ctx context.Context, actor *Actor, in ConfigInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		rows, err := q.ListConfig(ctx)
		if err != nil {
			return Log{}, err
		}
		known := map[string]repo.ConfigValue{}
		for _, r := range rows {
			known[r.Key] = r
		}
		var changes []string
		for _, i := range in.Items {
			c, ok := known[i.Key]
			if !ok {
				return Log{}, apperr.Bad("Không có thông số " + i.Key + ".")
			}
			if c.Value != i.Old {
				return Log{}, apperr.Conflict("“" + c.Name + "” vừa được người khác sửa. Hãy tải lại trang.")
			}
			v := strings.TrimSpace(i.Value)
			if msg := badConfig(c, v); msg != "" {
				return Log{}, apperr.Field(i.Key, msg)
			}
			if v == c.Value {
				continue
			}
			if err := q.SetConfig(ctx, repo.SetConfigParams{Key: i.Key, Value: v}); err != nil {
				return Log{}, err
			}
			changes = append(changes, fmt.Sprintf("%s: %s thành %s", c.Name, configLabel(c, c.Value), configLabel(c, v)))
		}
		if len(changes) == 0 {
			return Log{}, apperr.Bad("Chưa có gì thay đổi.")
		}
		return Log{Action: "UPDATE", Entity: "config_values", Summary: "Sửa thông số hệ thống. " + strings.Join(changes, "; ")}, nil
	})
}

// configLabel đổi mã lựa chọn thành chữ, ví dụ NONE thành "Không ghi thuế".
func configLabel(c repo.ConfigValue, v string) string {
	for _, x := range strings.Split(c.Choices, "|") {
		if code, label, ok := strings.Cut(x, "="); ok && code == v {
			return label
		}
	}
	return v
}

func badConfig(c repo.ConfigValue, v string) string {
	lo, hi := 0.0, 500.0
	if c.MinValue != nil {
		lo = *c.MinValue
	}
	if c.MaxValue != nil {
		hi = *c.MaxValue
	}
	if c.Key == "review.url" && v != "" {
		if u, err := url.Parse(v); err != nil || u.Scheme != "https" || u.Host == "" || strings.ContainsAny(v, " \"<>") {
			return "Dán cả link, bắt đầu bằng https://."
		}
	}
	switch c.Type {
	case "CHOICE":
		if !strings.Contains("|"+c.Choices, "|"+v+"=") || v == "" {
			return "Hãy chọn một giá trị trong danh sách."
		}
	case "NUMBER":
		n, err := strconv.ParseFloat(v, 64)
		if err != nil || !(n >= lo && n <= hi) {
			return fmt.Sprintf("Nhập số từ %g đến %g.", lo, hi)
		}
		if !strings.HasPrefix(c.Key, "tax.rate.") && !strings.HasPrefix(c.Key, "tax.ledger.") && n != float64(int(n)) {
			return "Nhập số nguyên."
		}
	default:
		if n := float64(len([]rune(v))); n < lo || n > hi {
			return fmt.Sprintf("Dài từ %g đến %g ký tự.", lo, hi)
		}
	}
	return ""
}
