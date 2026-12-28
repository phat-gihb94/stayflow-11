package service

import (
	"cmp"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Câu chữ trong thư và file PDF gửi khách, theo thứ tự mailLangs. Bật tắt từng thứ tiếng ở Danh mục, Ngôn ngữ trang giới thiệu.
var mailLangs = []string{"vi", "en", "ko", "zh", "es", "ru"}

// %s trong câu mở đầu là tên nhà.
var mailWords = map[string][6]string{
	"subject":    {"Hóa đơn %s, phòng %s", "Invoice %s, room %s", "청구서 %s, 객실 %s", "账单 %s，房间 %s", "Factura %s, habitación %s", "Счёт %s, номер %s"},
	"heading":    {"Hóa đơn của bạn", "Your invoice", "청구서", "您的账单", "Su factura", "Ваш счёт"},
	"lead_due":   {"Cảm ơn bạn đã chọn %s. Dưới đây là các khoản và số tiền còn phải trả.", "Thank you for choosing %s. Here are your charges and the amount still due.", "%s을(를) 이용해 주셔서 감사합니다. 이용 내역과 결제하실 금액을 안내해 드립니다.", "感谢您选择 %s。以下是您的费用明细和待付金额。", "Gracias por elegir %s. Aquí tiene el detalle de los cargos y el importe pendiente.", "Спасибо, что выбрали %s. Ниже указаны начисления и сумма к оплате."},
	"lead_paid":  {"Cảm ơn bạn đã chọn %s. Chúng tôi đã nhận đủ tiền.", "Thank you for choosing %s. We have received your payment in full.", "%s을(를) 이용해 주셔서 감사합니다. 결제가 모두 완료되었습니다.", "感谢您选择 %s。我们已收到您的全部付款。", "Gracias por elegir %s. Hemos recibido el pago completo.", "Спасибо, что выбрали %s. Мы получили полную оплату."},
	"lead_over":  {"Cảm ơn bạn đã chọn %s. Bạn đã trả dư, chúng tôi sẽ liên hệ để hoàn lại.", "Thank you for choosing %s. You have overpaid and we will contact you about a refund.", "%s을(를) 이용해 주셔서 감사합니다. 초과 결제된 금액이 있어 환불을 위해 연락드리겠습니다.", "感谢您选择 %s。您多付了款项，我们会与您联系退款。", "Gracias por elegir %s. Ha pagado de más y nos pondremos en contacto para el reembolso.", "Спасибо, что выбрали %s. Вы переплатили, мы свяжемся с вами по поводу возврата."},
	"status":     {"Tình trạng", "Status", "결제 상태", "状态", "Estado", "Статус"},
	"paid_full":  {"Đã trả đủ", "Paid in full", "결제 완료", "已付清", "Pagado por completo", "Оплачено полностью"},
	"due":        {"Còn phải trả", "Amount due", "결제하실 금액", "待付金额", "Importe pendiente", "К оплате"},
	"over":       {"Trả dư", "Overpaid", "초과 결제 금액", "多付金额", "Pagado de más", "Переплата"},
	"due_by":     {"Hạn trả", "Due by", "결제 기한", "付款截止日期", "Fecha límite:", "Оплатить до"},
	"number":     {"Số hóa đơn", "Invoice no.", "청구서 번호", "账单编号", "N.º de factura", "Номер счёта"},
	"booking":    {"Mã đặt phòng", "Booking", "예약 번호", "预订编号", "Reserva", "Бронирование"},
	"guest":      {"Khách", "Guest", "투숙객", "客人", "Huésped", "Гость"},
	"room":       {"Phòng", "Room", "객실", "房间", "Habitación", "Номер"},
	"check_in":   {"Nhận phòng", "Check-in", "체크인", "入住", "Entrada", "Заезд"},
	"check_out":  {"Trả phòng", "Check-out", "체크아웃", "退房", "Salida", "Выезд"},
	"at_in":      {"%s, từ %s", "%s, from %s", "%s, %s부터", "%s，%s 起", "%s, desde las %s", "%s, с %s"},
	"at_out":     {"%s, trước %s", "%s, by %s", "%s, %s까지", "%s，%s 前", "%s, antes de las %s", "%s, до %s"},
	"from":       {"Từ ngày", "From", "시작일", "开始日期", "Desde", "С"},
	"to":         {"Đến ngày", "To", "종료일", "结束日期", "Hasta", "По"},
	"charges":    {"Các khoản", "Charges", "이용 내역", "费用明细", "Cargos", "Начисления"},
	"subtotal":   {"Tiền trước thuế", "Before tax", "세전 금액", "税前金额", "Antes de impuestos", "Сумма без налога"},
	"total":      {"Tổng cộng", "Total", "합계", "合计", "Total", "Итого"},
	"total_incl": {"Tổng đã gồm thuế", "Total incl. tax", "합계(세금 포함)", "合计（含税）", "Total con impuestos", "Итого с налогом"},
	"tax":        {"", "", "부가가치세(VAT)", "增值税 (VAT)", "IVA", "НДС"}, // tiếng Việt và Anh lấy từ Thông số hệ thống
	"paid":       {"Đã trả", "Paid", "결제한 금액", "已付", "Pagado", "Оплачено"},
	"reading":    {"Số cũ %s, số mới %s", "Previous reading %s, current %s", "이전 지침 %s, 현재 지침 %s", "上次读数 %s，本次读数 %s", "Lectura anterior %s, actual %s", "Предыдущее показание %s, текущее %s"},
	"scan":       {"Quét để trả tiền", "Scan to pay", "QR 코드로 결제", "扫码付款", "Escanee para pagar", "Оплата по QR-коду"},
	"how":        {"Cách trả tiền", "How to pay", "결제 방법", "付款方式", "Cómo pagar", "Как оплатить"},
	"ask":        {"Vui lòng liên hệ với chúng tôi để thanh toán.", "Please contact us to arrange your payment.", "결제 방법은 저희에게 문의해 주세요.", "请与我们联系以安排付款。", "Póngase en contacto con nosotros para realizar el pago.", "Свяжитесь с нами, чтобы договориться об оплате."},
	"bank":       {"Ngân hàng", "Bank", "은행", "银行", "Banco", "Банк"},
	"account":    {"Số tài khoản", "Account no.", "계좌번호", "账号", "N.º de cuenta", "Номер счёта в банке"},
	"holder":     {"Chủ tài khoản", "Account name", "예금주", "户名", "Titular", "Владелец счёта"},
	"reference":  {"Nội dung", "Reference", "이체 메모", "转账附言", "Concepto", "Назначение платежа"},
	"note":       {"Bản PDF đính kèm để bạn lưu hoặc in. Phiếu này không thay cho hóa đơn điện tử.", "A PDF copy is attached for you to keep or print. This is not a tax invoice.", "보관하거나 인쇄하실 수 있도록 PDF 파일을 첨부했습니다. 이 문서는 세금계산서가 아닙니다.", "随信附上 PDF 文件，供您保存或打印。本单据不是税务发票。", "Adjuntamos una copia en PDF para guardar o imprimir. Este documento no es una factura fiscal.", "К письму приложен файл PDF, его можно сохранить или распечатать. Это не налоговый счёт-фактура."},
	// Chỉ dùng trong file PDF
	"doc_title":    {"Phiếu báo tiền", "Payment notice", "청구서", "账单", "Aviso de pago", "Счёт на оплату"},
	"doc_number":   {"Số phiếu", "No.", "번호", "编号", "N.º", "Номер счёта"},
	"doc_booking":  {"Đặt phòng", "Booking", "예약", "预订", "Reserva", "Бронь"},
	"issued":       {"Ngày lập", "Issued", "발행일", "开具日期", "Emitido", "Дата счёта"},
	"nights":       {"Số đêm", "Nights", "숙박 일수", "晚数", "Noches", "Ночей"},
	"head_due":     {"%s còn phải trả", "%s due", "결제하실 금액 %s", "待付 %s", "%s pendiente", "К оплате %s"},
	"head_over":    {"%s trả dư", "%s overpaid", "초과 결제 %s", "多付 %s", "%s pagado de más", "Переплата %s"},
	"description":  {"Nội dung", "Description", "내용", "项目", "Descripción", "Описание"},
	"qty":          {"SL", "Qty", "수량", "数量", "Cant.", "Кол-во"},
	"unit_price":   {"Đơn giá", "Unit price", "단가", "单价", "Precio", "Цена"},
	"tax_col":      {"Thuế", "Tax", "세율", "税率", "Imp.", "Налог"},
	"amount":       {"Thành tiền", "Amount", "금액", "金额", "Importe", "Сумма"},
	"received":     {"Đã nhận", "Payments received", "결제 내역", "已收款项", "Pagos recibidos", "Полученные платежи"},
	"refund":       {"hoàn tiền", "refund", "환불", "退款", "reembolso", "возврат"},
	"pay_CASH":     {"tiền mặt", "cash", "현금", "现金", "efectivo", "наличные"},
	"pay_TRANSFER": {"chuyển khoản", "bank transfer", "계좌이체", "银行转账", "transferencia", "банковский перевод"},
	"pay_CARD":     {"thẻ", "card", "카드", "银行卡", "tarjeta", "карта"},
	"pay_OTA":      {"kênh đặt phòng", "booking channel", "예약 채널", "预订平台", "canal de reserva", "сервис бронирования"},
	"pay_DEPOSIT":  {"trừ tiền cọc", "from deposit", "보증금에서 차감", "从押金扣除", "del depósito", "из депозита"},
	"thanks":       {"Cảm ơn quý khách", "Thank you for staying with us", "이용해 주셔서 감사합니다", "感谢您的入住", "Gracias por alojarse con nosotros", "Спасибо, что остановились у нас"},
	"not_tax":      {"Phiếu này không thay cho hóa đơn điện tử", "This is not a tax invoice", "이 문서는 세금계산서가 아닙니다", "本单据不是税务发票", "Este documento no es una factura fiscal", "Это не налоговый счёт-фактура"},
	// Quyết toán trả phòng
	"st_title":      {"Quyết toán trả phòng", "Check-out statement", "퇴실 정산서", "退房结算单", "Liquidación de salida", "Расчёт при выезде"},
	"st_subject":    {"Quyết toán trả phòng %s, phòng %s", "Check-out statement %s, room %s", "퇴실 정산서 %s, 객실 %s", "退房结算单 %s，房间 %s", "Liquidación de salida %s, habitación %s", "Расчёт при выезде %s, номер %s"},
	"st_lead":       {"Cảm ơn bạn đã ở %s. Dưới đây là toàn bộ các khoản của lần ở này.", "Thank you for staying at %s. Here is the full account of your stay.", "%s을(를) 이용해 주셔서 감사합니다. 이번 숙박의 전체 정산 내역입니다.", "感谢您入住 %s。以下是您本次入住的全部费用。", "Gracias por alojarse en %s. Este es el detalle completo de su estancia.", "Спасибо, что остановились в %s. Ниже полный расчёт за ваше проживание."},
	"st_invoice":    {"Hóa đơn %s", "Invoice %s", "청구서 %s", "账单 %s", "Factura %s", "Счёт %s"},
	"st_settled":    {"Đã quyết toán xong", "Fully settled", "정산 완료", "已结清", "Cuenta saldada", "Расчёт завершён"},
	"st_refund":     {"Hoàn lại cho bạn", "Refund to you", "환불해 드릴 금액", "应退还给您", "Reembolso a su favor", "К возврату вам"},
	"st_held":       {"Trừ tiền cọc đang giữ", "Less deposit held", "보유 중인 보증금 차감", "扣除所持押金", "Menos depósito retenido", "Минус удерживаемый депозит"},
	"deposit":       {"Tiền cọc", "Deposit", "보증금", "押金", "Depósito", "Депозит"},
	"dep_RECEIVED":  {"nhận cọc", "received", "수령", "收取", "recibido", "получен"},
	"dep_APPLIED":   {"trừ vào hóa đơn", "applied to invoice", "청구서에 충당", "抵扣账单", "aplicado a la factura", "зачтён в счёт"},
	"dep_REFUNDED":  {"hoàn cọc", "refunded", "환불", "退还", "devuelto", "возвращён"},
	"dep_FORFEITED": {"giữ cọc", "retained", "몰수", "不予退还", "no reembolsable", "удержан"},
	// Thư cảm ơn sau khi trả phòng: %s là tên nhà, tên khách, rồi tên nhà và hai ngày
	"th_subject":    {"Cảm ơn bạn đã ở %s", "Thank you for staying at %s", "%s을(를) 이용해 주셔서 감사합니다", "感谢您入住 %s", "Gracias por alojarse en %s", "Спасибо, что остановились в %s"},
	"th_heading":    {"Cảm ơn %s", "Thank you, %s", "%s 님, 감사합니다", "%s，谢谢您", "Gracias, %s", "%s, спасибо вам"},
	"th_lead":       {"Cảm ơn bạn đã ở %s (%s – %s). Chúng tôi rất vui được đón bạn.", "Thank you for staying at %s (%s – %s). It was a pleasure to have you with us.", "%s에 머물러 주셔서 감사합니다(%s – %s). 모시게 되어 기뻤습니다.", "感谢您入住 %s（%s – %s）。很高兴能接待您。", "Gracias por alojarse en %s (%s – %s). Ha sido un placer recibirle.", "Спасибо, что остановились в %s (%s – %s). Мы были рады принимать вас."},
	"th_ask":        {"Nếu có vài phút, bạn viết giúp chúng tôi một đánh giá trên Google Maps nhé. Nhận xét thật của bạn giúp khách sau dễ chọn và giúp chúng tôi làm tốt hơn.", "If you have a few minutes, please leave us a review on Google Maps. Your honest feedback helps future guests choose and helps us improve.", "잠시 시간이 되신다면 Google 지도에 리뷰를 남겨 주세요. 솔직한 의견은 다음 손님의 선택과 저희의 개선에 큰 도움이 됩니다.", "如果您有几分钟时间，请在 Google 地图上给我们留下评价。您的真实反馈能帮助以后的客人选择，也能帮助我们改进。", "Si tiene unos minutos, déjenos una reseña en Google Maps. Su opinión sincera ayuda a futuros huéspedes a elegir y a nosotros a mejorar.", "Если у вас есть несколько минут, оставьте отзыв о нас в Google Картах. Ваше честное мнение поможет будущим гостям с выбором, а нам — стать лучше."},
	"th_button":     {"Viết đánh giá", "Write a review", "리뷰 작성하기", "撰写评价", "Escribir una reseña", "Написать отзыв"},
	"th_note":       {"Có điều gì chưa hài lòng, bạn cứ trả lời thư này để chúng tôi biết.", "If anything was not right, just reply to this email and let us know.", "불편하셨던 점이 있다면 이 메일에 답장으로 알려 주세요.", "如有任何不满意之处，请直接回复此邮件告诉我们。", "Si algo no fue de su agrado, responda a este correo y cuéntenoslo.", "Если что-то вам не понравилось, просто ответьте на это письмо."},
	"adjust":        {"Điều chỉnh", "Adjustment", "금액 조정", "金额调整", "Ajuste", "Корректировка"},
	"damaged":       {"Hỏng", "Damaged", "파손", "损坏", "Dañado", "Повреждено"},
	"lost":          {"Mất", "Lost", "분실", "遗失", "Perdido", "Утеряно"},
	"removed":       {"Trừ lại", "Reversed", "취소", "冲销", "Anulado", "Отменено"},
	"item_ROOM":     {"", "Room charge", "객실 요금", "房费", "Alojamiento", "Проживание"},
	"item_ELECTRIC": {"", "Electricity", "전기 요금", "电费", "Electricidad", "Электричество"},
	"item_WATER":    {"", "Water", "수도 요금", "水费", "Agua", "Вода"},
	"item_SERVICE":  {"", "Service", "서비스", "服务费", "Servicio", "Услуга"},
	"item_EXTRA":    {"", "Extra charge", "추가 요금", "附加费用", "Cargo adicional", "Дополнительная плата"},
	"item_DAMAGE":   {"", "Damage", "파손 배상", "损坏赔偿", "Daños", "Возмещение ущерба"},
	"item_DISCOUNT": {"", "Discount", "할인", "折扣", "Descuento", "Скидка"},
}

// words trả về câu chữ của một thứ tiếng; tiếng lạ thì dùng tiếng Anh.
func words(lang string) func(string) string {
	i := max(slices.Index(mailLangs, lang), 0)
	if i == 0 && lang != "vi" {
		i = 1
	}
	return func(key string) string { return mailWords[key][i] }
}

var nationLang = map[string]string{
	"KR": "ko", "KP": "ko", "CN": "zh", "TW": "zh", "HK": "zh", "MO": "zh", "RU": "ru", "BY": "ru", "KZ": "ru", "KG": "ru",
	"ES": "es", "MX": "es", "AR": "es", "CO": "es", "CL": "es", "PE": "es", "VE": "es", "EC": "es", "BO": "es", "PY": "es", "UY": "es", "CR": "es", "PA": "es", "CU": "es", "DO": "es", "GT": "es", "HN": "es", "NI": "es", "SV": "es",
}

// activeMailLangs là các thứ tiếng đang bật trong Danh mục và đã có câu chữ cho thư. Tiếng Việt và Anh luôn có.
func activeMailLangs(lookups []repo.Lookup) []string {
	on := languages(lookups)
	return slices.DeleteFunc(slices.Clone(mailLangs), func(code string) bool {
		return code != "vi" && code != "en" && !slices.ContainsFunc(on, func(l Language) bool { return l.Code == code })
	})
}

// guestLang chọn tiếng cho khách: người Việt dùng tiếng Việt; khách khác dùng tiếng đã chọn khi gửi yêu cầu trên trang web, rồi tới tiếng theo quốc tịch, còn lại tiếng Anh.
func guestLang(nationality, asked string, active []string) string {
	if nationality == "VN" {
		return "vi"
	}
	for _, code := range []string{asked, nationLang[nationality]} {
		if code != "" && code != "vi" && slices.Contains(active, code) {
			return code
		}
	}
	return "en"
}

// mailMoney viết số tiền theo cách quen dùng của từng thứ tiếng. Ngoài tiếng Việt thì ghi VND cho rõ.
func mailMoney(lang string, n int64) string {
	s := vnd(n)
	if lang == "vi" {
		return s
	}
	s = strings.TrimSuffix(s, " ₫")
	switch lang {
	case "es":
	case "ru":
		s = strings.ReplaceAll(s, ".", "\u00a0")
	default:
		s = strings.ReplaceAll(s, ".", ",")
	}
	return s + "\u00a0VND"
}

func mailNumber(lang string, n float64) string {
	if s := quantity(n); lang == "vi" || lang == "es" || lang == "ru" {
		return s
	} else {
		return strings.Replace(s, ",", ".", 1)
	}
}

// mailDate tránh kiểu 03/04 mà mỗi nước hiểu một cách.
func mailDate(lang string, d day.Day) string {
	switch lang {
	case "en":
		return d.Start().Format("2 Jan 2006")
	case "ko", "zh":
		return string(d)
	case "ru":
		return d.Start().Format("02.01.2006")
	}
	return d.VN()
}

// removedPrefix đứng trước tên khoản ở dòng trừ lại.
const removedPrefix = "Bỏ khoản ghi nhầm: "

var (
	fullDate  = regexp.MustCompile(`(\d{2})/(\d{2})/(\d{4})`)
	monthOnly = regexp.MustCompile(`(\d{2})/(\d{4})(?: \((\d+) đêm, (\d+)%\))?`)
)

// itemDetail viết lại mô tả tiếng Việt của một khoản cho khách nước ngoài: ngày theo kiểu của họ, dịch vụ theo tên tiếng Anh trong mục Dịch vụ.
// Chỉ chữ người dùng tự gõ cho khoản thêm là giữ nguyên, vì không dịch được mà bỏ đi thì khách không biết khoản gì.
func itemDetail(it repo.InvoiceItem, lang string, services []repo.Service) string {
	w := words(lang)
	switch it.Type {
	case "ROOM", "ELECTRIC", "WATER":
		var dates []string
		for _, m := range fullDate.FindAllString(it.Description, 2) {
			if d, err := time.Parse("02/01/2006", m); err == nil {
				dates = append(dates, mailDate(lang, day.Of(d)))
			}
		}
		if len(dates) > 0 {
			return strings.Join(dates, " – ")
		}
		m := monthOnly.FindStringSubmatch(it.Description)
		if m == nil {
			return ""
		}
		out := m[1] + "/" + m[2]
		if m[3] != "" {
			out += fmt.Sprintf(" (%s: %s, %s%%)", w("nights"), m[3], m[4])
		}
		return out
	}
	if strings.HasPrefix(it.Description, "Điều chỉnh: ") { // lý do là ghi chú nội bộ
		return w("adjust")
	}
	if text, back := strings.CutPrefix(it.Description, removedPrefix); lang != "vi" && it.Type == "DAMAGE" {
		for kind, word := range map[string]string{"DAMAGED": "damaged", "LOST": "lost"} {
			if name, ok := strings.CutPrefix(text, "Bồi thường "+issueNames[kind]+": "); ok {
				if back {
					return w("removed") + ": " + name
				}
				return w(word) + ": " + name
			}
		}
	}
	for _, s := range services {
		if it.Description == s.NameVi || it.Description == s.NameVi+" ("+s.Unit+")" {
			return cmp.Or(s.NameEn, it.Description)
		}
	}
	return it.Description
}
