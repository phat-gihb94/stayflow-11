package service

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgconn"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Hóa đơn điện nước của tòa nhà ─────────────

type UtilityBillView struct {
	repo.UtilityBill
	Average int64      `json:"average"` // giá bình quân mỗi kWh hoặc m³ trên hóa đơn
	Check   *BillCheck `json:"check"`   // chỉ hóa đơn điện đã có tiền điện tính cho khách trong tháng đó
}

type UtilityBills struct {
	Items         []UtilityBillView `json:"items"`
	ElectricPrice *int64            `json:"electric_price"` // đơn giá đang thu của khách
	WaterPrice    *int64            `json:"water_price"`
	Total         int64             `json:"total"`
	Latest        []UtilityBillView `json:"latest"` // hóa đơn mới nhất của từng loại
	// Cảnh báo chỉ so với hóa đơn mới nhất của từng loại.
	Warnings []string `json:"warnings"`
}

func (s *Service) UtilityBills(ctx context.Context, _ *Actor, in Query) (*UtilityBills, error) {
	rows, e1 := s.q.ListUtilityBills(ctx)
	c, e2 := s.q.GetSettings(ctx)
	charged, e3 := electricByMonth(ctx, s.q)
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	out := &UtilityBills{Items: []UtilityBillView{}, Latest: []UtilityBillView{}, Warnings: []string{}, ElectricPrice: c.ElectricUnitPrice, WaterPrice: c.WaterUnitPrice}
	seen := map[string]bool{}
	for _, r := range rows {
		v := UtilityBillView{UtilityBill: r, Average: averageOf(r)}
		if c, ok := charged[r.Month]; ok && r.Type == "ELECTRIC" {
			v.Check = compareBill(r, c)
		}
		label := "điện"
		if r.Type == "WATER" {
			label = "nước"
		}
		if (in.Status == "" || in.Status == r.Type) && in.Has(label, r.Month.VN()[3:]) {
			out.Items = append(out.Items, v)
		}
		if seen[r.Type] {
			continue
		}
		seen[r.Type] = true
		out.Latest = append(out.Latest, v)
		price, name, unit := c.ElectricUnitPrice, "điện", "kWh"
		if r.Type == "WATER" {
			price, name, unit = c.WaterUnitPrice, "nước", "m³"
		}
		if price != nil && *price > v.Average {
			out.Warnings = append(out.Warnings, fmt.Sprintf("Giá %s đang thu của khách là %s mỗi %s, cao hơn giá bình quân %s trên hóa đơn tháng %s.", name, vnd(*price), unit, vnd(v.Average), r.Month.VN()[3:]))
		}
	}
	page := PageOf(out.Items, in.Page)
	out.Items, out.Total = page.Items, page.Total
	return out, nil
}

type UtilityBillInput struct {
	Month      day.Day `json:"month" binding:"required"`
	Type       string  `json:"type" binding:"required,oneof=ELECTRIC WATER"`
	Usage      float64 `json:"usage" binding:"required,gt=0,max=10000000"`
	Amount     int64   `json:"amount" binding:"required,min=1,max=100000000000"`
	AddExpense bool    `json:"add_expense"`
}

func (s *Service) CreateUtilityBill(ctx context.Context, actor *Actor, in UtilityBillInput) error {
	month := in.Month.MonthStart()
	if month > day.Today() {
		return apperr.Field("month", "Tháng này chưa tới.")
	}
	name := map[string]string{"ELECTRIC": "điện", "WATER": "nước"}[in.Type]
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		var expense *int64
		if in.AddExpense {
			id, err := q.CreateExpense(ctx, repo.CreateExpenseParams{Date: day.Min(month.NextMonth().Add(-1), day.Today()), Category: "ELECTRIC_WATER", Amount: in.Amount,
				Description: "Hóa đơn " + name + " tháng " + month.VN()[3:]})
			if err != nil {
				return Log{}, err
			}
			expense = &id
		}
		id, err := q.CreateUtilityBill(ctx, repo.CreateUtilityBillParams{Month: month, Type: in.Type, Usage: in.Usage, Amount: in.Amount, ExpenseID: expense})
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			err = apperr.Field("month", "Tháng này đã có hóa đơn "+name+" rồi. Hãy xóa hóa đơn cũ trước khi nhập lại.")
		}
		return Log{Action: "CREATE", Entity: "utility_bills", EntityID: id, Summary: fmt.Sprintf("Nhập hóa đơn %s tháng %s: %g, %s", name, month.VN()[3:], in.Usage, vnd(in.Amount))}, err
	})
}

