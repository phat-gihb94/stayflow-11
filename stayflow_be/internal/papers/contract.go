package papers

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type Owner struct {
	Name, IDNumber  string
	IssuedOn        *day.Day
	IssuedBy        string
	Address, Phone  string
	Property, Place string // tên và địa chỉ tòa nhà
}

type Person struct {
	Name                 string
	Born                 *day.Day
	Nation, IDLabel      Bi
	IDNumber             string
	IssuedOn, Expiry     *day.Day
	IssuedBy             string
	Address, Phone, Mail string
}

type Tier struct {
	MaxNights int
	Percent   int64
}

type Fee struct {
	Name     string
	Amount   int64
	Quantity int64
}

type Bank struct{ Name, Account, Holder string }

type Contract struct {
	Code                      string
	Sign                      day.Day
	NoticeDays, RefundDays    int
	DueDay                    int // hạn trả tiền hằng tháng
	Owner                     Owner
	Tenant                    Person
	Others                    []Person
	Room, RoomType            string
	Floor, AreaM2, MaxGuests  int32
	From, To                  day.Day
	CheckInTime, CheckOutTime string
	Price, Deposit            int64
	Tiers                     []Tier
	Electric, Water           *int64
	StartElectric, StartWater *float64 // chỉ số lúc nhận phòng, chưa nhận thì để chỗ chấm
	Fees                      []Fee
	Bank                      *Bank
	RulesVi, RulesEn          string // nội quy, mỗi dòng một điều
	TermsVi, TermsEn          string // thỏa thuận riêng, mỗi dòng một điều
}

func dateEn(d day.Day) string { return d.Start().Format("2 January 2006") }

func date(d *day.Day, blank string) string {
	if d == nil {
		return blank
	}
	return d.VN()
}

// idPaper ghi số, ngày cấp, nơi cấp trên một dòng. Chưa có gì thì để trống cả dòng cho dễ viết tay.
func idPaper(number string, on *day.Day, by string) string {
	if number == "" && on == nil && by == "" {
		return ""
	}
	return strings.Join([]string{or(number, Short), date(on, Short), or(by, Short)}, ", ")
}

func parties(a Owner, b Person) ([]Party, []Sign) {
	nation := b.Nation.Vi
	if b.Nation.En != nation {
		nation += " / " + b.Nation.En
	}
	tenant := []Row{
		{Bi{"Họ tên", "Full name"}, b.Name},
		{Bi{"Ngày sinh", "Date of birth"}, date(b.Born, "")},
		{Bi{"Quốc tịch", "Nationality"}, nation},
		{Bi{b.IDLabel.Vi + ", ngày cấp, nơi cấp", b.IDLabel.En + ", date and place of issue"}, idPaper(b.IDNumber, b.IssuedOn, b.IssuedBy)},
	}
	if b.Expiry != nil {
		tenant = append(tenant, Row{Bi{"Giấy tờ có giá trị đến", "Document valid until"}, b.Expiry.VN()})
	}
	var contact []string
	for _, v := range []string{b.Phone, b.Mail} {
		if v != "" {
			contact = append(contact, v)
		}
	}
	tenant = append(tenant, Row{Bi{"Địa chỉ thường trú", "Permanent address"}, b.Address}, Row{Bi{"Điện thoại, email", "Phone, email"}, strings.Join(contact, ", ")})
	return []Party{
			{Bi{"BÊN CHO THUÊ (Bên A)", "LANDLORD (Party A)"}, []Row{
				{Bi{"Họ tên", "Full name"}, a.Name},
				{Bi{"Số CCCD, ngày cấp, nơi cấp", "ID number, date and place of issue"}, idPaper(a.IDNumber, a.IssuedOn, a.IssuedBy)},
				{Bi{"Địa chỉ", "Address"}, a.Address},
				{Bi{"Điện thoại", "Phone"}, a.Phone},
			}},
			{Bi{"BÊN THUÊ (Bên B)", "TENANT (Party B)"}, tenant},
		}, []Sign{
			{Bi{"BÊN CHO THUÊ (Bên A)", "Landlord"}, a.Name},
			{Bi{"BÊN THUÊ (Bên B)", "Tenant"}, b.Name},
		}
}

func place(sign day.Day, address string) Bi {
	at := or(address, Dots)
	return Bi{"Hôm nay, ngày " + sign.VN() + ", tại " + at + ", chúng tôi gồm:", "Today, " + dateEn(sign) + ", at " + at + ", we are:"}
}

