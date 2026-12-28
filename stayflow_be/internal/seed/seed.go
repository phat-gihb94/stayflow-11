// Package seed: tài khoản và phòng ban đầu, cùng dữ liệu mẫu xóa được sạch.
package seed

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/app"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

var rooms = []struct {
	number, kind string
	area, guests int32
	day, weekend int64
	month        int64
}{
	{"P101", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P201", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P202", "Studio", 25, 2, 500_000, 600_000, 8_000_000},
	{"P301", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P302", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P401", "Studio", 25, 2, 500_000, 600_000, 8_000_000},
	{"P402", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P501", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P502", "Studio", 25, 2, 500_000, 600_000, 8_000_000},
	{"P601", "Studio", 25, 2, 500_000, 600_000, 8_000_000}, {"P602", "Studio", 25, 2, 500_000, 600_000, 8_000_000},
}

// Base chạy lại nhiều lần không sao: có dữ liệu rồi thì bỏ qua.
func Base(ctx context.Context, a *app.App) error {
	q := repo.New(a.Pool)
	if list, err := q.ListRooms(ctx); err != nil {
		return err
	} else if len(list) == 0 {
		for _, r := range rooms {
			if _, err := q.CreateRoom(ctx, repo.CreateRoomParams{RoomNumber: r.number, Floor: int32(r.number[1] - '0'), Position: int32(r.number[3] - '0'), RoomType: r.kind,
				AreaM2: r.area, MaxGuests: r.guests, DailyPrice: r.day, WeekendPrice: r.weekend, MonthlyPrice: r.month}); err != nil {
				return err
			}
		}
		fmt.Println("Đã tạo 11 phòng với giá tạm. Hãy sửa giá trong mục Phòng.")
	}
	n, err := q.CountUsers(ctx)
	if err != nil || n > 0 {
		return err
	}
	if err := defaultAdmin(ctx, a, q); err != nil {
		return err
	}
	lines := []string{"Mật khẩu ban đầu. Mỗi người phải đổi khi đăng nhập lần đầu.", "Xóa file này sau khi mọi người đã đăng nhập xong.", ""}
	for _, u := range [][3]string{{"quanly1", "Quản lý 1", "OWNER"}, {"quanly2", "Quản lý 2", "OWNER"}, {"xem1", "Người xem 1", "VIEWER"}, {"xem2", "Người xem 2", "VIEWER"}} {
		role, err := q.GetRoleByCode(ctx, u[2])
		if err != nil {
			return err
		}
		password := cryptox.TempPassword()
		hash, err := cryptox.HashPassword(password)
		if err != nil {
			return err
		}
		if _, err := q.CreateUser(ctx, repo.CreateUserParams{Username: u[0], PasswordHash: hash, FullName: u[1], RoleID: role.ID}); err != nil {
			return err
		}
		lines = append(lines, fmt.Sprintf("%-10s %s", u[0], password))
	}
	file := filepath.Join(filepath.Dir(a.Config.Storage.UploadDir), "mat-khau-ban-dau.txt")
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return err
	}
	fmt.Println("Đã tạo thêm 4 tài khoản. Mật khẩu ban đầu nằm trong:", file)
	return os.WriteFile(file, []byte(strings.Join(lines, "\r\n")+"\r\n"), 0o600)
}

// Tài khoản quản trị mặc định, tạo một lần khi hệ thống chưa có ai.
const (
	adminUsername = "manage"
	adminPassword = "manage@12345"
)

