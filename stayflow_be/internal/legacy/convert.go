package legacy

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// fields là các cột và giá trị của một dòng sắp ghi vào bản mới.
type fields map[string]any

type storedFile struct {
	path, id string
	sum      [32]byte
}

// converter ghi mọi thứ trong MỘT giao dịch. Lỗi đầu tiên nằm ở err, các bước sau đó tự bỏ qua.
type converter struct {
	ctx   context.Context
	tx    pgx.Tx
	q     *repo.Queries
	vault *service.Vault
	dump  *Dump
	err   error

	ids     map[string]map[int64]int64 // tên bảng cũ → mã cũ → mã mới
	names   map[string]int64           // họ tên → tài khoản, vì vài chỗ bản cũ chỉ ghi tên người làm
	owner   int64                      // quản lý đầu tiên, đứng tên cho dòng cũ không rõ ai làm
	stays   map[int64]int64            // đặt phòng ngắn ngày (mã cũ) → hóa đơn tiền phòng vừa lập
	reasons map[int64]string           // đặt phòng đã hủy (mã cũ) → lý do
	void    map[int64]string           // hóa đơn (mã mới) → lý do hủy; hủy sau cùng để số đã thu được cộng đúng
	files   []storedFile
	report  *Report
}

// Run chuyển dữ liệu rồi đối chiếu. dryRun: làm y như thật nhưng cuối cùng bỏ hết, để xem trước kết quả.
// Đối chiếu có chỗ lệch thì cũng bỏ hết và trả về báo cáo có OK = false.
func Run(ctx context.Context, pool *pgxpool.Pool, s *service.Service, dump *Dump, dryRun bool) (*Report, error) {
	vault := s.Vault()
	keep := errors.New("bỏ hết")
	report := &Report{}
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		c := &converter{ctx: ctx, tx: tx, q: repo.New(tx), vault: vault, dump: dump, ids: map[string]map[int64]int64{}, names: map[string]int64{},
			stays: map[int64]int64{}, reasons: map[int64]string{}, void: map[int64]string{}, report: report}
		if err := c.assertEmpty(); err != nil {
			return err
		}
		for _, step := range []func(){c.users, c.settings, c.rooms, c.guests, c.services, c.bookings, c.readings, c.maintenances, c.invoices, c.charges, c.payments, c.renewals, c.assets, c.daily, c.audit, c.finish} {
			if step(); c.err != nil {
				return c.err
			}
		}
		if err := c.compare(); err != nil {
			return err
		}
		if report.OK = !report.mismatch(); !report.OK || dryRun {
			return keep
		}
		return nil
	})
	s.Cache.Clear()
	if err != nil {
		undo := vault.Undo(context.WithoutCancel(ctx))
		if errors.Is(err, keep) {
			return report, undo
		}
		return nil, errors.Join(err, undo)
	}
	return report, nil
}

func (c *converter) assertEmpty() error {
	for _, t := range []string{"bookings", "guests", "invoices", "payments", "expenses"} {
		var found bool
		if err := c.tx.QueryRow(c.ctx, "SELECT EXISTS (SELECT 1 FROM "+t+")").Scan(&found); err != nil {
			return err
		}
		if found {
			return errors.New("bản mới đã có đặt phòng, khách hoặc thu chi, nên không chuyển dữ liệu cũ vào được. Hãy dùng một database mới, còn trống")
		}
	}
	return nil
}

func (c *converter) rows(table string) []row {
	if c.err != nil {
		return nil
	}
	return c.dump.rows(table, &c.err)
}

func (c *converter) note(format string, args ...any) {
	c.report.Notes = append(c.report.Notes, fmt.Sprintf(format, args...))
}

func (c *converter) exec(sql string, args ...any) {
	if c.err != nil {
		return
	}
	if _, err := c.tx.Exec(c.ctx, sql, args...); err != nil {
		c.err = fmt.Errorf("%w (%s)", err, sql)
	}
}

func (c *converter) insert(table string, f fields) {
	columns, places, args := split(f, 0)
	c.exec("INSERT INTO "+table+" ("+strings.Join(columns, ", ")+") VALUES ("+strings.Join(places, ", ")+")", args...)
}

// add ghi một dòng có mã, và nhớ mã mới của dòng cũ.
func (c *converter) add(table string, old row, f fields) (id int64) {
	if c.err != nil {
		return 0
	}
	columns, places, args := split(f, 0)
	if err := c.tx.QueryRow(c.ctx, "INSERT INTO "+table+" ("+strings.Join(columns, ", ")+") VALUES ("+strings.Join(places, ", ")+") RETURNING id", args...).Scan(&id); err != nil {
		c.err = fmt.Errorf("bảng %s, dòng cũ số %v: %w", old.table, old.cells["id"], err)
		return 0
	}
	c.remember(old, id)
	return id
}

func (c *converter) remember(old row, id int64) {
	if c.ids[old.table] == nil {
		c.ids[old.table] = map[int64]int64{}
	}
	c.ids[old.table][old.int("id")] = id
}

func (c *converter) update(table string, id int64, f fields) {
	columns, places, args := split(f, 1)
	for i := range columns {
		columns[i] += " = " + places[i]
	}
	c.exec("UPDATE "+table+" SET "+strings.Join(columns, ", ")+" WHERE id = $1", append([]any{id}, args...)...)
}