// Pairs ghép từng dòng tiếng Việt với dòng tiếng Anh cùng thứ tự.
func Pairs(vi, en string) (out []Bi) {
	lines := func(s string) (out []string) {
		for l := range strings.Lines(s) {
			if l = strings.TrimSpace(l); l != "" {
				out = append(out, l)
			}
		}
		return
	}
	a, b := lines(vi), lines(en)
	for i := range max(len(a), len(b)) {
		var x Bi
		if i < len(a) {
			x.Vi = a[i]
		}
		if i < len(b) {
			x.En = b[i]
		}
		out = append(out, x)
	}
	return
}

func number(n *float64) string {
	if n == nil {
		return Short
	}
	return strings.Replace(strconv.FormatFloat(*n, 'f', -1, 64), ".", ",", 1)
}

func numberEn(n *float64) string {
	if n == nil {
		return Short
	}
	return strconv.FormatFloat(*n, 'f', -1, 64)
}

func unitPrice(n *int64, unit string) Bi {
	if n == nil {
		return Bi{Short + " ₫/" + unit, "VND " + Short + "/" + unit}
	}
	return Bi{vnd(*n) + "/" + unit, en(*n) + "/" + unit}
}

// Paper soạn hợp đồng thuê theo tháng, đủ các nội dung bắt buộc ở Điều 163 Luật Nhà ở 2023; chấm dứt trước hạn và thời hạn báo trước theo Điều 172.
// Không ghi số điều luật trong hợp đồng vì Luật Nhà ở mới (56/2026/QH16) có hiệu lực từ 01/07/2027, nhiều hợp đồng sẽ kéo qua ngày đó.
func (c Contract) Paper() Paper {
	electric, water, address := unitPrice(c.Electric, "kWh"), unitPrice(c.Water, "m³"), or(c.Owner.Place, Dots)
	area := Bi{}
	if c.AreaM2 > 0 {
		area = Bi{fmt.Sprintf(", diện tích %d m²", c.AreaM2), fmt.Sprintf(", %d m²", c.AreaM2)}
	}
	var tierVi, tierEn []string
	last := 0
	for _, t := range c.Tiers {
		tierVi = append(tierVi, fmt.Sprintf("đến %d đêm tính %d%%", t.MaxNights, t.Percent))
		tierEn = append(tierEn, fmt.Sprintf("up to %d nights %d%%", t.MaxNights, t.Percent))
		last = t.MaxNights
	}
	tierVi = append(tierVi, fmt.Sprintf("từ %d đêm tính 100%%", last+1))
	tierEn = append(tierEn, fmt.Sprintf("%d nights or more 100%%", last+1))
	var peopleVi, peopleEn []string
	for _, p := range append([]Person{c.Tenant}, c.Others...) {
		n := or(p.IDNumber, Short)
		peopleVi = append(peopleVi, fmt.Sprintf("%s (%s, %s %s)", p.Name, p.Nation.Vi, strings.Replace(p.IDLabel.Vi, "Số", "số", 1), n))
		peopleEn = append(peopleEn, fmt.Sprintf("%s (%s, %s %s)", p.Name, p.Nation.En, strings.Replace(p.IDLabel.En, "Passport", "passport", 1), n))
	}

	pay := Bi{"Trả bằng đồng Việt Nam, tiền mặt hoặc chuyển khoản theo thông tin trên phiếu báo tiền.", "Payment is in Vietnamese dong, in cash or by transfer using the details on the bill."}
	if c.Bank != nil {
		pay = Bi{fmt.Sprintf("Trả bằng đồng Việt Nam, tiền mặt hoặc chuyển khoản tới %s, số tài khoản %s, chủ tài khoản %s.", c.Bank.Name, c.Bank.Account, c.Bank.Holder),
			fmt.Sprintf("Payment is in Vietnamese dong, in cash or by transfer to %s, account %s, account name %s.", c.Bank.Name, c.Bank.Account, c.Bank.Holder)}
	}
	deposit := []Bi{noDeposit}
	if c.Deposit > 0 {
		deposit = []Bi{
			{fmt.Sprintf("Bên B đặt cọc %s (%s). Bên A giao biên nhận khi nhận tiền. Tiền cọc không phải tiền thuê trả trước.", vnd(c.Deposit), Words(c.Deposit)), fmt.Sprintf("Party B pays a deposit of %s. Party A gives a receipt for it. The deposit is not prepaid rent.", en(c.Deposit))},
			{fmt.Sprintf("Bên A trả lại tiền cọc trong %d ngày sau khi Bên B trả phòng, sau khi trừ các khoản còn nợ và chi phí sửa hư hỏng do Bên B gây ra, có liệt kê từng khoản. Hao mòn thông thường không bị trừ.", c.RefundDays),
				fmt.Sprintf("Party A returns the deposit within %d days after check-out, less unpaid amounts and the cost of repairing damage caused by Party B, with each item listed. Normal wear and tear is not deducted.", c.RefundDays)},
		}
	}
	fees := Bi{"Không có phí hằng tháng nào khác.", "There are no other monthly fees."}
	if len(c.Fees) > 0 {
		var vi, eng []string
		for _, f := range c.Fees {
			name := f.Name
			if f.Quantity > 1 {
				name += fmt.Sprintf(" × %d", f.Quantity)
			}
			total := f.Amount * max(f.Quantity, 1)
			vi, eng = append(vi, name+" "+vnd(total)), append(eng, name+" "+en(total))
		}
		fees = Bi{"Phí hằng tháng: " + strings.Join(vi, ", ") + ".", "Monthly fees: " + strings.Join(eng, ", ") + "."}
	}
	early := []Bi{
		{"Hai bên có thể thỏa thuận chấm dứt hợp đồng bất cứ lúc nào.", "The parties may agree to end this contract at any time."},
		{"Bên A được chấm dứt trước hạn khi Bên B: không trả đủ tiền thuê từ 3 tháng trở lên; dùng phòng sai mục đích; tự ý đục phá, cải tạo; tự ý cho thuê lại hoặc cho mượn phòng; gây mất trật tự, vệ sinh nghiêm trọng, đã bị lập biên bản đến lần thứ ba mà không khắc phục.",
			"Party A may end the contract early if Party B: has not fully paid rent for 3 months or more; uses the room for another purpose; alters the room without consent; sublets or lends the room without consent; or seriously disturbs order or hygiene and does not correct it after a third written record."},
		{"Bên B được chấm dứt trước hạn khi Bên A: không sửa hư hỏng nặng; tăng giá thuê trái thỏa thuận; hoặc khi quyền sử dụng phòng bị hạn chế vì lợi ích của người thứ ba.",
			"Party B may end the contract early if Party A: does not repair serious damage; raises the rent against this contract; or if use of the room is limited by the interests of a third party."},
		{fmt.Sprintf("Bên chấm dứt trước hạn phải báo cho bên kia bằng văn bản hoặc tin nhắn trước ít nhất %d ngày.", c.NoticeDays), fmt.Sprintf("The party ending the contract early must tell the other in writing or by message at least %d days before.", c.NoticeDays)},
	}
	if c.Deposit > 0 {
		early = append(early, Bi{"Bên B trả phòng trước hạn ngoài các trường hợp trên thì Bên A được giữ tiền cọc. Bên A lấy lại phòng trước hạn ngoài các trường hợp trên thì phải trả lại tiền cọc và trả thêm một khoản bằng tiền cọc.",
			"If Party B leaves early outside the cases above, Party A may keep the deposit. If Party A takes back the room early outside the cases above, Party A returns the deposit and pays an equal amount in addition."})
	}
	early = append(early, Bi{"Khi trả phòng, hai bên kiểm tra phòng, ghi chỉ số điện nước cuối và ký bảng quyết toán.", "At check-out both parties inspect the room, record the final meter readings and sign the settlement."})

	clauses := []Clause{
		{Bi{"Phòng cho thuê", "The premises"}, []Bi{
			{fmt.Sprintf("Bên A cho Bên B thuê phòng %s, tầng %d, loại %s%s, tại %s (%s).", c.Room, c.Floor, c.RoomType, area.Vi, address, c.Owner.Property), fmt.Sprintf("Party A leases to Party B room %s, floor %d, type %s%s, at %s (%s).", c.Room, c.Floor, c.RoomType, area.En, address, c.Owner.Property)},
			{fmt.Sprintf("Mục đích: chỉ để ở. Tối đa %d người. Người ở gồm: %s.", c.MaxGuests, strings.Join(peopleVi, "; ")), fmt.Sprintf("Purpose: residential use only. Maximum %d people. Occupants: %s.", c.MaxGuests, strings.Join(peopleEn, "; "))},
			{"Nội thất, thiết bị và tình trạng phòng ghi trong biên bản bàn giao, hai bên ký khi nhận phòng.", "Furniture, equipment and the condition of the room are listed in the handover record signed by both parties at check-in."},
		}},
		{Bi{"Thời hạn thuê", "Lease term"}, []Bi{
			{fmt.Sprintf("Từ %s ngày %s đến %s ngày %s. Bên A giao phòng vào ngày bắt đầu.", c.CheckInTime, c.From.VN(), c.CheckOutTime, c.To.VN()), fmt.Sprintf("From %s on %s to %s on %s. Party A hands over the room on the start date.", c.CheckInTime, dateEn(c.From), c.CheckOutTime, dateEn(c.To))},
			{fmt.Sprintf("Muốn gia hạn, Bên B báo trước ít nhất %d ngày. Việc gia hạn và giá mới phải được hai bên đồng ý bằng văn bản hoặc tin nhắn.", c.NoticeDays), fmt.Sprintf("To extend, Party B gives at least %d days' notice. Any extension and new rent must be agreed by both parties in writing or by message.", c.NoticeDays)},
		}},
		{Bi{"Tiền thuê và cách trả", "Rent and payment"}, []Bi{
			{fmt.Sprintf("Tiền thuê: %s mỗi tháng (%s). Giá này giữ nguyên trong thời hạn thuê.", vnd(c.Price), Words(c.Price)), fmt.Sprintf("Rent: %s per month. The rent stays the same for the whole lease term.", en(c.Price))},
			{fmt.Sprintf("Trả trước theo tháng dương lịch, chậm nhất ngày %d hằng tháng hoặc ngày muộn hơn ghi trên phiếu báo tiền. Tháng đầu trả khi nhận phòng.", c.DueDay), fmt.Sprintf("Rent is paid in advance for each calendar month, by day %d of the month or a later date shown on the bill. The first month is paid at check-in.", c.DueDay)},
			{"Tháng nhận phòng hoặc trả phòng mà ở không đủ tháng thì tính theo số đêm ở trong tháng đó: " + strings.Join(tierVi, ", ") + " tiền thuê một tháng.", "For a check-in or check-out month that is not a full month, rent depends on the nights stayed in that month: " + strings.Join(tierEn, ", ") + " of the monthly rent."},
			pay,
		}},
		{Bi{"Tiền cọc", "Deposit"}, deposit},
		{Bi{"Điện, nước và dịch vụ", "Electricity, water and services"}, []Bi{
			{fmt.Sprintf("Tính theo đồng hồ riêng của phòng, ghi chỉ số khi nhận phòng, hằng tháng và khi trả phòng. Điện %s, nước %s.", electric.Vi, water.Vi), fmt.Sprintf("Charged by the room's own meters, read at check-in, every month and at check-out. Electricity %s, water %s.", electric.En, water.En)},
			{fmt.Sprintf("Chỉ số lúc nhận phòng: điện %s kWh, nước %s m³.", number(c.StartElectric), number(c.StartWater)), fmt.Sprintf("Meter readings at check-in: electricity %s kWh, water %s m³.", numberEn(c.StartElectric), numberEn(c.StartWater))},
			{"Đơn giá chỉ thay đổi khi nhà cung cấp đổi giá, và Bên A báo trước cho Bên B. Bên A không thu tiền điện cao hơn giá trên hóa đơn điện.", "Unit prices change only when the supplier changes its price, and Party A tells Party B beforehand. Party A does not charge more for electricity than the price on the electricity bill."},
			fees,
		}},
		{Bi{"Quyền và nghĩa vụ của Bên A", "Rights and duties of Party A"}, []Bi{
			{"Giao phòng đúng ngày, trong tình trạng sử dụng tốt và an toàn.", "Hand over the room on time, in good and safe condition."},
			{"Sửa chữa hư hỏng không do Bên B gây ra trong thời gian hợp lý sau khi được báo.", "Repair damage not caused by Party B within a reasonable time after being told."},
			{"Báo trước khi cần vào phòng, trừ trường hợp khẩn cấp như cháy, rò điện, rò nước.", "Give notice before entering the room, except in an emergency such as fire, an electrical fault or a water leak."},
			{"Khai báo tạm trú, lưu trú cho Bên B theo quy định và giữ kín giấy tờ, thông tin cá nhân của Bên B.", "Register Party B's stay with the authorities as required and keep Party B's documents and personal information private."},
			{"Được nhận tiền thuê đúng hạn và nhận lại phòng khi hết hạn thuê.", "Receive the rent on time and take back the room when the lease ends."},
		}},
		{Bi{"Quyền và nghĩa vụ của Bên B", "Rights and duties of Party B"}, []Bi{
			{"Được sử dụng phòng ổn định trong thời hạn thuê và yêu cầu Bên A sửa chữa hư hỏng.", "Have undisturbed use of the room during the lease term and ask Party A to repair damage."},
			{"Trả đủ và đúng hạn tiền thuê, điện, nước và các phí đã thỏa thuận.", "Pay the rent, electricity, water and agreed fees in full and on time."},
			{"Giữ gìn phòng và đồ đạc, bồi thường hư hỏng do mình hoặc khách của mình gây ra. Không đục phá, sửa chữa, cho thuê lại hoặc cho người khác ở khi chưa được Bên A đồng ý.", "Take care of the room and furniture and pay for damage caused by Party B or Party B's visitors. Do not alter the room, sublet it or let others live in it without Party A's consent."},
			{"Cung cấp giấy tờ để khai báo tạm trú và báo cho Bên A khi có người đến thăm. Người nước ngoài phải giữ thị thực, hạn tạm trú còn hiệu lực và gửi bản mới cho Bên A.", "Provide documents for residence registration and tell Party A about visitors. Foreign nationals must keep their visa or permitted stay valid and send Party A any new document."},
			{"Tuân thủ quy định về phòng cháy chữa cháy, an ninh trật tự và giữ yên tĩnh cho người xung quanh.", "Follow fire safety and public order rules and respect the quiet of other residents."},
		}},
	}
	if rules := Pairs(c.RulesVi, c.RulesEn); len(rules) > 0 {
		clauses = append(clauses, Clause{Bi{"Nội quy", "House rules"}, rules})
	}
	clauses = append(clauses, Clause{Bi{"Chấm dứt trước hạn và trả phòng", "Early termination and check-out"}, early})
	if own := Pairs(c.TermsVi, c.TermsEn); len(own) > 0 {
		clauses = append(clauses, Clause{Bi{"Thỏa thuận riêng", "Additional terms"}, own})
	}
	clauses = append(clauses, Clause{Bi{"Cam kết chung", "General terms"}, []Bi{
		{"Hai bên cam kết thông tin đã khai là đúng, tự nguyện ký và làm đúng hợp đồng. Bên A cam kết có quyền cho thuê phòng này.", "Both parties confirm that the information given is true, that they sign freely and will follow this contract. Party A confirms it has the right to lease this room."},
		{"Mọi sửa đổi phải lập thành văn bản có chữ ký của hai bên.", "Any change must be made in writing and signed by both parties."},
		{"Hợp đồng theo pháp luật Việt Nam đang có hiệu lực. Tranh chấp được thương lượng trước, không được thì đưa ra tòa án có thẩm quyền tại Việt Nam.", "This contract follows the laws of Vietnam in force. Disputes are first negotiated, then brought to the competent court in Vietnam."},
		{"Hợp đồng có hiệu lực từ ngày ký, lập bằng tiếng Việt và tiếng Anh thành 2 bản như nhau, mỗi bên giữ 1 bản. Khi hai bản ngôn ngữ khác nhau thì áp dụng bản tiếng Việt.", "This contract takes effect on the signing date. It is made in Vietnamese and English in 2 identical copies, one for each party. If the two languages differ, the Vietnamese text applies."},
	}})
	who, signs := parties(c.Owner, c.Tenant)
	return Paper{Title: Bi{"HỢP ĐỒNG THUÊ PHÒNG Ở", "RESIDENTIAL LEASE CONTRACT"}, Number: c.Code, Place: place(c.Sign, c.Owner.Place), Parties: who, Clauses: clauses, Signatures: signs}
}

