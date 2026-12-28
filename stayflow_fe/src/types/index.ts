import type { Texts } from "@/lib/i18n";
export interface List<T> { items: T[]; total: number }

export interface User {
  id: number; username: string; full_name: string; role_id: number; role_name: string; permissions: string[];
  grant_role?: string; grant_ends_at?: string; must_change_password: boolean; two_step: boolean;
}
export interface Room {
  id: number; room_number: string; floor: number; position: number; room_type: string; area_m2: number; max_guests: number;
  daily_price: number; weekend_price: number; monthly_price: number; clean_status: string; notes: string; version: number;
  state: "READY" | "OCCUPIED" | "DIRTY" | "MAINTENANCE"; block_reason?: string; block_id?: number; block_end?: string;
  stay?: { id: number; code: string; type: string; check_in: string; check_out: string; guest_name: string; debt: number; overdue: boolean; /** Giá đang trả: mỗi tháng, hoặc đêm nay. 0 khi không có quyền xem tiền. */ price: number };
  /** Trống nhưng đã có người đặt, xem next_arrival. */
  reserved: boolean; tonight: { price: number; label?: string };
  next_arrival?: { id: number; code: string; type: string; check_in: string; check_out: string; guest_name: string };
  status?: Lookup; status_note: string; status_at: string | null; cover?: string; is_public: boolean;
  description_vi: string; description_en: string; seo_title_vi: string; seo_title_en: string; seo_description_vi: string; seo_description_en: string;
}
export interface CalendarBooking { id: number; code: string; room_id: number; type: string; status: string; check_in: string; check_out: string; guest_name: string }
export interface Block { id: number; room_id: number; start_date: string; end_date: string; reason: string }
export interface Rate { room_id: number; date: string; price: number; label: string }
export interface Calendar { rooms: Room[]; bookings: CalendarBooking[]; blocks: Block[]; rates: Rate[] }

