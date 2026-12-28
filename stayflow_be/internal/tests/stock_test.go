package tests

import (
	"fmt"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestStockHistory(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	today := day.Today()
	move := func(kind string, n int, cost int64) {
		e.must("POST", "/products/1/stock", map[string]any{"type": kind, "quantity": n, "unit_cost": cost})
	}
	e.must("POST", "/products", map[string]any{"name": "Nước", "unit": "chai", "sale_price": 10_000})
	move("IN", 24, 4_000)
	// 00:30 giờ Việt Nam hôm qua vẫn là hôm kia theo UTC: phải tính là hôm qua.
	e.sql(fmt.Sprintf("UPDATE stock_movements SET created_at = '%s 00:30+07'", today.Add(-1)))
	move("IN", 10, 5_000)
	move("OUT", 4, 0)
	move("COUNT", 29, 0)

	get := func(q string) (rows []any, sum map[string]any) {
		items := func(url string) []any { return e.must("GET", url+q, nil).(map[string]any)["items"].([]any) }
		return items("/inventory/history?"), items("/inventory/summary?")[0].(map[string]any)
	}
	want := func(row any, key string, n float64) {
		t.Helper()
		if v := row.(map[string]any)[key]; v != n {
			t.Fatalf("%s: được %v, cần %v", key, v, n)
		}
	}
	rows, sum := get(fmt.Sprintf("from=%s&to=%s", today, today))
	if len(rows) != 3 {
		t.Fatal("hôm nay phải có 3 dòng, được", len(rows))
	}
	for i, balance := range []float64{29, 30, 34} { // mới nhất ở trên, cộng cả hàng nhập hôm qua
		want(rows[i], "balance", balance)
	}
	for key, n := range map[string]float64{"opening": 24, "stock_in": 10, "used": 4, "sold": 0, "adjusted": -1, "closing": 29, "cost": 50_000} {
		want(sum, key, n)
	}
	rows, sum = get(fmt.Sprintf("from=%s&to=%s&type=IN", today.Add(-1), today.Add(-1)))
	if len(rows) != 1 {
		t.Fatal("hôm qua phải có 1 lần nhập, được", len(rows))
	}
	want(sum, "opening", 0)
	want(sum, "closing", 24)
	if rows, _ = get("product_id=1"); len(rows) != 4 {
		t.Fatal("bỏ trống ngày phải ra đủ lịch sử, được", len(rows))
	}
	want(e.must("GET", "/products", nil).([]any)[0], "last_in_quantity", 10)
	e.expect(400, "INVALID", "GET", fmt.Sprintf("/inventory/history?from=%s&to=%s", today, today.Add(-1)), nil)
	e.expect(400, "INVALID", "GET", "/inventory/history?from=abc", nil)
}
