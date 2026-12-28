package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"golang.org/x/text/language"
	"golang.org/x/text/language/display"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/forms"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Phiếu theo mẫu của Bộ Công an ─────────────

// FormQuery: một khách (ID là lượt khách trong đặt phòng), hoặc mọi khách đến trong khoảng ngày.
type FormQuery struct {
	Form string `form:"form" binding:"required,oneof=NA17 CT14"`
	ID   int64  `form:"id" binding:"min=0"`
	Range
}

// FileSuffix để tên file ghi rõ là mẫu nào.
func (q FormQuery) FileSuffix() string { return "-" + strings.ToLower(q.Form) }

// OfficialForm là nội dung từng ô, dùng chung cho file Word và trang in để hai bản không lệch nhau.
type OfficialForm struct {
	Form   string            `json:"form"`
	Fields map[string]string `json:"fields"` // ô trống là chuỗi rỗng, nơi hiện tự thay bằng dòng chấm
	Rows   [][]string        `json:"rows"`
}

var (
	visaFree = regexp.MustCompile(`(?i)mi[eễ]n`)
	regions  = display.Regions(language.Vietnamese)
)

func (s *Service) OfficialForm(ctx context.Context, actor *Actor, in FormQuery) (*OfficialForm, error) {
	if !actor.Can("guests:sensitive") || !actor.Can("guests:declare") {
		return nil, apperr.Forbidden
	}
	var rows []repo.ListDeclarationsRow
	var err error
	if in.ID > 0 {
		from, to, _ := Range{}.times()
		rows, err = s.q.ListDeclarations(ctx, repo.ListDeclarationsParams{ID: in.ID, FromAt: from, ToAt: to, Lim: 1})
	} else {
		rows, err = s.guestRegister(ctx, in.Range)
	}
	if err != nil {
		return nil, err
	}
	c, e1 := s.q.GetSettings(ctx)
	conf, e2 := s.config(ctx)
	if err := errors.Join(e1, e2); err != nil {
		return nil, err
	}
	now := time.Now().In(day.VN)
	out := &OfficialForm{Form: in.Form, Rows: [][]string{}, Fields: map[string]string{"property": c.PropertyName, "address": c.PropertyAddress, "phone": c.ContactPhone,
		"police_parent": conf["declare.police_parent"], "police": conf["declare.police"], "place": conf["declare.place"], "reporter": conf["declare.reporter"], "birth": conf["declare.reporter_birth"], "sex": conf["declare.reporter_sex"],
		"day": now.Format("02"), "month": now.Format("01"), "year": now.Format("2006")}}
	for _, r := range rows {
		if (r.Guest.Nationality == "VN") != (in.Form == "CT14") {
			continue
		}
		number, e1 := s.unseal(r.Guest.IDNumberEnc, idContext)
		visa, e2 := s.unseal(r.Guest.VisaNumberEnc, visaContext)
		if err := errors.Join(e1, e2); err != nil {
			return nil, err
		}
		n := fmt.Sprint(len(out.Rows) + 1)
		if in.Form == "CT14" {
			out.Rows = append(out.Rows, ct14Row(n, r, number, c.PropertyAddress))
		} else {
			out.Rows = append(out.Rows, na17Row(n, r, number, visa))
		}
	}
	if len(out.Rows) == 0 {
		return nil, apperr.Bad(map[string]string{"CT14": "Không có khách Việt Nam nào để ghi vào phiếu CT14.", "NA17": "Không có khách nước ngoài nào để ghi vào phiếu NA17."}[in.Form])
	}
	return out, nil
}

func vnDay(d *day.Day) string {
	if d == nil {
		return ""
	}
	return d.VN()
}

func join(parts ...string) string {
	var out []string
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return strings.Join(out, ", ")
}

// with thêm chữ dẫn, chỉ khi có giá trị.
func with(label, v string) string {
	if v == "" {
		return ""
	}
	return label + " " + v
}

func arrived(r repo.ListDeclarationsRow, layout string) string {
	if r.ArrivedAt == nil {
		return r.CheckIn.VN()
	}
	return r.ArrivedAt.In(day.VN).Format(layout)
}

func ct14Row(n string, r repo.ListDeclarationsRow, number, address string) []string {
	g := r.Guest
	return []string{n, g.FullName, vnDay(g.DateOfBirth), genderVN[g.Gender], number, join("Phòng "+r.RoomNumber, address), "Từ " + arrived(r, "15:04 02/01/2006") + " đến " + r.CheckOut.VN(), r.StayPurpose}
}

func na17Row(n string, r repo.ListDeclarationsRow, number, visa string) []string {
	g := r.Guest
	mark := func(v string) string {
		if g.Gender == v {
			return "X"
		}
		return ""
	}
	nation := g.Nationality
	if code, err := language.ParseRegion(nation); err == nil {
		nation = cmp.Or(regions.Name(code), nation)
	}
	// Ghi chú (3) của mẫu: loại giấy tờ, số, thời hạn, ngày cấp, cơ quan cấp; miễn thị thực thì chỉ ghi "Miễn thị thực".
	permit := join(g.ResidencePermitType, with("số", visa), with("hạn", vnDay(g.ResidencePermitExpiry)), with("cấp ngày", vnDay(g.VisaIssuedOn)), g.VisaIssuedBy)
	if visaFree.MatchString(g.ResidencePermitType) && visa == "" {
		permit = "Miễn thị thực"
	}
	return []string{n, g.FullName, mark("MALE"), mark("FEMALE"), vnDay(g.DateOfBirth), nation, join(idTypeVN[g.IDType], with("số", number)), permit,
		join(vnDay(g.EntryDate), g.EntryGate), r.StayPurpose, arrived(r, "02/01/2006") + " đến " + r.CheckOut.VN()}
}

const dots = "…………………"

// blanks: dòng chấm của mẫu gốc cho những ô để trống, ghi tay sau khi in.
var blanks = map[string]string{"property": "………….……", "address": "……………………..", "police_parent": "..................", "police": "..................", "place": "…….", "birth": ".........../.........../...........", "sex": "..............",
	"NA17.police": "…………………………….", "CT14.address": "...............................................................................................", "CT14.property": "............................................................",
	"reporter": "............................................................."}

// ExportOfficialForm là phiếu dạng Word. Ghi nhật ký như mọi file có số giấy tờ của khách.
func (s *Service) ExportOfficialForm(ctx context.Context, actor *Actor, in FormQuery) ([]byte, error) {
	f, err := s.OfficialForm(ctx, actor, in)
	if err != nil {
		return nil, err
	}
	fields := map[string]string{}
	for k, v := range f.Fields {
		fields[k] = cmp.Or(v, blanks[in.Form+"."+k], blanks[k], dots)
	}
	name, rows := "na17", 1
	if in.Form == "CT14" {
		name, rows = "ct14", 4
	}
	data, err := forms.Fill(name, fields, f.Rows, rows)
	if err != nil {
		return nil, err
	}
	return data, s.write(ctx, actor, func(*repo.Queries) (Log, error) {
		return Log{Action: "EXPORT", Entity: "booking_guests", EntityID: in.ID, Summary: fmt.Sprintf("Tải phiếu %s cho %d khách", in.Form, len(f.Rows))}, nil
	})
}