// Mật khẩu này ai đọc mã nguồn cũng biết, nên ở môi trường prod bắt buộc đổi ngay lần đăng nhập đầu.
func defaultAdmin(ctx context.Context, a *app.App, q *repo.Queries) error {
	role, err := q.GetRoleByCode(ctx, "OWNER")
	if err != nil {
		return err
	}
	hash, err := cryptox.HashPassword(adminPassword)
	if err != nil {
		return err
	}
	id, err := q.CreateUser(ctx, repo.CreateUserParams{Username: adminUsername, PasswordHash: hash, FullName: "Quản trị", RoleID: role.ID})
	if err != nil {
		return err
	}
	fmt.Println("Đã tạo tài khoản quản trị mặc định:", adminUsername, "/", adminPassword)
	return q.SetPassword(ctx, repo.SetPasswordParams{ID: id, PasswordHash: hash, MustChangePassword: a.Config.App.IsProd()})
}

// Mọi dữ liệu mẫu mang dấu này để xóa được sạch mà không đụng dữ liệu thật.
const (
	codePrefix = "MAU-"
	note       = "Dữ liệu mẫu"
)

type sampler struct {
	ctx   context.Context
	tx    pgx.Tx
	rooms map[string]int64
	n     int
	err   error
}

func (s *sampler) id(sql string, args ...any) (id int64) {
	if s.err == nil {
		s.err = s.tx.QueryRow(s.ctx, sql+" RETURNING id", args...).Scan(&id)
	}
	return
}

func (s *sampler) exec(sql string, args ...any) {
	if s.err == nil {
		_, s.err = s.tx.Exec(s.ctx, sql, args...)
	}
}

func (s *sampler) guest(name, nation string, permit *day.Day) int64 {
	kind := "PASSPORT"
	if nation == "VN" {
		kind = "CCCD"
	}
	return s.id("INSERT INTO guests (full_name, nationality, id_type, gender, date_of_birth, residence_permit_expiry, notes) VALUES ($1,$2,$3,'OTHER','1990-01-01',$4,$5)", name+" (mẫu)", nation, kind, permit, note)
}

type stay struct {
	room, status, source string
	guest                int64
	from, to             day.Day
	monthly              *int64
	declared             bool
}

func at(d day.Day, hour int) time.Time { return d.Start().Add(time.Duration(hour) * time.Hour) }