func split(f fields, skip int) (columns, places []string, args []any) {
	columns = slices.Sorted(maps.Keys(f))
	for i, k := range columns {
		places = append(places, fmt.Sprintf("$%d", i+1+skip))
		args = append(args, f[k])
	}
	return
}

// ref đổi mã cũ sang mã mới. Mã cũ trỏ vào dòng không có thì là lỗi, không đoán.
func (c *converter) ref(table string, old int64) int64 {
	id, ok := c.ids[table][old]
	if !ok && c.err == nil {
		c.err = fmt.Errorf("dữ liệu cũ trỏ tới %s số %d nhưng không có dòng đó", table, old)
	}
	return id
}

func (c *converter) refOrNil(table string, old *int64) *int64 {
	if old == nil {
		return nil
	}
	id := c.ref(table, *old)
	return &id
}

func (c *converter) userNamed(name string) *int64 {
	if id, ok := c.names[name]; ok && name != "" {
		return &id
	}
	return nil
}

// store cất một file của bản cũ. File đã mất trên đĩa thì ghi vào báo cáo rồi đi tiếp.
func (c *converter) store(path, kind string, owner fields) *string {
	if c.err != nil || path == "" {
		return nil
	}
	data := c.open(path)
	if data == nil {
		return nil
	}
	id, mime, err := c.vault.Put(c.ctx, data)
	if err != nil {
		c.err = fmt.Errorf("file %s: %w", path, err)
		return nil
	}
	c.files = append(c.files, storedFile{path, id, sha256.Sum256(data)})
	f := fields{"id": id, "kind": kind, "mime": mime, "size": len(data)}
	maps.Copy(f, owner)
	c.insert("files", f)
	return &id
}

func (c *converter) open(path string) []byte {
	data, err := c.dump.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		c.report.missing++
		c.note("Không thấy file %s trong bản cũ nên không chuyển được.", path)
		return nil
	}
	if err != nil && c.err == nil {
		c.err = fmt.Errorf("file %s: %w", path, err)
	}
	return data
}

// ───────────── Tài khoản, cấu hình ─────────────

func (c *converter) users() {
	roles := map[string]int64{}
	for old, code := range map[string]string{"ADMIN": "OWNER", "VIEWER": "VIEWER", "GRANT": "OPERATOR"} {
		r, err := c.q.GetRoleByCode(c.ctx, code)
		if err != nil {
			c.err = err
			return
		}
		roles[old] = r.ID
	}
	var kept []int64
	for _, u := range c.rows("User") {
		role, ok := roles[u.str("role")]
		if !ok {
			u.fail("role", "vai trò lạ")
			return
		}
		f := fields{"password_hash": u.str("passwordHash"), "full_name": u.str("fullName"), "role_id": role, "is_active": u.yes("isActive"), "must_change_password": u.yes("mustChangePassword"), "last_login_at": u.timeOrNil("lastLoginAt")}
		var id int64
		err := c.tx.QueryRow(c.ctx, "SELECT id FROM users WHERE username = $1", u.str("username")).Scan(&id)
		switch {
		case err == nil: // 4 tài khoản tạo sẵn trùng tên với bản cũ: dùng lại, theo mật khẩu của bản cũ
			c.update("users", id, f)
			c.exec("DELETE FROM sessions WHERE user_id = $1", id)
			c.remember(u, id)
		case errors.Is(err, pgx.ErrNoRows):
			f["username"], f["created_at"] = u.str("username"), u.time("createdAt")
			id = c.add("users", u, f)
		default:
			c.err = err
			return
		}
		kept = append(kept, id)
		if _, ok := c.names[u.str("fullName")]; !ok {
			c.names[u.str("fullName")] = id
		}
		if c.owner == 0 && u.str("role") == "ADMIN" && u.yes("isActive") {
			c.owner = id
		}
	}
	if c.err == nil && c.owner == 0 {
		c.err = errors.New("bản cũ không có tài khoản quản lý nào đang dùng")
	}
	if c.err != nil {
		return
	}
	// Tài khoản tạo sẵn như manage có mật khẩu mà ai xem mã nguồn cũng biết. Đã có quản lý thật thì khóa nó lại.
	rows, err := c.tx.Query(c.ctx, "UPDATE users SET is_active = false WHERE is_active AND last_login_at IS NULL AND id <> ALL($1) RETURNING username", kept)
	if err == nil {
		var locked []string
		if locked, err = pgx.CollectRows(rows, pgx.RowTo[string]); len(locked) > 0 {
			c.note("Đã khóa tài khoản tạo sẵn chưa ai dùng: %s. Mọi người đăng nhập bằng tên và mật khẩu của bản cũ.", strings.Join(locked, ", "))
		}
	}
	c.err = err
	past := 0
	for _, g := range c.rows("RoleGrant") {
		if g.timeOrNil("revokedAt") != nil || g.time("endsAt").Before(time.Now()) {
			past++
			continue
		}
		c.add("role_grants", g, fields{"user_id": c.ref("User", g.int("userId")), "role_id": roles["GRANT"], "starts_at": g.time("startsAt"), "ends_at": g.time("endsAt"), "granted_by": c.ref("User", g.int("grantedById")), "created_at": g.time("createdAt")})
	}
	if past > 0 {
		c.note("%d lần ủy quyền đã hết hạn hoặc đã thu lại không chuyển sang, chỉ còn trong Nhật ký.", past)
	}
}

