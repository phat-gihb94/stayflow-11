// Package backup: sao lưu và khôi phục toàn bộ dữ liệu, không cần pg_dump.
//
// Một bản sao lưu (.sfb) là tar.gz chứa manifest.json và mỗi bảng một file, mã hóa AES-256-GCM
// bằng khóa con của security.encryption_key. File đính kèm vốn đã mã hóa nên chép riêng vào thư mục files/.
package backup

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Tables theo thứ tự khóa ngoại: bảng được tham chiếu đứng trước. Test so danh sách này với database thật.
var Tables = []string{"permissions", "roles", "role_permissions", "users", "role_grants", "settings", "audit_logs", "counters", "lookups", "rooms", "room_assets", "room_amenities", "room_specs", "price_events", "room_rates", "room_blocks",
	"cleaning_logs", "guests", "bookings", "booking_guests", "booking_nights", "booking_changes", "booking_fees", "visitors", "data_requests", "posts", "files", "booking_renewals", "post_photos", "room_photos", "site_content", "meter_readings", "invoices", "invoice_items",
	"payments", "deposit_entries", "maintenances", "expenses", "products", "stock_movements", "booking_charges", "booking_assets", "asset_issues", "utility_bills", "shared_notes", "lost_items", "tax_profile", "tax_forms",
	"guest_info", "guest_links", "message_templates", "services", "booking_requests", "translations", "config_values", "site_photos", "site_slides", "faqs", "contract_settings", "confirm_template"}

// Initial: bảng có sẵn nội dung ban đầu do migration tạo. Khôi phục bản sao lưu cũ chưa có các bảng này thì giữ nguyên nội dung đang có.
var Initial = []string{"lookups", "site_content", "guest_info", "message_templates", "translations", "config_values", "site_photos", "faqs", "contract_settings", "confirm_template", "tax_profile"}

// Skipped: dữ liệu tạm, không đưa vào bản sao lưu.
var Skipped = []string{"sessions", "login_attempts", "goose_db_version"}

type Manifest struct {
	CreatedAt     time.Time        `json:"created_at"`
	SchemaVersion int64            `json:"schema_version"`
	Counts        map[string]int64 `json:"counts"`
	// Tên cột lúc sao lưu, nhờ đó bản cũ vẫn khôi phục được sau khi app thêm bảng hoặc thêm cột mới.
	Columns map[string][]string `json:"columns"`
}

type Info struct {
	Name      string    `json:"name"`
	Size      int64     `json:"size"`
	CreatedAt time.Time `json:"created_at"`
}

type Manager struct {
	cfg       config.Backup
	uploads   storage.Store
	remote    storage.Store // bucket S3 cho bản thứ hai, có thể nil
	pool      *pgxpool.Pool
	box       *cryptox.Box
	mu        sync.Mutex
	lastError string
}

func New(cfg *config.Config, pool *pgxpool.Pool) (*Manager, error) {
	master, err := cfg.MasterKey()
	if err != nil {
		return nil, err
	}
	box, err := cryptox.NewBox(master, "backup")
	if err != nil {
		return nil, err
	}
	uploads, e1 := storage.Uploads(cfg)
	remote, e2 := storage.Backups(cfg)
	return &Manager{cfg: cfg.Backup, uploads: uploads, remote: remote, pool: pool, box: box}, errors.Join(e1, e2)
}

const boxContext = "stayflow-backup-v1"

var nameRE = regexp.MustCompile(`^stayflow-\d{8}-\d{6}(-\d+)?\.sfb$`)

func (m *Manager) LastError() string { m.mu.Lock(); defer m.mu.Unlock(); return m.lastError }

func (m *Manager) List() ([]Info, error) { return list(m.cfg.Dir) }

func list(dir string) ([]Info, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return []Info{}, nil
	}
	out := []Info{}
	for _, e := range entries {
		if fi, err := e.Info(); err == nil && nameRE.MatchString(e.Name()) {
			out = append(out, Info{e.Name(), fi.Size(), fi.ModTime()})
		}
	}
	slices.SortFunc(out, func(a, b Info) int { return b.CreatedAt.Compare(a.CreatedAt) })
	return out, err
}

func (m *Manager) Path(name string) (string, error) {
	if !nameRE.MatchString(name) { // chặn ../
		return "", apperr.NotFound
	}
	path := filepath.Join(m.cfg.Dir, name)
	if _, err := os.Stat(path); err != nil {
		return "", apperr.NotFound
	}
	return path, nil
}