// DeleteUtilityBill xóa luôn khoản chi đi kèm, để sổ chi không còn khoản mồ côi.
func (s *Service) DeleteUtilityBill(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.DeleteUtilityBill(ctx, id)
		if err == nil && b.ExpenseID != nil {
			_, err = q.DeleteExpense(ctx, *b.ExpenseID)
		}
		return Log{Action: "DELETE", Entity: "utility_bills", EntityID: id, Summary: fmt.Sprintf("Xóa hóa đơn điện nước tháng %s, %s", b.Month.VN()[3:], vnd(b.Amount))}, err
	})
}

// ───────────── Dọn phòng và đồ thất lạc ─────────────

// ListLostItems: Status KEPT là đang giữ, RETURNED là đã trả khách.
func (s *Service) ListLostItems(ctx context.Context, actor *Actor, in Query) (List[repo.ListLostItemsRow], error) {
	limit, offset := in.bounds()
	rows, err := s.q.ListLostItems(ctx, repo.ListLostItemsParams{Status: in.Status, Search: in.Search, Names: actor.SeesNames(), Lim: limit, Off: offset})
	if !actor.SeesNames() {
		for i := range rows {
			rows[i].GuestName = nil
		}
	}
	return listOf(rows, err, func(r repo.ListLostItemsRow) int64 { return r.TotalCount })
}

func (s *Service) ListCleaningLogs(ctx context.Context, _ *Actor, in Query) (List[repo.ListCleaningLogsRow], error) {
	limit, offset := in.bounds()
	rows, err := s.q.ListCleaningLogs(ctx, repo.ListCleaningLogsParams{Search: in.Search, Lim: limit, Off: offset})
	return listOf(rows, err, func(r repo.ListCleaningLogsRow) int64 { return r.TotalCount })
}

type LostItemInput struct {
	RoomID      int64   `json:"room_id" binding:"required"`
	Description string  `json:"description" binding:"required,max=300"`
	FoundDate   day.Day `json:"found_date" binding:"required"`
}

func (s *Service) CreateLostItem(ctx context.Context, actor *Actor, in LostItemInput) error {
	if in.FoundDate > day.Today() {
		return apperr.Field("found_date", "Ngày không được ở tương lai.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		id, err := q.CreateLostItem(ctx, repo.CreateLostItemParams{RoomID: in.RoomID, Description: in.Description, FoundDate: in.FoundDate})
		return Log{Action: "CREATE", Entity: "lost_items", EntityID: id, Summary: "Ghi đồ thất lạc: " + in.Description}, err
	})
}

func (s *Service) ReturnLostItem(ctx context.Context, actor *Actor, id int64, note string) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		what, err := q.ReturnLostItem(ctx, repo.ReturnLostItemParams{ID: id, ReturnNote: note})
		return Log{Action: "UPDATE", Entity: "lost_items", EntityID: id, Summary: "Đã trả đồ thất lạc: " + what}, err
	})
}

// ───────────── Điều chỉnh hóa đơn ─────────────

type AdjustInput struct {
	Total  int64  `json:"total" binding:"min=0,max=100000000000"` // tổng tiền mong muốn sau khi sửa
	Reason string `json:"reason" binding:"required,min=3,max=200"`
}

// AdjustInvoice không sửa các dòng cũ, chỉ thêm một dòng chênh lệch kèm lý do, nên luôn tra lại được số gốc.
func (s *Service) AdjustInvoice(ctx context.Context, actor *Actor, id int64, in AdjustInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		inv, err := q.LockInvoice(ctx, id)
		if err != nil {
			return Log{}, err
		}
		diff := in.Total - inv.Total
		switch {
		case inv.Status == "VOID":
			return Log{}, apperr.Bad("Hóa đơn này đã hủy.")
		case diff == 0:
			return Log{}, apperr.Field("total", "Số tiền chưa thay đổi.")
		case in.Total < inv.Paid:
			return Log{}, apperr.Field("total", "Khách đã trả "+vnd(inv.Paid)+". Hãy hoàn tiền trước khi giảm xuống thấp hơn.")
		}
		kind := "EXTRA"
		if diff < 0 {
			kind = "DISCOUNT"
		}
		if err := q.AddInvoiceItem(ctx, itemParams(id, item{Type: kind, Description: "Điều chỉnh: " + in.Reason, Quantity: 1, UnitPrice: diff, Amount: diff, NoTax: true})); err != nil {
			return Log{}, err
		}
		_, err = q.RefreshInvoice(ctx, id)
		return Log{Action: "ADJUST", Entity: "invoices", EntityID: id, Summary: fmt.Sprintf("Sửa hóa đơn %s từ %s thành %s. Lý do: %s", inv.Number, vnd(inv.Total), vnd(in.Total), in.Reason)}, err
	})
}