export interface Booking {
  id: number; code: string; room_id: number; room_number: string; max_guests: number; guest_name: string; primary_guest_id: number; nationality: string;
  type: "SHORT_TERM" | "LONG_TERM"; source: string; check_in: string; check_out: string; actual_check_in_at: string | null; actual_check_out_at: string | null; thanked_at: string | null;
  monthly_price: number | null; deposit_required: number; status: string; group_code: string; stay_purpose: string; notes: string; debt: number; created_at: string;
  /** Mã trên Agoda, Booking.com... Rỗng khi không có quyền xem thông tin riêng của khách. */
  external_id: string; version: number;
}
export interface BookingRow extends Booking { clean_status: string; people: number; billed: number; paid: number }
export interface SharedNote { id: number; content: string; created_by_name: string; created_at: string; done_by_name: string; done_at: string | null; version: number }
export interface NoteBoard { open: SharedNote[]; done: SharedNote[] }
export interface BookingDetail extends Booking {
  guests: { id: number; guest_id: number; full_name: string; nationality: string; arrived_at: string | null; declared_at: string | null }[];
  nights: { date: string; price: number }[];
  fees: { id: number; name: string; amount: number; quantity: number }[];
  changes: { id: number; type: string; old_value: string; new_value: string; notes: string; created_at: string }[];
  readings: Reading[];
  pending_charges: { id: number; type: string; description: string; quantity: number; unit_price: number }[];
  files: FileInfo[]; renewals: Renewal[]; confirm_sent_at: string | null; confirm_sent_via: "" | "EMAIL" | "HAND";
  money?: { invoices: Invoice[]; payments: Payment[]; deposits: Deposit[]; deposit_held: number; debt: number };
}
export interface Renewal { id: number; number: number; sign_date: string; old_check_out: string; new_check_out: string; old_price: number; new_price: number; price_from: string; old_deposit: number; new_deposit: number; signed_file_id: string | null; cancelled_at: string | null }
export interface RenewalOptions { version: number; check_out: string; min_check_out: string; new_check_out: string; price: number; deposit: number; price_months: string[] }
export interface Two { vi: string; en: string }
export interface PaperView {
  title: Two; number: string; place: Two; parties: { title: Two; rows: { label: Two; value: string }[] }[]; clauses: { title: Two; items: Two[] }[]; signatures: { title: Two; name: string }[];
  booking_id: number; code: string; sign: string; cancelled: boolean; missing: { text: string; href: string }[];
}
export interface SlipLine { label: Two; detail: string; amount: number; strong: boolean }
export interface Slip {
  code: string; foreign: boolean; title: Two; greeting: Two; closing: Two; facts: { label: Two; value: Two }[]; lines: SlipLine[]; sums: SlipLine[]; notes: Two[]; blocks: { title: Two; items: Two[] }[];
  text: string; cover_id: string; missing: string[]; sent_at: string | null; sent_via: string; sent_by: string;
}
export interface DepositSlip { code: string; guest: string; room: string; required: number; held: number; amount: number; left: number; note: string; bank: string; account: string; holder: string; qr: string }
export interface ContractSettings { owner_name: string; owner_id_number: string; owner_id_issued_on: string | null; owner_id_issued_by: string; owner_address: string; terms_vi: string; terms_en: string; version: number }
export type ConfirmTexts = Record<`${"title" | "greeting" | "closing" | "cancel"}_${"vi" | "en"}`, string>;
export interface ConfirmSettings extends ConfirmTexts { version: number; defaults: ConfirmTexts; placeholders: string[] }
/** Mã ảnh chỉ có khi người xem có quyền xem giấy tờ của khách. */
export interface Reading { id: number; read_date: string; kind: string; electric: number; water: number; electric_photo: string | null; water_photo: string | null }
export interface FileInfo { id: string; kind: string; mime: string; size: number; created_at: string }
export interface Quote { nights?: { date: string; price: number; label?: string }[]; total: number; tax_mode: TaxMode; monthly_price?: number; first_month?: number; first_nights?: number; first_percent?: number }
export interface Guest {
  id: number; full_name: string; gender: string; nationality: string; id_type: string; version: number; stay_count: number;
  private?: { date_of_birth: string | null; id_number: string; residence_permit_type: string; residence_permit_expiry: string | null; visa_number: string; visa_issued_on: string | null; visa_issued_by: string; entry_date: string | null; entry_gate: string; id_issued_on: string | null; id_issued_by: string; id_expiry: string | null; permanent_address: string; phone: string; email: string; license_plate: string; notes: string };
}
export interface GuestDetail extends Guest { stays: { id: number; code: string; room_number: string; check_in: string; check_out: string; status: string; type: string }[]; files: FileInfo[] }
export interface Permit { id: number; guest_id: number; booking_id: number; full_name: string; nationality: string; room_number: string; in_house: boolean; check_in: string; check_out: string; permit_type: string; expiry: string | null; days: number; level: "" | "OK" | "SOON" | "HIGH" | "URGENT" | "LATE"; conflict: string; remind: boolean; reminded_on: string | null; reminded_by: string; message: string }
export interface Visitor { id: number; booking_id: number; code: string; room_number: string; host_name: string; full_name: string; id_type: string; id_number: string; phone: string; notes: string; arrived_at: string; left_at: string | null; recorded_by: string }
export type KnownVisitor = Pick<Visitor, "full_name" | "id_type" | "id_number" | "phone">;
export interface StayRow { kind: "GUEST" | "VISITOR"; booking_id: number; guest_id: number; room_number: string; full_name: string; nationality: string; id_type: string; id_number: string; from_at: string; to_at: string | null; nights: number; check_out: string; code: string; type: string; source: string; host_name: string }
export interface DataRequest { id: number; guest_id: number | null; person_name: string; contact: string; kind: "VIEW" | "CORRECT" | "WITHDRAW" | "DELETE"; received_date: string; note: string; acked: boolean; extended: boolean; final_due: string; step_due: string; late: boolean; done_at: string | null; done_by: string; result: string; version: number }
export interface Declaration {
  id: number; guest_id: number; booking_id: number; arrived_at: string; declared_at: string | null; declaration_ref: string; declared_by_name: string | null;
  code: string; check_in: string; check_out: string; stay_purpose: string; room_number: string; guest: Guest; missing: string[];
}
/** NONE: không ghi thuế, INCLUDED: giá đã gồm thuế, ADDED: thuế cộng thêm vào tổng. */
export type TaxMode = "NONE" | "INCLUDED" | "ADDED";
export interface ConfigValue { key: string; group_name: string; name: string; description: string; effect: string; type: "NUMBER" | "TEXT" | "CHOICE"; value: string; default_value: string; choices: string; min_value: number | null; max_value: number | null; updated_at: string }
export interface Invoice {
  id: number; number: string; booking_id: number; kind: string; title: string; period_start: string; period_end: string; total: number; paid: number; due_date: string; tax_mode: TaxMode; tax_total: number;
  status: string; void_reason: string; created_at: string; booking_code: string; booking_type: string; room_number: string; guest_name: string;
}
export interface InvoiceItem { id: number; type: string; description: string; quantity: number; unit_price: number; amount: number; old_reading: number | null; new_reading: number | null; tax_rate: number }
export interface Payment { id: number; invoice_id: number; invoice_number?: string; direction: string; amount: number; method: string; paid_date: string; notes: string; voided_at: string | null; void_reason: string; received_by_name?: string | null }
export interface Deposit { id: number; type: string; amount: number; date: string; method: string; notes: string; voided_at: string | null }
export interface InvoiceEmail { enabled: boolean; test_to: string; to: string; masked: boolean; can_save: boolean; lang: string; langs: string[]; emailed_at: string | null }
export interface InvoiceDetail extends Invoice {
  emailed_at?: string | null;
  items: InvoiceItem[]; payments: Payment[]; qr?: string; pay_note?: string; texts: Record<"tax_vi" | "tax_en" | "thanks_vi" | "thanks_en", string>;
  property: { name: string; address: string; phone: string; bank_name: string; bank_account_no: string; bank_account_name: string };
}
export interface MonthlyRow {
  booking_id: number; code: string; room_number: string; guest_name: string; last_electric: number; last_water: number; last_date: string; daily_electric: number; daily_water: number;
  billed: boolean; items?: InvoiceItem[]; total: number; tax_mode?: TaxMode; tax_total: number; invoice_id?: number; reading_id?: number;
}
export interface Expense { id: number; date: string; category: string; amount: number; room_id: number | null; room_number: string | null; description: string }
/** Khu vực chung thì room_id là null và room_number rỗng. */
export interface Maintenance { id: number; room_id: number | null; room_number: string; equipment: string; description: string; status: string; due_date: string | null; interval_days: number | null; performed_date: string | null; cost: number; /** Khác rỗng khi việc này do kiểm tra tài sản lập ra. */ issue_kind?: "" | "DAMAGED" | "LOST"; booking_id?: number }
export interface RoomAsset { id: number; room_id: number; name: string; name_en: string; quantity: number; condition: string; price: number; note: string; damaged: number; lost: number }
export interface RoomAssets { version: number; items: RoomAsset[] }
export interface AssetIssue { id: number; kind: "DAMAGED" | "LOST"; quantity: number; note: string; amount: number; billed: boolean; maintenance_status: "" | "PENDING" | "DONE" }
export interface BookingAsset extends Omit<RoomAsset, "damaged" | "lost"> { room_number: string; issues: AssetIssue[] }
export interface BookingAssets { items: BookingAsset[]; draft: boolean; version: number; room_count: number; checked_at: string | null; checked_by: string; unchecked: boolean }
export interface Product { id: number; name: string; unit: string; sale_price: number; min_stock: number; is_active: boolean; version: number; stock: number; last_in_at?: string | null; last_in_quantity?: number | null }
export interface StockSummary { id: number; name: string; unit: string; opening: number; stock_in: number; sold: number; used: number; adjusted: number; closing: number; cost: number }
export interface Expenses extends List<Expense> { totals: { category: string; amount: number }[] }
/** Khách chưa khai báo, để chọn vào file tải lên cổng. reason: số thứ tự trong reasons, 0 là chưa có gợi ý. */
export interface PortalList { items: { id: number; guest_id: number; full_name: string; room_number: string; from: string; to: string; reason: number; problems: string[] }[]; reasons: string[] }
export interface Declarations extends List<Declaration> { all: number; foreigners: number }
export interface PriceEvent { id: number; name: string; from_date: string; to_date: string; mode: "PERCENT" | "AMOUNT"; value: number; room_ids: number[] }
export interface EventPreview { nights: number; rooms: { room_id: number; room_number: string; old_min: number; old_max: number; new_min: number; new_max: number; replaced: number; booked: number }[] }
export interface Movement { id: number; type: string; quantity: number; balance: number; product_name: string; unit: string; unit_cost: number; notes: string; created_at: string; booking_code?: string | null; user_name?: string | null }
export interface MonthRow { month: string; short_term: number; long_term: number; revenue: number; expense: number; profit: number; occupancy: number; expenses: Record<string, number> }
export interface Report { from: string; to: string; months: MonthRow[]; rooms: { room_number: string; room_type: string; revenue: number; nights: number; occupancy: number }[]; sources: Record<string, number>; total: MonthRow; tax: TaxState; deposit_held: number; receivable: number }
/** Doanh thu tính thuế của năm nay so với ngưỡng: tính khi trả phòng hoặc theo tháng thuê, nên khác tiền thực thu. */
export interface TaxState { year: number; short_term: number; long_term: number; total: number; threshold: number; level: "OK" | "NEAR" | "OVER" }
export interface TaxAmounts { lodging: number; goods: number; platform_self: number; platform_paid: number; rental: number }
export interface TaxProfile { tax_code: string; name: string; address: string; ward_code: string; ward_name: string; province_code: string; province_name: string; office_code: string; office_name: string; place_code: string; place_name: string; start_date: string | null; long_term_as: "SEPARATE" | "IN_FORM" | "LODGING"; version: number }
interface TaxDue { vat: number; pit: number; total: number }
export interface TaxForm extends TaxVersion {
  year: number; period: "Y" | "H1" | "H2"; fits: string[]; range: { from: string; to: string }; label: string; deadline: string; ended: boolean; today: string; threshold: number; profile: TaxProfile; shown: TaxProfile;
  app: TaxAmounts; amounts: TaxAmounts; input: { [K in keyof TaxAmounts]: number | null } & { withheld_vat: number; withheld_pit: number; amend: number; note: string }; version: number; utilities: number;
  rows: { date: string; booking_id: number; room: string; guest: string; what: string; ref: string; amounts: TaxAmounts; total: number }[]; missing: { booking_id: number; text: string }[];
  groups: { key: number; range: string; duties: string[] }[]; absent: string[]; versions: TaxVersion[];
}
/** Phần khác nhau giữa bản gộp chung và bản khai riêng, lập từ cùng số liệu. */
export interface TaxVersion {
  kind: "MERGED" | "SPLIT"; chosen: boolean; figures: TaxAmounts; /** Tiền thuê phải khai ở mẫu 01/BĐS, không nằm trong tờ này. */ outside: number;
  estimate: { business: number; rental: number; total: number; group: number; over: boolean; rental_over: boolean; unclear: boolean; separate: TaxDue; combined: TaxDue; cut: number; on_profit: { rate: number; cost: number; pit: number; required: boolean } | null };
  quarters: { quarter: number; amount: number; deadline: string }[];
  section: { fixed: { code: string; group: string; name: string; cells: number[] }[]; c08: number[]; c09: number[]; c13: number[]; c18: number; c19: number[] }; blocked: string; xml_blocked: string;
}
export interface Totals {
  revenue: number; expense: number; profit: number; nights: number; short_nights: number; long_nights: number; available: number; occupancy: number; night_price: number; per_available: number;
  made: number; cancelled: number; no_show: number; cancel_rate: number; lead_days: number; stay_nights: number; arrivals: number; foreign_percent: number;
}
export interface Entry { id: number; date: string; kind: "IN" | "REFUND" | "FORFEITED" | "EXPENSE"; number: string; text: string; type: string; room: string; method: string; category: string; amount: number; booking_id: number }
export interface Entries extends List<Entry> { in: number; out: number }
export interface Analytics {
  from: string; to: string; prev_from: string; prev_to: string; now: Totals; before: Totals; step: "day" | "month";
  series: { date: string; short_term: number; long_term: number; revenue: number; expense: number; nights: number; occupancy: number; previous: number }[];
  methods: Record<string, number>; days: { date: string; rooms: number }[]; rooms_total: number;
  weekdays: number[]; rooms: Report["rooms"]; sources: { source: string; made: number; cancelled: number; revenue: number }[]; origins: { nationality: string; arrivals: number; nights: number }[];
  items: { type: string; amount: number }[]; expenses: Record<string, number>; debt: { not_due: number; late30: number; late60: number; older: number };
}
export interface Dashboard {
  today: string; rooms: Room[]; states: Record<string, number>; overdue_stays: number; undeclared: number; new_requests?: number;
  upcoming: { id: number; code: string; type: string; status: string; check_in: string; check_out: string; room_number: string; guest_name: string }[];
  permits?: Permit[]; data_requests?: DataRequest[]; tax_notice?: string; price_notice?: string;
  maintenance?: Maintenance[]; low_stock?: Product[]; receivables?: { amount: number; invoices: number; overdue: number }; deposit_held?: number; report?: Report; forecast?: { date: string; short_term: number; long_term: number }[];
}
export interface Settings {
  property_name: string; property_address: string; contact_phone: string; contact_zalo: string; contact_email: string; request_emails: string;
  check_in_time: string; check_out_time: string; weekend_days: number[]; odd_month_tiers: { max_nights: number; percent: number }[];
  bank_bin: string; bank_account_no: string; bank_account_name: string; electric_unit_price: number | null; water_unit_price: number | null;
  id_photo_retention_months: number; version: number; banks: Record<string, string>;
}
export interface Account { id: number; username: string; full_name: string; role_id: number; role_name: string; role_code: string; is_active: boolean; must_change_password: boolean; two_step: boolean; last_login_at: string | null; version: number; grants: { id: number; role_name: string; starts_at: string; ends_at: string }[] }
export interface Role { id: number; code: string; name: string; description: string; is_system: boolean; version: number; user_count: number; permissions: string[] }
export interface Permission { code: string; module: string; description: string }
export interface AuditLog { id: number; action: string; entity: string; summary: string; via_grant: boolean; created_at: string; user_name: string }
export interface Backups extends List<{ name: string; size: number; created_at: string }> { enabled: boolean; remote: boolean; stale: boolean; last_error?: string }
export interface PublicLink { name: string; icon: string; url: string }
export interface PublicInfo {
  name: string; address: string; phone: string; zalo: string; email: string; check_in_time: string; check_out_time: string; map_url: string;
  cover: PublicPhoto | null; site: SiteContent; channels: PublicLink[]; socials: PublicLink[]; languages: { code: string; country: string }[]; i18n: Record<string, Texts | undefined>; contacts: { code: string; name: PublicName; input: ContactInput }[]; faqs: { question: PublicName; answer: PublicName }[]; has_posts: boolean; tax_mode: TaxMode; request_keep_days: number; logo_id: string; photos: { slot: string; photo_id?: string; small_id?: string; more?: { id: string; small_id: string }[] }[];
}
export interface UtilityBill { id: number; month: string; type: "ELECTRIC" | "WATER"; usage: number; amount: number; average: number; expense_id: number | null; /** Tiền điện đã tính cho khách trong tháng đó, so với giá trên hóa đơn. */ check: { usage: number; amount: number; allowed: number; over: number; too_much: boolean } | null }
export interface UtilityBills extends List<UtilityBill> { latest: UtilityBill[]; electric_price: number | null; water_price: number | null; warnings: string[] }
export interface LostItem { id: number; room_id: number; room_number: string; description: string; found_date: string; returned_at: string | null; return_note: string; guest_name: string | null; booking_code: string | null }
export interface CleaningLog { id: number; cleaned_at: string; room_number: string; user_name: string | null }
export interface GuestInfo { wifi_name: string; wifi_password: string; map_url: string; emergency: string; guide_vi: string; guide_en: string }
export interface MessageTemplate { id: number; name: string; body_vi: string; body_en: string; used_for: string }
export interface Messages { items: { id: number; name: string; vi: string; en: string; missing: string[]; used_for: string; needed: boolean }[]; link_token: string }
export interface ExtraService { id: number; name_vi: string; name_en: string; unit: string; price: number; provider: string; is_active: boolean; is_public: boolean; billing: "USE" | "MONTHLY"; count_by: "ROOM" | "PERSON" | "ITEM"; auto_add: boolean; room_ids: number[]; icon: string }
export interface BookingRequest {
  id: number; full_name: string; contact: string; contact_via: string; contact_name: string; contact_input: ContactInput; lang: string; type: "SHORT_TERM" | "LONG_TERM"; check_in: string; check_out: string; guests: number; note: string; status: string;
  booking_id: number | null; booking_code: string | null; created_at: string;
}
export interface GuestPageData {
  property: string; address: string; phone: string; zalo: string; guest_name: string; room: string; check_in: string; check_out: string; check_in_time: string; check_out_time: string;
  map_url: string; emergency: string; guide_vi: string; guide_en: string; wifi_name?: string; wifi_password?: string; wifi_later: boolean;
  services: { name_vi: string; name_en: string; unit: string; price: number }[];
}
/** Khách cần điền gì khi chọn một kênh liên lạc. */
export type ContactInput = "" | "PHONE" | "EMAIL" | "ACCOUNT";
export type LookupKind = "ASSET" | "CONTACT" | "ROOM_STATUS" | "ROOM_TYPE" | "SPEC" | "AMENITY_GROUP" | "AMENITY" | "PHOTO_TAG" | "SOURCE" | "PURPOSE" | "EXPENSE" | "CHANNEL" | "SOCIAL" | "LANGUAGE";
export interface Lookup {
  id: number; kind: LookupKind; code: string; parent_id: number | null; name_vi: string; name_en: string; unit: string; icon: string; url: string;
  color: "" | "green" | "blue" | "amber" | "red" | "violet" | "teal" | "gray"; position: number; quantity: number; is_active: boolean; is_public: boolean; is_system: boolean; warn_check_in: boolean; clear_on_clean: boolean; input: ContactInput;
  /** Chỉ dùng cho kênh đặt phòng: ký tự đầu của mã, và có hỏi mã trên kênh hay không. */
  code_prefix: string; asks_code: boolean;
}
export interface RoomPhoto { id: string; small_id: string; room_id: number; tag_id: number | null; caption_vi: string; caption_en: string; width: number; height: number; position: number }
export interface RoomDetail extends Room {
  amenities: number[]; specs: { lookup_id: number; value_vi: string; value_en: string }[]; photos: RoomPhoto[];
  bookings?: CalendarBooking[]; maintenances?: Omit<Maintenance, "room_number">[];
}
export interface SitePhoto { slot: string; name: string; hint: string; is_shown: boolean; photo_id: string | null; small_id: string | null; more: { id: string; small_id: string }[] }
export interface SiteContent {
  title_vi: string; title_en: string; intro_vi: string; intro_en: string; daily_terms_vi: string; daily_terms_en: string; monthly_terms_vi: string; monthly_terms_en: string; house_rules_vi: string; house_rules_en: string;
  seo_title_vi: string; seo_title_en: string; seo_description_vi: string; seo_description_en: string; cover_photo_id: string | null; site_url: string; google_code: string; allow_index: boolean;
  nearby_vi: string; nearby_en: string; about_title_vi: string; about_title_en: string; about_vi: string; about_en: string;
}
export interface Faq { id: number; position: number; question_vi: string; question_en: string; answer_vi: string; answer_en: string; is_shown: boolean }
export interface Post {
  id: number; slug: string; title_vi: string; title_en: string; excerpt_vi: string; excerpt_en: string; body_vi: string; body_en: string; cover_photo_id: string | null;
  is_published: boolean; published_at: string | null; version: number; created_at: string; updated_at: string;
}
export interface PostDetail extends Post { photos: { id: string; small_id: string; width: number; height: number }[] }
export interface PublicPostCard { slug: string; title: PublicName; excerpt: PublicName; cover: PublicPhoto | null; published_at: string; updated_at: string }
export interface PublicPost extends PublicPostCard { body: PublicName; photos: { id: string; small_id: string; width: number; height: number }[] }
export interface PublicName { vi: string; en: string; icon?: string; i18n?: Texts }
export interface PublicPhoto { id: string; small_id: string; caption_vi: string; caption_en: string; tag: PublicName | null; i18n?: Texts; width: number; height: number }
export interface PublicRoom {
  id: number; slug: string; room_number: string; floor: number; position: number; room_type: PublicName; area_m2: number; max_guests: number; daily_price: number; weekend_price: number; monthly_price: number;
  description_vi: string; description_en: string; seo_title_vi: string; seo_title_en: string; photos: PublicPhoto[]; specs: { name: PublicName; value_vi: string; value_en: string; unit: string; i18n?: Texts; unit_i18n?: Texts }[]; i18n: Record<string, Texts | undefined>; amenities: { name: PublicName; items: PublicName[] }[];
  services: { name: PublicName; price: number; unit: string; monthly: boolean; icon: string }[]; events: { name: string; from_date: string; to_date: string; min_price: number; max_price: number }[];
}
export interface Translation { entity: string; entity_id: string; field: string; group: string; label: string; vi: string; en: string; text: string; outdated: boolean }