var noDeposit = Bi{"Bên A không thu tiền cọc.", "Party A does not take a deposit."}

// Addendum chỉ ghi những gì đổi so với hợp đồng gốc và các phụ lục trước; mọi điều còn lại giữ nguyên.
type Addendum struct {
	Code                   string
	Number                 int32
	Sign                   day.Day
	Owner                  Owner
	Tenant                 Person
	Room, CheckOutTime     string
	From, OldTo, NewTo     day.Day
	OldPrice, NewPrice     int64
	PriceFrom              day.Day
	OldDeposit, NewDeposit int64
}

func (c Addendum) Paper() Paper {
	rent := Bi{fmt.Sprintf("Tiền thuê giữ nguyên %s mỗi tháng (%s) đến hết thời hạn gia hạn.", vnd(c.OldPrice), Words(c.OldPrice)), fmt.Sprintf("The rent stays at %s per month until the end of the extended term.", en(c.OldPrice))}
	if c.NewPrice != c.OldPrice {
		rent = Bi{fmt.Sprintf("Từ tháng %s, tiền thuê là %s mỗi tháng (%s) và giữ nguyên đến hết thời hạn gia hạn. Các tháng trước đó vẫn là %s mỗi tháng.", c.PriceFrom.VN()[3:], vnd(c.NewPrice), Words(c.NewPrice), vnd(c.OldPrice)),
			fmt.Sprintf("From %s, the rent is %s per month and stays the same until the end of the extended term. Earlier months remain at %s per month.", c.PriceFrom.Start().Format("January 2006"), en(c.NewPrice), en(c.OldPrice))}
	}
	deposit := noDeposit
	if more := c.NewDeposit - c.OldDeposit; more > 0 {
		deposit = Bi{fmt.Sprintf("Tiền cọc tăng từ %s lên %s. Bên B trả thêm %s (%s) khi ký phụ lục này.", vnd(c.OldDeposit), vnd(c.NewDeposit), vnd(more), Words(more)),
			fmt.Sprintf("The deposit increases from %s to %s. Party B pays an additional %s on signing this addendum.", en(c.OldDeposit), en(c.NewDeposit), en(more))}
	} else if c.NewDeposit > 0 {
		deposit = Bi{fmt.Sprintf("Tiền cọc giữ nguyên %s và tiếp tục bảo đảm cho thời hạn gia hạn.", vnd(c.NewDeposit)), fmt.Sprintf("The deposit stays at %s and continues to secure the extended term.", en(c.NewDeposit))}
	}
	who, signs := parties(c.Owner, c.Tenant)
	return Paper{
		Title: Bi{"PHỤ LỤC GIA HẠN HỢP ĐỒNG THUÊ PHÒNG Ở", "LEASE EXTENSION ADDENDUM"}, Number: AddendumNumber(c.Code, c.Number), Place: place(c.Sign, c.Owner.Place), Parties: who, Signatures: signs,
		Clauses: []Clause{
			{Bi{"Gia hạn thời hạn thuê", "Extension of the lease term"}, []Bi{
				{fmt.Sprintf("Hai bên đang thực hiện hợp đồng thuê phòng số %s, bắt đầu từ ngày %s. Bên B đang ở phòng %s.", c.Code, c.From.VN(), c.Room), fmt.Sprintf("The parties are bound by lease contract No. %s, which started on %s. Party B is living in room %s.", c.Code, dateEn(c.From), c.Room)},
				{fmt.Sprintf("Thời hạn thuê hết vào ngày %s, nay được gia hạn đến %s ngày %s.", c.OldTo.VN(), c.CheckOutTime, c.NewTo.VN()), fmt.Sprintf("The lease term ending on %s is extended to %s on %s.", dateEn(c.OldTo), c.CheckOutTime, dateEn(c.NewTo))},
			}},
			{Bi{"Tiền thuê", "Rent"}, []Bi{rent}},
			{Bi{"Tiền cọc", "Deposit"}, []Bi{deposit}},
			{Bi{"Điều khoản chung", "General terms"}, []Bi{
				{"Các điều khoản khác của hợp đồng và phụ lục trước, nếu có, giữ nguyên. Phụ lục này là một phần của hợp đồng.", "All other terms of the contract and of earlier addenda, if any, stay the same. This addendum is part of the contract."},
				{"Bên B là người nước ngoài phải có thị thực hoặc giấy tờ cư trú còn hiệu lực trong thời gian gia hạn và gửi bản mới cho Bên A.", "If Party B is a foreign national, Party B must keep a valid visa or residence document during the extended term and send Party A any new document."},
				{"Phụ lục có hiệu lực từ ngày ký, lập bằng tiếng Việt và tiếng Anh thành 2 bản như nhau, mỗi bên giữ 1 bản. Khi hai bản ngôn ngữ khác nhau thì áp dụng bản tiếng Việt.", "This addendum takes effect on the signing date. It is made in Vietnamese and English in 2 identical copies, one for each party. If the two languages differ, the Vietnamese text applies."},
			}},
		},
	}
}

// AddendumNumber: BK00012/PL01.
func AddendumNumber(code string, n int32) string { return fmt.Sprintf("%s/PL%02d", code, n) }