// Chỗ điền tự động trong câu chữ của phiếu xác nhận.
var tokens = strings.NewReplacer("{Tên khách}", "{ten_khach}", "{Mã đặt phòng}", "{ma}", "{Số phòng}", "{phong}", "{Ngày nhận}", "{ngay_nhan}", "{Ngày trả}", "{ngay_tra}", "{Tên cơ sở}", "{co_so}", "{Điện thoại}", "{dien_thoai}")

func (c *converter) settings() {
	list := c.rows("Setting")
	if len(list) == 0 {
		return
	}
	s := list[0]
	var tiers []struct {
		MaxNights int   `json:"maxNights"`
		Percent   int64 `json:"percent"`
	}
	s.json("oddMonthTiers", &tiers)
	out := []service.Tier{}
	for _, t := range tiers {
		out = append(out, service.Tier{MaxNights: t.MaxNights, Percent: t.Percent})
	}
	raw, _ := json.Marshal(out) // toàn số nguyên nên không lỗi được
	c.update("settings", 1, fields{"property_name": s.str("propertyName"), "property_address": s.str("propertyAddress"), "contact_phone": s.str("contactPhone"), "check_in_time": s.str("checkInTime"), "check_out_time": s.str("checkOutTime"),
		"weekend_days": numbers(s, "weekendDays"), "odd_month_tiers": string(raw), "bank_bin": s.str("bankBin"), "bank_account_no": s.str("bankAccountNo"), "bank_account_name": s.str("bankAccountName"),
		"electric_unit_price": s.intOrNil("electricUnitPrice"), "water_unit_price": s.intOrNil("waterUnitPrice"), "id_photo_retention_months": s.int("idPhotoRetentionMonths")})
	enc := c.vault.OwnerID(s.str("ownerIdNumber"))
	c.update("contract_settings", 1, fields{"owner_name": s.str("ownerName"), "owner_id_enc": enc, "owner_id_issued_on": s.dayOrNil("ownerIdIssueDate"), "owner_id_issued_by": s.str("ownerIdIssuePlace"), "owner_address": s.str("ownerAddress"), "terms_vi": s.str("contractTermsVi"), "terms_en": s.str("contractTermsEn")})
	confirm := fields{}
	for to, from := range map[string]string{"title": "confirmTitle", "greeting": "confirmGreeting", "closing": "confirmClosing", "cancel": "cancelPolicy"} {
		confirm[to+"_vi"], confirm[to+"_en"] = tokens.Replace(s.str(from+"Vi")), tokens.Replace(s.str(from+"En"))
	}
	c.update("confirm_template", 1, confirm)
	for table, columns := range map[string][2]string{"site_content": {"house_rules", "houseRules"}, "guest_info": {"guide", "arrivalGuide"}} {
		for _, lang := range []string{"Vi", "En"} {
			if text := s.str(columns[1] + lang); text != "" { // bản cũ để trống thì giữ câu có sẵn của bản mới
				c.update(table, 1, fields{columns[0] + "_" + strings.ToLower(lang): text})
			}
		}
	}

	config := map[string]string{"tax.code": s.str("taxCode"), "tax.year_threshold": fmt.Sprint(s.int("taxThreshold"))}
	days := numbers(s, "permitRemindDays")
	slices.SortFunc(days, func(a, b int32) int { return int(b - a) })
	for i, key := range []string{"notice.permit_days", "notice.permit_days_2", "notice.permit_days_3"} {
		if len(days) > 0 {
			config[key] = fmt.Sprint(days[min(i, len(days)-1)])
		}
	}
	if len(days) > 3 {
		c.note("Bản cũ có %d mốc nhắc hạn tạm trú, bản mới dùng 3 mốc sớm nhất.", len(days))
	}
	var tax struct {
		TaxName, TaxAddress, WardCode, WardName, ProvinceCode, ProvinceName, OfficeCode, OfficeName, PlaceCode, PlaceName, StartDate, LongTermAs string
	}
	s.json("taxProfile", &tax)
	config["tax.owner_name"] = tax.TaxName
	var start *day.Day
	if tax.StartDate != "" {
		d := day.Day(tax.StartDate)
		start = &d
	}
	c.update("tax_profile", 1, fields{"address": tax.TaxAddress, "ward_code": tax.WardCode, "ward_name": tax.WardName, "province_code": tax.ProvinceCode, "province_name": tax.ProvinceName, "office_code": tax.OfficeCode, "office_name": tax.OfficeName,
		"place_code": cmp.Or(tax.PlaceCode, "00001"), "place_name": tax.PlaceName, "start_date": start, "long_term_as": cmp.Or(tax.LongTermAs, "SEPARATE")})
	for key, value := range config {
		if value != "" {
			c.exec("UPDATE config_values SET value = $2, updated_at = now() WHERE key = $1", key, value)
		}
	}
	prefixes := map[string]string{}
	s.json("codePrefixes", &prefixes)
	c.exec("UPDATE lookups SET code_prefix = COALESCE($1::jsonb ->> code, 'SF') WHERE kind = 'SOURCE'", prefixes)

	for column, slot := range map[string]string{"logoPath": "LOGO", "coverPath": "SLIP_COVER"} {
		if path := s.str(column); path != "" && c.err == nil {
			if data := c.open(path); data != nil {
				c.err = c.vault.PutSlipPicture(c.ctx, c.q, slot, data)
			}
		}
	}
	if s.str("mailUser") != "" {
		c.note("Email gửi thư xác nhận phải nhập lại trong file cấu hình của bản mới. Mật khẩu email không được chép sang.")
	}
	if s.str("privacyNoticeVi")+s.str("privacyNoticeEn") != "" {
		c.note("Thông báo về dữ liệu cá nhân bạn tự viết không chuyển sang, vì bản mới tự soạn mục này.")
	}
	if s.str("backupRemoteDir") != "" {
		c.note("Thư mục sao lưu thứ hai (Google Drive) phải chọn lại trong file cấu hình của bản mới.")
	}
}