// Create chụp mọi bảng trong một snapshot, ghi file, mở lại để kiểm tra rồi mới coi là thành công.
func (m *Manager) Create(ctx context.Context) (*Info, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	info, err := m.create(ctx)
	m.lastError = ""
	if err != nil {
		m.lastError = err.Error()
	}
	return info, err
}

func (m *Manager) create(ctx context.Context) (*Info, error) {
	man := Manifest{CreatedAt: time.Now(), Counts: map[string]int64{}, Columns: map[string][]string{}}
	data := map[string][]byte{}
	err := pgx.BeginTxFunc(ctx, m.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, "SELECT max(version_id) FROM goose_db_version WHERE is_applied").Scan(&man.SchemaVersion); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "SELECT table_name::text, column_name::text FROM information_schema.columns WHERE table_schema = 'public' AND is_generated = 'NEVER' ORDER BY table_name, ordinal_position")
		if err != nil {
			return err
		}
		var table, column string
		if _, err := pgx.ForEachRow(rows, []any{&table, &column}, func() error {
			man.Columns[table] = append(man.Columns[table], column)
			return nil
		}); err != nil {
			return err
		}
		for _, t := range Skipped {
			delete(man.Columns, t)
		}
		for _, t := range Tables {
			if man.Columns[t] == nil {
				continue // đang sao lưu ngay trước khi nâng cấp: bảng của phiên bản mới chưa có
			}
			var b bytes.Buffer
			tag, err := tx.Conn().PgConn().CopyTo(ctx, &b, "COPY "+target(t, man)+" TO STDOUT")
			if err != nil {
				return fmt.Errorf("đọc bảng %s: %w", t, err)
			}
			data[t], man.Counts[t] = b.Bytes(), tag.RowsAffected()
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	packed, err := pack(man, data)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(m.cfg.Dir, 0o700); err != nil {
		return nil, err
	}
	base := "stayflow-" + man.CreatedAt.In(day.VN).Format("20060102-150405")
	path := filepath.Join(m.cfg.Dir, base+".sfb")
	for i := 1; ; i++ {
		if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
			break
		}
		path = filepath.Join(m.cfg.Dir, fmt.Sprintf("%s-%d.sfb", base, i))
	}
	if err := writeAtomic(path, m.box.Seal(packed, boxContext), man.CreatedAt); err != nil {
		return nil, err
	}
	if _, _, err := m.read(path); err != nil {
		_ = os.Remove(path)
		return nil, fmt.Errorf("bản sao lưu vừa tạo không đọc lại được: %w", err)
	}
	if err := errors.Join(m.syncFiles(ctx, m.cfg.Dir), prune(m.cfg.Dir, 7)); err != nil {
		return nil, err
	}
	fi, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if m.cfg.RemoteDir != "" { // bản ở máy đã an toàn; lỗi ở đây vẫn phải báo
		sealed, err := os.ReadFile(path)
		if err == nil {
			err = errors.Join(os.MkdirAll(m.cfg.RemoteDir, 0o700), writeAtomic(filepath.Join(m.cfg.RemoteDir, filepath.Base(path)), sealed, man.CreatedAt),
				m.syncFiles(ctx, m.cfg.RemoteDir), prune(m.cfg.RemoteDir, 30))
		}
		if err != nil {
			return nil, fmt.Errorf("đã lưu bản trong máy nhưng chưa chép được sang %s: %w", m.cfg.RemoteDir, err)
		}
	}
	if m.remote != nil {
		if err := m.pushRemote(ctx); err != nil {
			return nil, fmt.Errorf("đã lưu bản trong máy nhưng chưa chép được lên kho S3: %w", err)
		}
	}
	return &Info{filepath.Base(path), fi.Size(), man.CreatedAt}, nil
}

// pushRemote làm cho bucket sao lưu giống thư mục trong máy, riêng các bản .sfb được giữ lâu hơn (30 ngày).
func (m *Manager) pushRemote(ctx context.Context) error {
	local := storage.Dir(m.cfg.Dir)
	here, e1 := local.List(ctx, "")
	there, e2 := m.remote.List(ctx, "")
	if err := errors.Join(e1, e2); err != nil {
		return err
	}
	has := func(list []storage.Object, name string) bool {
		return slices.ContainsFunc(list, func(o storage.Object) bool { return o.Name == name })
	}
	for _, o := range here {
		if has(there, o.Name) || (!nameRE.MatchString(o.Name) && !strings.HasPrefix(o.Name, "files/")) {
			continue
		}
		data, err := local.Get(ctx, o.Name)
		if err == nil {
			err = m.remote.Put(ctx, o.Name, data)
		}
		if err != nil {
			return err
		}
	}
	there, err := m.remote.List(ctx, "")
	if err != nil {
		return err
	}
	items := []Info{}
	for _, o := range there {
		if at, ok := nameTime(o.Name); ok {
			items = append(items, Info{o.Name, o.Size, at})
		} else if strings.HasPrefix(o.Name, "files/") && !has(here, o.Name) {
			// Trong máy đã xóa hẳn hoặc đổi thành .deleted thì trên kho cũng vậy.
			if err := m.remote.Delete(ctx, o.Name); err != nil {
				return err
			}
		}
	}
	for _, name := range expired(items, 30) {
		if err := m.remote.Delete(ctx, name); err != nil {
			return err
		}
	}
	return nil
}