func (s *sampler) booking(b stay) int64 {
	s.n++
	kind := "SHORT_TERM"
	deposit := int64(0)
	if b.monthly != nil {
		kind, deposit = "LONG_TERM", *b.monthly
	}
	var in, out, declared *time.Time
	if b.status != "CONFIRMED" {
		t := at(b.from, 14)
		in = &t
		if b.declared {
			d := t.Add(time.Hour)
			declared = &d
		}
	}
	if b.status == "CHECKED_OUT" {
		t := at(b.to, 11)
		out = &t
	}
	id := s.id(`INSERT INTO bookings (code, room_id, primary_guest_id, type, source, check_in, check_out, actual_check_in_at, actual_check_out_at, monthly_price, deposit_required, status, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, fmt.Sprintf("%s%03d", codePrefix, s.n), s.rooms[b.room], b.guest, kind, b.source, b.from, b.to, in, out, b.monthly, deposit, b.status, note)
	s.exec("INSERT INTO booking_guests (booking_id, guest_id, arrived_at, left_at, declared_at) VALUES ($1,$2,$3,$4,$5)", id, b.guest, in, out, declared)
	return id
}

func (s *sampler) invoice(booking int64, kind, title string, from, to, due day.Day, paidOn *day.Day, method string, items ...[3]any) {
	s.n++
	var total int64
	for _, i := range items {
		total += i[2].(int64)
	}
	paid, status := int64(0), "UNPAID"
	if paidOn != nil {
		paid, status = total, "PAID"
	}
	id := s.id("INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, paid, due_date, status, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		fmt.Sprintf("%sHD%03d", codePrefix, s.n), booking, kind, title, from, to, total, paid, due, status, note)
	for _, i := range items {
		s.exec("INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, amount) VALUES ($1,$2,$3,1,$4,$4)", id, i[0], i[1], i[2])
	}
	if paidOn != nil {
		s.exec("INSERT INTO payments (booking_id, invoice_id, amount, method, paid_date, notes) VALUES ($1,$2,$3,$4,$5,$6)", booking, id, total, method, *paidOn, note)
	}
}

// short tạo booking ngắn hạn kèm giá từng đêm và hóa đơn tiền phòng.
func (s *sampler) short(b stay, paid bool) {
	id := s.booking(b)
	var total int64
	for d := b.from; d < b.to; d = d.Add(1) {
		price := int64(500_000)
		if w := d.Weekday(); w == 5 || w == 6 {
			price = 600_000
		}
		total += price
		s.exec("INSERT INTO booking_nights (booking_id, date, price) VALUES ($1,$2,$3)", id, d, price)
	}
	var on *day.Day
	if paid {
		on = &b.from
	}
	method := map[string]string{"AIRBNB": "OTA", "BOOKING": "OTA", "AGODA": "OTA", "ZALO": "TRANSFER"}[b.source]
	if method == "" {
		method = "CASH"
	}
	s.invoice(id, "STAY", "Tiền phòng", b.from, b.to, b.from, on, method, [3]any{"ROOM", "Tiền phòng " + b.from.VN() + " – " + b.to.VN(), total})
}

// Sample thêm khoảng một năm hoạt động giả để xem thử biểu đồ và sơ đồ.
func Sample(ctx context.Context, a *app.App) error {
	err := pgx.BeginFunc(ctx, a.Pool, func(tx pgx.Tx) error {
		var exists bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM bookings)").Scan(&exists); err != nil {
			return err
		}
		if exists {
			return errors.New("đã có đặt phòng trong hệ thống. Chỉ thêm dữ liệu mẫu vào hệ thống còn trống")
		}
		s := &sampler{ctx: ctx, tx: tx, rooms: map[string]int64{}}
		list, err := repo.New(tx).ListRooms(ctx)
		if err != nil {
			return err
		}
		for _, r := range list {
			s.rooms[r.RoomNumber] = r.ID
		}
		if _, ok := s.rooms["P602"]; !ok {
			return errors.New("chưa có phòng, hãy chạy `make seed` trước")
		}
		rng := rand.New(rand.NewPCG(11, 11)) // cố định để lần nào chạy cũng giống nhau
		today := day.Today()
		start := today.MonthStart().AddMonths(-11)
		sources := []string{"DIRECT", "ZALO", "ZALO", "AIRBNB", "AIRBNB", "BOOKING", "BOOKING", "AGODA"}
		var names []int64
		for _, g := range [][2]string{{"Trần Thu Hà", "VN"}, {"Lê Quốc Bảo", "VN"}, {"James Carter", "US"}, {"Yuki Tanaka", "JP"}, {"Sophie Bernard", "FR"}, {"Park Ji-ho", "KR"}, {"Phạm Gia Hân", "VN"}, {"Anna Müller", "DE"}} {
			names = append(names, s.guest(g[0], g[1], nil))
		}
		// Lịch sử ngắn hạn
		for i, room := range []string{"P101", "P301", "P302", "P401", "P502", "P601", "P602"} {
			for d := start.Add(i + rng.IntN(5)); ; {
				end := d.Add(1 + rng.IntN(5))
				if end >= today.Add(-2) {
					break
				}
				s.short(stay{room: room, status: "CHECKED_OUT", source: sources[rng.IntN(len(sources))], guest: names[rng.IntN(len(names))], from: d, to: end, declared: true}, true)
				d = end.Add(rng.IntN(6))
			}
		}
		// Khách dài hạn đang ở
		price := int64(8_000_000)
		for i, l := range []struct {
			room, name, nation string
			months             int
		}{{"P201", "Minh-jun Kim", "KR", 8}, {"P202", "Hoàng Đức Anh", "VN", 5}, {"P501", "Oliver Smith", "GB", 3}} {
			from := today.MonthStart().AddMonths(-l.months)
			permit := today.Add(18 + 60*i)
			var expiry *day.Day
			if l.nation != "VN" {
				expiry = &permit
			}
			id := s.booking(stay{room: l.room, status: "CHECKED_IN", source: "DIRECT", guest: s.guest(l.name, l.nation, expiry), from: from, to: from.AddMonths(12), monthly: &price, declared: true})
			s.exec("INSERT INTO deposit_entries (booking_id, type, amount, date, method, notes) VALUES ($1,'RECEIVED',$2,$3,'TRANSFER',$4)", id, price, from, note)
			s.exec("INSERT INTO meter_readings (room_id, booking_id, read_date, kind, electric, water) VALUES ($1,$2,$3,'MOVE_IN',$4,$5)", s.rooms[l.room], id, from, 1200+100*i, 85+10*i)
			for m := from; m <= today; m = m.NextMonth() {
				on := day.Min(m.Add(2), today)
				paid := &on
				if m.NextMonth() > today && i == 1 {
					paid = nil
				}
				items := [][3]any{{"ROOM", "Tiền phòng tháng " + m.VN()[3:], price}}
				if m > from {
					items = append(items, [3]any{"ELECTRIC", "Tiền điện", int64(350_000 + rng.IntN(40)*10_000)}, [3]any{"WATER", "Tiền nước", int64(80_000 + rng.IntN(8)*10_000)})
				}
				s.invoice(id, "MONTHLY", "Phiếu tháng "+m.VN()[3:], m, m.NextMonth(), m.Add(4), paid, "TRANSFER", items...)
			}
		}
		// Đang ở, sắp tới, đang dọn, đang sửa
		s.short(stay{room: "P302", status: "CHECKED_IN", source: "BOOKING", guest: s.guest("Emma Wilson", "GB", nil), from: today.Add(-1), to: today.Add(2)}, true)
		s.short(stay{room: "P401", status: "CHECKED_IN", source: "ZALO", guest: s.guest("Nguyễn Văn An", "VN", nil), from: today, to: today.Add(1)}, false)
		s.short(stay{room: "P602", status: "CHECKED_IN", source: "AIRBNB", guest: s.guest("Mateo García", "ES", nil), from: today.Add(-2), to: today, declared: true}, true)
		s.short(stay{room: "P101", status: "CONFIRMED", source: "AGODA", guest: s.guest("Lucas Martin", "FR", nil), from: today, to: today.Add(3)}, false)
		s.short(stay{room: "P301", status: "CONFIRMED", source: "ZALO", guest: s.guest("Đỗ Minh Khôi", "VN", nil), from: today.Add(3), to: today.Add(6)}, false)
		s.short(stay{room: "P602", status: "CONFIRMED", source: "AIRBNB", guest: s.guest("Chloe Dubois", "FR", nil), from: today.Add(5), to: today.Add(12)}, true)
		s.exec("UPDATE rooms SET clean_status = 'DIRTY' WHERE id = $1", s.rooms["P502"])
		s.exec("INSERT INTO room_blocks (room_id, start_date, end_date, reason) VALUES ($1,$2,$3,$4)", s.rooms["P601"], today, today.Add(3), note+": sửa máy lạnh")
		s.exec("INSERT INTO maintenances (room_id, equipment, description, due_date) VALUES ($1,'Máy lạnh',$2,$3)", s.rooms["P601"], note+": kêu to, không mát", today.Add(1))
		s.exec("INSERT INTO maintenances (room_id, equipment, description, due_date, interval_days) VALUES ($1,'Bình nóng lạnh',$2,$3,180)", s.rooms["P302"], note+": vệ sinh định kỳ", today.Add(9))
		for m := start; m <= today; m = m.NextMonth() {
			for _, e := range []struct {
				category   string
				base, vary int
			}{{"ELECTRIC_WATER", 5_200_000, 180}, {"LAUNDRY", 1_800_000, 80}, {"AMENITIES", 1_100_000, 90}, {"INTERNET", 450_000, 0}, {"OTA_FEE", 2_000_000, 150}, {"REPAIR", 500_000, 300}} {
				s.exec("INSERT INTO expenses (date, category, amount, description) VALUES ($1,$2,$3,$4)", day.Min(m.Add(4), today), e.category, e.base+rng.IntN(e.vary+1)*10_000, note)
			}
		}
		for _, p := range []struct {
			name, unit string
			price, min int
			stock      int
		}{{"Nước suối", "chai", 10_000, 24, 60}, {"Mì ly", "ly", 20_000, 10, 6}, {"Bia lon", "lon", 25_000, 12, 48}, {"Bộ bàn chải", "bộ", 0, 20, 35}} {
			id := s.id("INSERT INTO products (name, unit, sale_price, min_stock) VALUES ($1,$2,$3,$4)", p.name+" (mẫu)", p.unit, p.price, p.min)
			s.exec("INSERT INTO stock_movements (product_id, type, quantity, notes) VALUES ($1,'IN',$2,$3)", id, p.stock, note)
		}
		s.exec("INSERT INTO audit_logs (action, entity, summary) VALUES ('SAMPLE','system','Thêm dữ liệu mẫu')")
		return s.err
	})
	if err == nil {
		fmt.Println("Đã thêm dữ liệu mẫu. Xóa bằng: make clear-sample")
	}
	return err
}

func ClearSample(ctx context.Context, a *app.App) error {
	err := pgx.BeginFunc(ctx, a.Pool, func(tx pgx.Tx) error {
		const b = "(SELECT id FROM bookings WHERE code LIKE 'MAU-%')"
		const p = "(SELECT id FROM products WHERE name LIKE '%(mẫu)')"
		const g = "(SELECT id FROM guests WHERE full_name LIKE '%(mẫu)' AND notes = 'Dữ liệu mẫu')"
		for _, sql := range []string{
			"DELETE FROM maintenances m WHERE m.id IN (SELECT i.maintenance_id FROM asset_issues i JOIN booking_assets a ON a.id = i.booking_asset_id WHERE a.booking_id IN " + b + ") AND NOT EXISTS (SELECT 1 FROM expenses WHERE maintenance_id = m.id)",
			"DELETE FROM deposit_entries WHERE booking_id IN " + b, "DELETE FROM payments WHERE booking_id IN " + b, "DELETE FROM booking_charges WHERE booking_id IN " + b,
			"DELETE FROM invoices WHERE booking_id IN " + b, "DELETE FROM meter_readings WHERE booking_id IN " + b,
			"DELETE FROM stock_movements WHERE booking_id IN " + b + " OR product_id IN " + p, "DELETE FROM products WHERE name LIKE '%(mẫu)'",
			"DELETE FROM bookings WHERE code LIKE 'MAU-%'",
			// Khách mẫu đã được dùng cho booking thật thì giữ lại.
			"DELETE FROM guests WHERE id IN " + g + " AND NOT EXISTS (SELECT 1 FROM bookings WHERE primary_guest_id = guests.id) AND NOT EXISTS (SELECT 1 FROM booking_guests WHERE guest_id = guests.id)",
			"DELETE FROM expenses WHERE description LIKE 'Dữ liệu mẫu%'",
			"DELETE FROM maintenances WHERE description LIKE 'Dữ liệu mẫu%' AND NOT EXISTS (SELECT 1 FROM expenses WHERE maintenance_id = maintenances.id)",
			"DELETE FROM room_blocks WHERE reason LIKE 'Dữ liệu mẫu%'",
			"INSERT INTO audit_logs (action, entity, summary) VALUES ('CLEAR_SAMPLE','system','Xóa dữ liệu mẫu')",
		} {
			if _, err := tx.Exec(ctx, sql); err != nil {
				return fmt.Errorf("%s: %w", sql, err)
			}
		}
		return nil
	})
	if err == nil {
		fmt.Println("Đã xóa dữ liệu mẫu.")
	}
	return err
}