func numbers(r row, column string) (out []int32) {
	for p := range strings.SplitSeq(r.str(column), ",") {
		if p = strings.TrimSpace(p); p != "" {
			var n int32
			if _, err := fmt.Sscan(p, &n); err != nil {
				r.fail(column, err)
			}
			out = append(out, n)
		}
	}
	return out
}

// ───────────── Phòng, khách, dịch vụ ─────────────

func (c *converter) rooms() {
	have, err := c.q.ListRooms(c.ctx)
	if err != nil {
		c.err = err
		return
	}
	byNumber, position := map[string]repo.Room{}, map[int64]int32{}
	for _, r := range have {
		byNumber[r.RoomNumber] = r
		position[int64(r.Floor)] = max(position[int64(r.Floor)], r.Position)
	}
	for _, r := range c.rows("Room") {
		floor := r.int("floor")
		f := fields{"floor": floor, "room_type": r.str("roomType"), "max_guests": r.int("maxGuests"), "daily_price": r.int("dailyPrice"), "weekend_price": r.int("weekendPrice"), "monthly_price": r.int("monthlyPrice"),
			"clean_status": r.str("cleanStatus"), "notes": r.str("notes")}
		old, ok := byNumber[r.str("roomNumber")]
		if !ok || int64(old.Floor) != floor {
			position[floor]++
			f["position"] = position[floor]
		}
		id := old.ID
		if ok {
			c.update("rooms", id, f)
			c.remember(r, id)
			delete(byNumber, old.RoomNumber)
		} else {
			f["room_number"], f["created_at"] = r.str("roomNumber"), r.time("createdAt")
			id = c.add("rooms", r, f)
		}
		if code := c.vault.DoorCode(id, r.str("doorCode")); code != nil {
			c.update("rooms", id, fields{"door_code_enc": code})
		}
		c.exec(`INSERT INTO lookups (kind, position, code, name_vi) SELECT 'ROOM_TYPE', COALESCE(max(position), 0) + 1, 'OLD_' || $2::bigint, $1::text FROM lookups WHERE kind = 'ROOM_TYPE'
			HAVING NOT bool_or(name_vi = $1::text)`, r.str("roomType"), id)
	}
	if len(byNumber) > 0 {
		c.note("Bản cũ không có phòng %s nên các phòng này giữ như bản mới tạo sẵn.", strings.Join(slices.Sorted(maps.Keys(byNumber)), ", "))
	}
	for _, r := range c.rows("RoomRate") {
		c.insert("room_rates", fields{"room_id": c.ref("Room", r.int("roomId")), "date": r.day("date"), "price": r.int("price"), "label": r.str("label")})
	}
	c.blocks()
	order := map[int64]int{}
	for _, r := range c.rows("RoomAsset") {
		room := c.ref("Room", r.int("roomId"))
		c.add("room_assets", r, fields{"room_id": room, "position": order[room], "name": r.str("name"), "name_en": r.str("nameEn"), "quantity": r.int("quantity"), "condition": r.str("condition"), "price": r.int("price"), "note": r.str("note")})
		order[room]++
	}
}

// blocks: bản mới không cho hai lần khóa của một phòng trùng ngày, nên gộp các lần trùng nhau.
func (c *converter) blocks() {
	type block struct {
		room       int64
		start, end day.Day
		reason     string
	}
	var list []block
	for _, r := range c.rows("RoomBlock") {
		list = append(list, block{c.ref("Room", r.int("roomId")), r.day("startDate"), r.day("endDate"), r.str("reason")})
	}
	slices.SortStableFunc(list, func(a, b block) int { return cmp.Or(cmp.Compare(a.room, b.room), cmp.Compare(a.start, b.start)) })
	var out []block
	for _, b := range list {
		if n := len(out) - 1; n >= 0 && out[n].room == b.room && b.start < out[n].end {
			out[n].end = day.Max(out[n].end, b.end)
			if !strings.Contains(out[n].reason, b.reason) {
				out[n].reason += "; " + b.reason
			}
			continue
		}
		out = append(out, b)
	}
	for _, b := range out {
		c.insert("room_blocks", fields{"room_id": b.room, "start_date": b.start, "end_date": b.end, "reason": b.reason})
	}
	if n := len(list) - len(out); n > 0 {
		c.note("%d lần khóa phòng trùng ngày nhau đã được gộp lại.", n)
	}
}