// Pull chép mọi bản sao lưu từ kho S3 về máy này. Dùng khi dựng lại trên máy mới; không ghi đè file đã có.
func (m *Manager) Pull(ctx context.Context) (int, error) {
	if m.remote == nil {
		return 0, apperr.Bad("Chưa cấu hình mục s3 trong config/local.yaml.")
	}
	list, err := m.remote.List(ctx, "")
	if err != nil {
		return 0, err
	}
	n := 0
	for _, o := range list {
		at, backup := nameTime(o.Name)
		id, file := strings.CutPrefix(o.Name, "files/")
		if !backup && (!file || !fileRE.MatchString(id)) { // tên lạ có thể trỏ ra ngoài thư mục sao lưu
			continue
		}
		path := filepath.Join(m.cfg.Dir, filepath.FromSlash(o.Name))
		if _, err := os.Stat(path); err == nil {
			continue
		}
		data, err := m.remote.Get(ctx, o.Name)
		if err == nil {
			err = storage.Dir(m.cfg.Dir).Put(ctx, o.Name, data)
		}
		if err != nil {
			return n, err
		}
		if backup {
			_ = os.Chtimes(path, at, at)
			n++
		}
	}
	return n, nil
}

// MoveUploads chép file trong thư mục cũ vào kho đang dùng. File gốc giữ nguyên.
func (m *Manager) MoveUploads(ctx context.Context, from string) (int, error) {
	ids, err := m.fileIDs(ctx)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, id := range ids {
		if _, err := m.uploads.Get(ctx, id); err == nil {
			continue
		} else if !errors.Is(err, storage.ErrNotExist) {
			return n, err
		}
		data, err := storage.Dir(from).Get(ctx, id)
		if errors.Is(err, storage.ErrNotExist) {
			continue
		}
		if err == nil {
			err = m.uploads.Put(ctx, id, data)
		}
		if err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

var fileRE = regexp.MustCompile(`^[0-9a-f-]{36}(\.deleted)?$`)

func nameTime(name string) (time.Time, bool) {
	if !nameRE.MatchString(name) {
		return time.Time{}, false
	}
	at, err := time.ParseInLocation("20060102-150405", name[9:24], day.VN)
	return at, err == nil
}

// target là "bảng (cột, cột…)" theo đúng thứ tự cột lúc sao lưu.
func target(table string, man Manifest) string {
	if man.Columns[table] == nil {
		return table
	}
	cols := make([]string, len(man.Columns[table]))
	for i, c := range man.Columns[table] {
		cols[i] = pgx.Identifier{c}.Sanitize()
	}
	return pgx.Identifier{table}.Sanitize() + " (" + strings.Join(cols, ", ") + ")"
}

func writeAtomic(path string, data []byte, at time.Time) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return errors.Join(os.Chtimes(tmp, at, at), os.Rename(tmp, path))
}

func pack(man Manifest, data map[string][]byte) ([]byte, error) {
	var b bytes.Buffer
	gz := gzip.NewWriter(&b)
	tw := tar.NewWriter(gz)
	head, err := json.Marshal(man)
	if err != nil {
		return nil, err
	}
	add := func(name string, body []byte) error {
		if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o600, Size: int64(len(body))}); err != nil {
			return err
		}
		_, err := tw.Write(body)
		return err
	}
	if err := add("manifest.json", head); err != nil {
		return nil, err
	}
	for _, t := range Tables {
		if body, ok := data[t]; ok {
			if err := add(t+".copy", body); err != nil {
				return nil, err
			}
		}
	}
	// Phải đóng xong mới lấy dữ liệu, nếu không phần cuối còn nằm trong bộ đệm nén.
	if err := errors.Join(tw.Close(), gz.Close()); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func (m *Manager) read(path string) (man Manifest, data map[string][]byte, err error) {
	sealed, err := os.ReadFile(path)
	if err != nil {
		return
	}
	packed, err := m.box.Open(sealed, boxContext)
	if err != nil {
		return man, nil, apperr.Bad("Không mở được bản sao lưu: file hỏng, hoặc encryption_key khác với lúc tạo.")
	}
	gz, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		return
	}
	data = map[string][]byte{}
	for tr := tar.NewReader(gz); ; {
		h, e := tr.Next()
		if e == io.EOF {
			break
		}
		if e != nil {
			return man, nil, e
		}
		body, e := io.ReadAll(tr)
		if e != nil {
			return man, nil, e
		}
		if h.Name == "manifest.json" {
			if err = json.Unmarshal(body, &man); err != nil {
				return
			}
			continue
		}
		data[strings.TrimSuffix(h.Name, ".copy")] = body
	}
	for t := range man.Counts {
		if _, ok := data[t]; !ok {
			return man, nil, apperr.Bad("Bản sao lưu thiếu bảng " + t + ".")
		}
	}
	return
}