func (c *converter) guests() {
	for _, g := range c.rows("Guest") {
		enc, hash := c.vault.GuestID(g.str("idNumber"))
		id := c.add("guests", g, fields{"full_name": g.str("fullName"), "gender": g.str("gender"), "date_of_birth": g.dayOrNil("dateOfBirth"), "nationality": g.str("nationality"), "id_type": g.str("idType"), "id_number_enc": enc, "id_number_hash": hash,
			"id_issued_on": g.dayOrNil("idIssueDate"), "id_issued_by": g.str("idIssuePlace"), "id_expiry": g.dayOrNil("idExpiry"), "permanent_address": g.str("permanentAddress"), "residence_permit_type": g.str("residencePermitType"),
			"residence_permit_expiry": g.dayOrNil("residencePermitExpiry"), "phone": g.str("phone"), "email": g.str("email"), "license_plate": g.str("licensePlate"), "notes": g.str("notes"), "created_at": g.time("createdAt"), "updated_at": g.time("updatedAt")})
		c.store(g.str("idFrontPath"), "ID_FRONT", fields{"guest_id": id})
		c.store(g.str("idBackPath"), "ID_BACK", fields{"guest_id": id})
	}
}

var units = map[string]string{"TURN": "lượt", "DAY": "ngày", "HOUR": "giờ", "PERSON": "người", "KG": "kg", "ITEM": "cái", "CAN": "lon", "BOTTLE": "chai", "MEAL": "suất"}

func (c *converter) services() {
	list := c.rows("Service")
	if len(list) == 0 {
		return
	}
	// Bản mới có sẵn vài dịch vụ gợi ý. Bản cũ đã có bảng giá riêng thì tắt chúng đi, để không tính nhầm giá cho khách.
	c.exec("UPDATE services SET is_active = false, auto_add = false")
	c.note("Bảng giá dịch vụ lấy theo bản cũ. Các dịch vụ gợi ý có sẵn của bản mới đang tắt, cần thì bật lại ở mục Dịch vụ.")
	for _, s := range list {
		f := fields{"name_en": s.str("nameEn"), "unit": cmp.Or(units[s.str("unit")], s.str("unit")), "price": s.int("price"), "is_active": s.yes("isActive"), "billing": "USE"}
		var id int64
		if c.err == nil {
			c.err = c.tx.QueryRow(c.ctx, "SELECT COALESCE(min(id), 0) FROM services WHERE name_vi = $1 AND id <> ALL($2)", s.str("name"), slices.Collect(maps.Values(c.ids["Service"]))).Scan(&id)
		}
		if id > 0 {
			c.update("services", id, f)
			c.remember(s, id)
			continue
		}
		f["name_vi"] = s.str("name")
		c.add("services", s, f)
	}
}

// ───────────── Đặt phòng ─────────────

func short(b row) bool     { return b.str("type") == "SHORT_TERM" }
func cancelled(b row) bool { return b.str("status") == "CANCELLED" || b.str("status") == "NO_SHOW" }

func (c *converter) bookings() {
	cancelledOn := map[int64]day.Day{}
	for _, x := range c.rows("BookingChange") {
		if t := x.str("type"); t == "CANCEL" || t == "NO_SHOW" {
			cancelledOn[x.int("bookingId")], c.reasons[x.int("bookingId")] = day.Of(x.time("createdAt")), strings.TrimSpace(x.str("notes"))
		}
	}
	for _, b := range c.rows("Booking") {
		old := b.int("id")
		f := fields{"code": b.str("code"), "room_id": c.ref("Room", b.int("roomId")), "primary_guest_id": c.ref("Guest", b.int("primaryGuestId")), "type": b.str("type"), "source": b.str("source"), "external_id": b.str("externalId"),
			"check_in": b.day("checkInDate"), "check_out": b.day("checkOutDate"), "actual_check_in_at": b.timeOrNil("actualCheckInAt"), "actual_check_out_at": b.timeOrNil("actualCheckOutAt"), "monthly_price": b.intOrNil("monthlyPrice"),
			"deposit_required": b.int("depositRequired"), "status": b.str("status"), "notes": b.str("notes"), "created_at": b.time("createdAt"), "updated_at": b.time("updatedAt"),
			"confirm_sent_at": b.timeOrNil("confirmSentAt"), "confirm_sent_by": c.userNamed(b.str("confirmSentBy")), "assets_checked_at": b.timeOrNil("assetsCheckedAt"), "assets_checked_by": c.userNamed(b.str("assetsCheckedBy"))}
		if b.timeOrNil("confirmSentAt") != nil {
			f["confirm_sent_via"] = map[bool]string{true: "HAND", false: "EMAIL"}[b.str("confirmSentTo") == ""]
		}
		if cancelled(b) {
			if d, ok := cancelledOn[old]; ok {
				f["cancelled_on"] = d
			} else {
				f["cancelled_on"] = day.Of(b.time("updatedAt"))
			}
			if why := c.reasons[old]; why != "" {
				f["notes"] = strings.TrimSpace(b.str("notes") + "\nLý do hủy: " + why)
			}
		}
		id := c.add("bookings", b, f)
		c.store(b.str("contractPath"), "CONTRACT", fields{"booking_id": id})
	}
	for _, g := range c.rows("BookingGuest") {
		c.add("booking_guests", g, fields{"booking_id": c.ref("Booking", g.int("bookingId")), "guest_id": c.ref("Guest", g.int("guestId")), "arrived_at": g.timeOrNil("arrivedAt"), "left_at": g.timeOrNil("leftAt"), "declared_at": g.timeOrNil("declaredAt"),
			"declared_by": c.refOrNil("User", g.intOrNil("declaredById")), "declaration_ref": g.str("declarationRef"), "permit_reminded_at": g.timeOrNil("permitRemindedAt"), "permit_reminded_for": g.dayOrNil("permitRemindedFor"), "permit_reminded_by": c.userNamed(g.str("permitRemindedBy"))})
	}
	for _, n := range c.rows("BookingNight") {
		c.insert("booking_nights", fields{"booking_id": c.ref("Booking", n.int("bookingId")), "date": n.day("date"), "price": n.int("price")})
	}
	for _, x := range c.rows("BookingChange") {
		kind, before, after := change(x)
		if kind != "" {
			c.add("booking_changes", x, fields{"booking_id": c.ref("Booking", x.int("bookingId")), "type": kind, "old_value": before, "new_value": after, "notes": x.str("notes"), "created_at": x.time("createdAt")})
		}
	}
	off := 0
	for _, f := range c.rows("BookingFee") {
		if !f.yes("isActive") {
			off++
			continue
		}
		c.add("booking_fees", f, fields{"booking_id": c.ref("Booking", f.int("bookingId")), "name": f.str("name"), "amount": f.int("amount")})
	}
	if off > 0 {
		c.note("%d khoản phí hằng tháng đã ngừng thu không chuyển sang. Các phiếu cũ vẫn giữ nguyên số tiền.", off)
	}
	moved := map[int64]bool{}
	for _, r := range c.rows("BookingRoom") {
		if _, ok := moved[r.int("bookingId")]; ok {
			moved[r.int("bookingId")] = true
		} else {
			moved[r.int("bookingId")] = false
		}
	}
	n := 0
	for _, yes := range moved {
		if yes {
			n++
		}
	}
	if n > 0 {
		c.note("%d đặt phòng từng đổi phòng giữa chừng: bản mới tính theo phòng ở cuối cùng. Ngày đổi và phòng cũ vẫn xem được trong từng đặt phòng.", n)
	}
}

var twoDates = regexp.MustCompile(`^(\d{2})/(\d{2})/(\d{4}) đến (\d{2})/(\d{2})/(\d{4})$`)

// change đổi một dòng lịch sử thay đổi. Hủy và không tới thì trả về rỗng, vì bản mới ghi việc đó trong chính đặt phòng.
func change(x row) (kind, before, after string) {
	before, after = x.str("oldValue"), x.str("newValue")
	switch kind = x.str("type"); kind {
	case "CANCEL", "NO_SHOW":
		return "", "", ""
	case "CHANGE_PRICE":
		return "PRICE", before, after
	case "EXTEND", "SHORTEN":
		a, b := twoDates.FindStringSubmatch(before), twoDates.FindStringSubmatch(after)
		if a == nil || b == nil || a[1]+a[2]+a[3] != b[1]+b[2]+b[3] {
			return "DATES", before, after
		}
		return kind, a[6] + "-" + a[5] + "-" + a[4], b[6] + "-" + b[5] + "-" + b[4]
	}
	return
}

// readings: bản mới tính điện nước theo thứ tự mã, nên ghi theo ngày đọc. Lần chỉ đọc một đồng hồ thì đồng hồ kia giữ số trước đó.
func (c *converter) readings() {
	list := c.rows("UtilityReading")
	slices.SortStableFunc(list, func(a, b row) int { return cmp.Compare(a.day("readDate"), b.day("readDate")) })
	left := map[int64]int{}
	for _, r := range list {
		if b := r.intOrNil("bookingId"); b != nil {
			left[*b]++
		}
	}
	type pair struct{ electric, water float64 }
	last, seen, orphans := map[int64]pair{}, map[int64]bool{}, 0
	for _, r := range list {
		old := r.intOrNil("bookingId")
		if old == nil {
			orphans++
			continue
		}
		b := *old
		left[b]--
		now := last[b]
		if v := r.floatOrNil("electric"); v != nil {
			now.electric = *v
		}
		if v := r.floatOrNil("water"); v != nil {
			now.water = *v
		}
		last[b] = now
		kind := r.str("kind")
		switch {
		case kind == "METER_OLD_END" || kind == "MOVE_OUT" && left[b] > 0: // còn ghi tiếp nghĩa là chuyển phòng, không phải trả phòng
			kind = "OLD_END"
		case kind == "METER_NEW_START" || kind == "MOVE_IN" && seen[b]:
			kind = "NEW_START"
		}
		seen[b] = true
		owner := fields{"booking_id": c.ref("Booking", b)}
		c.add("meter_readings", r, fields{"room_id": c.ref("Room", r.int("roomId")), "booking_id": owner["booking_id"], "read_date": r.day("readDate"), "kind": kind, "electric": now.electric, "water": now.water, "created_at": r.time("createdAt"),
			"electric_photo": c.store(r.str("photoPath"), "METER", owner), "water_photo": c.store(r.str("waterPhotoPath"), "METER", owner)})
	}
	if orphans > 0 {
		c.note("%d lần đọc đồng hồ không gắn với khách nào không chuyển sang.", orphans)
	}
}