func (m *Manager) Inspect(name string) (*Manifest, error) {
	path, err := m.Path(name)
	if err != nil {
		return nil, err
	}
	man, _, err := m.read(path)
	return &man, err
}

// Restore thay TOÀN BỘ dữ liệu trong một giao dịch: lỗi ở bất kỳ bước nào thì dữ liệu cũ còn nguyên.
// Luôn sao lưu dữ liệu hiện tại trước.
func (m *Manager) Restore(ctx context.Context, name string) (*Manifest, error) {
	path, err := m.Path(name)
	if err != nil {
		return nil, err
	}
	man, data, err := m.read(path)
	if err != nil {
		return nil, err
	}
	var current int64
	if err := m.pool.QueryRow(ctx, "SELECT max(version_id) FROM goose_db_version WHERE is_applied").Scan(&current); err != nil {
		return nil, err
	}
	if man.SchemaVersion > current || (man.SchemaVersion < current && man.Columns == nil) {
		return nil, apperr.Bad(fmt.Sprintf("Bản sao lưu thuộc phiên bản dữ liệu %d, app đang ở %d. Hãy chạy đúng phiên bản app lúc sao lưu để khôi phục.", man.SchemaVersion, current))
	}
	if _, err := m.Create(ctx); err != nil {
		return nil, fmt.Errorf("chưa khôi phục vì không sao lưu được dữ liệu hiện tại: %w", err)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	err = pgx.BeginFunc(ctx, m.pool, func(tx pgx.Tx) error {
		clear := []string{"sessions", "login_attempts"}
		for _, t := range Tables {
			if data[t] != nil || !slices.Contains(Initial, t) {
				clear = append(clear, t)
			}
		}
		// Bản sao lưu cũ chưa có các thông số và vị trí ảnh thêm về sau: nhớ lại để bù vào, với giá trị ban đầu.
		if _, err := tx.Exec(ctx, "CREATE TEMP TABLE kept_config ON COMMIT DROP AS SELECT * FROM config_values"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "CREATE TEMP TABLE kept_photos ON COMMIT DROP AS SELECT * FROM site_photos"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "TRUNCATE "+strings.Join(clear, ", ")); err != nil {
			return err
		}
		// Bản cũ không có ảnh trang giới thiệu: file ảnh bị thay hết, nên quay về ảnh minh họa.
		if data["site_photos"] == nil {
			if _, err := tx.Exec(ctx, "UPDATE site_photos SET photo_id = NULL, small_id = NULL"); err != nil {
				return err
			}
		}
		for _, t := range Tables {
			body, ok := data[t]
			if !ok {
				continue // bảng ra đời sau bản sao lưu này
			}
			tag, err := tx.Conn().PgConn().CopyFrom(ctx, bytes.NewReader(body), "COPY "+target(t, man)+" FROM STDIN")
			if err != nil {
				return fmt.Errorf("ghi bảng %s: %w", t, err)
			}
			if tag.RowsAffected() != man.Counts[t] {
				return fmt.Errorf("bảng %s: ghi %d dòng, bản sao lưu có %d", t, tag.RowsAffected(), man.Counts[t])
			}
		}
		if _, err := tx.Exec(ctx, "UPDATE kept_config SET value = default_value"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "INSERT INTO config_values SELECT * FROM kept_config ON CONFLICT (key) DO NOTHING"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE kept_photos SET photo_id = NULL, small_id = NULL, width = 0, height = 0"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "INSERT INTO site_photos SELECT * FROM kept_photos ON CONFLICT (slot) DO NOTHING"); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'id' AND is_identity = 'YES'")
		if err != nil {
			return err
		}
		names, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, t := range names {
			id := pgx.Identifier{t}.Sanitize()
			if _, err := tx.Exec(ctx, "SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT max(id) FROM "+id+"), 0) + 1, false)", t); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &man, m.restoreFiles(ctx)
}

func (m *Manager) fileIDs(ctx context.Context) ([]string, error) {
	rows, err := m.pool.Query(ctx, "SELECT id::text FROM files")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

const deletedKeep = 30 * 24 * time.Hour

// syncFiles chép file mới. File đã xóa khỏi app được đổi tên .deleted và giữ thêm 30 ngày rồi xóa hẳn,
// để ảnh giấy tờ hết hạn không nằm mãi trong bản sao lưu.
func (m *Manager) syncFiles(ctx context.Context, dir string) error {
	ids, err := m.fileIDs(ctx)
	if err != nil {
		return err
	}
	target := filepath.Join(dir, "files")
	if err := os.MkdirAll(target, 0o700); err != nil {
		return err
	}
	for _, id := range ids {
		to := filepath.Join(target, id)
		if _, err := os.Stat(to); err == nil {
			continue
		}
		data, err := m.uploads.Get(ctx, id)
		if errors.Is(err, storage.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		if err := writeAtomic(to, data, time.Now()); err != nil {
			return err
		}
	}
	entries, err := os.ReadDir(target)
	if err != nil {
		return err
	}
	for _, e := range entries {
		path := filepath.Join(target, e.Name())
		if strings.HasSuffix(path, ".deleted") {
			if fi, err := e.Info(); err == nil && time.Since(fi.ModTime()) > deletedKeep {
				_ = os.Remove(path)
			}
		} else if !slices.Contains(ids, e.Name()) {
			now := time.Now()
			_ = os.Rename(path, path+".deleted")
			_ = os.Chtimes(path+".deleted", now, now)
		}
	}
	return nil
}

func (m *Manager) restoreFiles(ctx context.Context) error {
	ids, err := m.fileIDs(ctx)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := m.uploads.Get(ctx, id); err == nil {
			continue
		} else if !errors.Is(err, storage.ErrNotExist) {
			return err
		}
		for _, from := range []string{filepath.Join(m.cfg.Dir, "files", id), filepath.Join(m.cfg.Dir, "files", id+".deleted")} {
			if data, err := os.ReadFile(from); err == nil {
				if err := m.uploads.Put(ctx, id, data); err != nil {
					return err
				}
				break
			}
		}
	}
	return nil
}

// prune giữ 10 bản mới nhất và bản cuối của mỗi ngày trong số ngày cho trước.
func prune(dir string, days int) error {
	items, err := list(dir)
	if err != nil {
		return err
	}
	for _, name := range expired(items, days) {
		if err := os.Remove(filepath.Join(dir, name)); err != nil {
			return err
		}
	}
	return nil
}

func expired(items []Info, days int) (names []string) {
	slices.SortFunc(items, func(a, b Info) int { return b.CreatedAt.Compare(a.CreatedAt) })
	oldest, seen := day.Today().Add(-days+1), map[day.Day]bool{}
	for i, b := range items {
		d := day.Of(b.CreatedAt)
		if i >= 10 && (d < oldest || seen[d]) {
			names = append(names, b.Name)
		}
		seen[d] = true
	}
	return
}

// Changes trả về lần sửa đầu và cuối kể từ thời điểm cho trước.
type Changes func(ctx context.Context, since time.Time) (count int64, first, last time.Time, err error)

func (m *Manager) due(ctx context.Context, changes Changes) (bool, error) {
	items, err := m.List()
	if err != nil || len(items) == 0 {
		return true, err
	}
	last, now := items[0].CreatedAt, time.Now()
	if now.Sub(last) > 24*time.Hour {
		return true, nil
	}
	n, firstChange, lastChange, err := changes(ctx, last)
	quiet := time.Duration(m.cfg.QuietMinutes) * time.Minute
	return n > 0 && (now.Sub(lastChange) >= quiet || now.Sub(firstChange) >= 2*time.Hour), err
}

// Run chạy nền: sao lưu sau khi ngừng sửa ít phút, và ít nhất mỗi ngày một bản.
func (m *Manager) Run(ctx context.Context, changes Changes, onError func(error)) {
	if !m.cfg.Enabled {
		return
	}
	wait := time.Minute
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		wait = time.Minute
		ok, err := m.due(ctx, changes)
		if err == nil && ok {
			_, err = m.Create(ctx)
		}
		if err != nil && ctx.Err() == nil {
			onError(err)
			wait = 15 * time.Minute
		}
	}
}