func (c *converter) maintenances() {
	for _, m := range c.rows("Maintenance") {
		c.add("maintenances", m, fields{"room_id": c.refOrNil("Room", m.intOrNil("roomId")), "equipment": m.str("equipment"), "description": m.str("description"), "status": m.str("status"), "due_date": m.dayOrNil("nextDueDate"),
			"interval_days": m.intOrNil("intervalDays"), "performed_date": m.dayOrNil("performedDate"), "created_at": m.time("reportedAt"), "updated_at": m.time("updatedAt")})
	}
	for _, e := range c.rows("Expense") {
		c.add("expenses", e, fields{"date": e.day("date"), "category": e.str("category"), "amount": e.int("amount"), "room_id": c.refOrNil("Room", e.intOrNil("roomId")), "maintenance_id": c.refOrNil("Maintenance", e.intOrNil("maintenanceId")), "description": e.str("description"), "created_at": e.time("createdAt")})
	}
}

// ───────────── Phụ lục, tài sản, việc hằng ngày ─────────────

func (c *converter) renewals() {
	for _, r := range c.rows("LeaseRenewal") {
		booking := c.ref("Booking", r.int("bookingId"))
		c.add("booking_renewals", r, fields{"booking_id": booking, "number": r.int("number"), "sign_date": r.day("signDate"), "room_number": r.str("roomNumber"), "old_check_out": r.day("oldCheckOut"), "new_check_out": r.day("newCheckOut"),
			"old_price": r.int("oldPrice"), "new_price": r.int("newPrice"), "price_from": day.Day(r.str("priceFrom") + "-01"), "old_deposit": r.int("oldDeposit"), "new_deposit": r.int("newDeposit"),
			"signed_file_id": c.store(r.str("signedPath"), "ADDENDUM", fields{"booking_id": booking}), "created_by": c.userNamed(r.str("createdBy")), "created_at": r.time("createdAt"), "cancelled_at": r.timeOrNil("cancelledAt")})
	}
}

func (c *converter) assets() {
	for _, a := range c.rows("BookingAsset") {
		c.add("booking_assets", a, fields{"booking_id": c.ref("Booking", a.int("bookingId")), "room_id": c.ref("Room", a.int("roomId")), "asset_id": c.refOrNil("RoomAsset", a.intOrNil("assetId")), "name": a.str("name"), "name_en": a.str("nameEn"),
			"quantity": a.int("quantity"), "condition": a.str("condition"), "price": a.int("price"), "note": a.str("note")})
	}
	for _, i := range c.rows("AssetIssue") {
		c.add("asset_issues", i, fields{"booking_asset_id": c.ref("BookingAsset", i.int("bookingAssetId")), "kind": i.str("kind"), "quantity": i.int("quantity"), "note": i.str("note"), "charge_id": c.refOrNil("BookingExtra", i.intOrNil("extraId")),
			"maintenance_id": c.refOrNil("Maintenance", i.intOrNil("maintenanceId")), "created_at": i.time("createdAt")})
	}
}

func (c *converter) daily() {
	for _, l := range c.rows("CleaningLog") {
		c.add("cleaning_logs", l, fields{"room_id": c.ref("Room", l.int("roomId")), "user_id": c.ref("User", l.int("userId")), "cleaned_at": l.time("cleanedAt")})
	}
	for _, l := range c.rows("LostItem") {
		c.add("lost_items", l, fields{"room_id": c.ref("Room", l.int("roomId")), "booking_id": c.refOrNil("Booking", l.intOrNil("bookingId")), "description": l.str("description"), "found_date": day.Of(l.time("foundAt")), "returned_at": l.timeOrNil("returnedAt"), "created_at": l.time("foundAt")})
	}
	for _, n := range c.rows("Note") {
		c.add("shared_notes", n, fields{"content": n.str("content"), "created_by": c.ref("User", n.int("createdById")), "created_at": n.time("createdAt"), "done_by": c.refOrNil("User", n.intOrNil("doneById")), "done_at": n.timeOrNil("doneAt")})
	}
	rooms, homes := map[string]int64{}, map[int64]int64{}
	for _, r := range c.rows("Room") {
		rooms[r.str("roomNumber")] = c.ref("Room", r.int("id"))
	}
	for _, b := range c.rows("Booking") {
		homes[b.int("id")] = c.ref("Room", b.int("roomId"))
	}
	for _, v := range c.rows("Visitor") {
		enc, hash := c.vault.VisitorID(v.str("idNumber"))
		id := c.add("visitors", v, fields{"booking_id": c.ref("Booking", v.int("bookingId")), "room_id": cmp.Or(rooms[v.str("roomNumber")], homes[v.int("bookingId")]), "full_name": v.str("fullName"), "id_type": v.str("idType"), "id_number_enc": enc, "id_number_hash": hash,
			"phone": v.str("phone"), "notes": v.str("notes"), "arrived_at": v.time("arrivedAt"), "left_at": v.timeOrNil("leftAt"), "recorded_by": c.refOrNil("User", v.intOrNil("recordedById"))})
		c.store(v.str("idFrontPath"), "ID_FRONT", fields{"visitor_id": id})
		c.store(v.str("idBackPath"), "ID_BACK", fields{"visitor_id": id})
	}
	for _, r := range c.rows("DataRequest") {
		c.add("data_requests", r, fields{"guest_id": c.refOrNil("Guest", r.intOrNil("guestId")), "person_name": r.str("personName"), "contact": r.str("contact"), "kind": r.str("kind"), "received_date": r.day("receivedDate"), "note": r.str("note"), "acked_at": r.timeOrNil("ackedAt"),
			"extended": r.yes("extended"), "done_at": r.timeOrNil("doneAt"), "done_by": c.userNamed(r.str("doneBy")), "result": r.str("result"), "created_at": r.time("createdAt")})
	}
	for _, b := range c.rows("UtilityBill") {
		c.add("utility_bills", b, fields{"month": day.Day(fmt.Sprintf("%04d-%02d-01", b.int("year"), b.int("month"))), "type": b.str("type"), "usage": b.float("totalUsage"), "amount": b.int("totalAmount"), "created_at": b.time("createdAt")})
	}
	for _, t := range c.rows("TaxForm") {
		var in struct {
			Lodging, Goods, PlatformSelf, PlatformPaid, Rental *int64
			WithheldVat, WithheldPit, Amend                    int64
			Note                                               string
		}
		t.json("data", &in)
		c.insert("tax_forms", fields{"year": t.int("year"), "period": t.str("period"), "lodging": in.Lodging, "goods": in.Goods, "platform_self": in.PlatformSelf, "platform_paid": in.PlatformPaid, "rental": in.Rental,
			"withheld_vat": in.WithheldVat, "withheld_pit": in.WithheldPit, "amend": in.Amend, "note": in.Note, "updated_at": t.time("updatedAt")})
	}
}

// ───────────── Nhật ký ─────────────

var entities = map[string]string{"Setting": "settings", "Room": "rooms", "RoomRate": "room_rates", "Service": "services", "Guest": "guests", "Booking": "bookings", "DepositEntry": "deposit_entries", "Invoice": "invoices", "Payment": "payments", "Visitor": "visitors",
	"Expense": "expenses", "UtilityBill": "utility_bills", "Maintenance": "maintenances", "LostItem": "lost_items", "Note": "shared_notes", "DataRequest": "data_requests", "RoleGrant": "role_grants", "TaxForm": "tax_forms", "User": "users"}

func (c *converter) audit() {
	for _, a := range c.rows("AuditLog") {
		f := fields{"user_id": nil, "via_grant": a.yes("viaGrant"), "action": a.str("action"), "entity": cmp.Or(entities[a.str("entity")], strings.ToLower(a.str("entity"))), "entity_id": "", "summary": a.str("summary"), "created_at": a.time("createdAt")}
		if u := a.intOrNil("userId"); u != nil {
			f["user_id"] = c.refOrNil("User", u)
		}
		var old int64
		if _, err := fmt.Sscan(a.str("entityId"), &old); err == nil {
			if id, ok := c.ids[a.str("entity")][old]; ok { // dòng đã xóa ở bản cũ thì thôi, câu tóm tắt vẫn đủ nghĩa
				f["entity_id"] = fmt.Sprint(id)
			}
		}
		c.add("audit_logs", a, f)
	}
}

func (c *converter) finish() {
	sample := 0
	for _, b := range c.rows("Booking") {
		if strings.HasPrefix(b.str("code"), "MAU-") {
			sample++
		}
	}
	if sample > 0 {
		c.note("Trong bản cũ có %d đặt phòng là dữ liệu mẫu (mã bắt đầu bằng MAU-). Chúng cũng được chuyển sang.", sample)
	}
	if c.err == nil {
		var owed, amount int64
		c.err = c.tx.QueryRow(c.ctx, "SELECT count(*), COALESCE(sum(paid - total), 0)::bigint FROM invoices WHERE status <> 'VOID' AND paid > total").Scan(&owed, &amount)
		if owed > 0 {
			c.note("%d hóa đơn đang ghi khách trả dư, tổng %d đồng. Đã trả lại khách rồi thì mở hóa đơn và bấm Hoàn tiền để ghi nhận.", owed, amount)
		}
	}
	if c.err == nil {
		c.err = c.q.InsertAudit(c.ctx, repo.InsertAuditParams{Action: "IMPORT_OLD", Entity: "system", Summary: fmt.Sprintf("Chuyển dữ liệu từ bản cũ: %d đặt phòng, %d khách, %d lần thu tiền", len(c.dump.Tables["Booking"]), len(c.dump.Tables["Guest"]), len(c.dump.Tables["Payment"]))})
	}
}
