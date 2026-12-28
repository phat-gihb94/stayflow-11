// Package constants: danh mục quyền. Đây là nguồn DUY NHẤT; app tự đồng bộ vào database khi khởi động.
package constants

type Permission struct{ Code, Module, Description string }

const (
	DashboardView    = "dashboard:view"
	RoomsView        = "rooms:view"
	RoomsUpdate      = "rooms:update"
	RoomsClean       = "rooms:clean"
	RoomsBlock       = "rooms:block"
	RoomsDoorCode    = "rooms:door-code"
	BookingsView     = "bookings:view"
	BookingsCreate   = "bookings:create"
	BookingsUpdate   = "bookings:update"
	BookingsCheckin  = "bookings:check-in-out"
	BookingsCancel   = "bookings:cancel"
	GuestsView       = "guests:view"
	GuestsUpdate     = "guests:update"
	GuestsSensitive  = "guests:sensitive"
	GuestsDeclare    = "guests:declare"
	InvoicesView     = "invoices:view"
	InvoicesCreate   = "invoices:create"
	InvoicesVoid     = "invoices:void"
	PaymentsCreate   = "payments:create"
	PaymentsVoid     = "payments:void"
	ExpensesView     = "expenses:view"
	ExpensesManage   = "expenses:manage"
	InventoryView    = "inventory:view"
	InventoryManage  = "inventory:manage"
	MaintenanceView  = "maintenance:view"
	MaintenanceWrite = "maintenance:manage"
	ReportsView      = "reports:view"
	TaxManage        = "tax:manage"
	NotesManage      = "notes:manage"
	SettingsManage   = "settings:manage"
	UsersManage      = "users:manage"
	RolesManage      = "roles:manage"
	BackupManage     = "backup:manage"
	AuditView        = "audit:view"
)

const (
	RoleOwner    = "OWNER"
	RoleOperator = "OPERATOR"
	RoleViewer   = "VIEWER"
)

var Permissions = []Permission{
	{DashboardView, "Tổng quan", "Xem tổng quan"},
	{NotesManage, "Tổng quan", "Viết ghi chú chung"},
	{RoomsView, "Phòng", "Xem sơ đồ tòa nhà và phòng, không thấy tên khách"},
	{RoomsUpdate, "Phòng", "Sửa thông tin và giá phòng"},
	{RoomsClean, "Phòng", "Dọn phòng, ghi đồ thất lạc"},
	{RoomsBlock, "Phòng", "Khóa phòng để sửa chữa"},
	{RoomsDoorCode, "Phòng", "Xem và đổi mã cửa"},
	{BookingsView, "Đặt phòng", "Xem đặt phòng"},
	{BookingsCreate, "Đặt phòng", "Tạo đặt phòng"},
	{BookingsUpdate, "Đặt phòng", "Gia hạn, trả sớm, chuyển phòng, thêm khoản phát sinh"},
	{BookingsCheckin, "Đặt phòng", "Nhận phòng và trả phòng"},
	{BookingsCancel, "Đặt phòng", "Hủy đặt phòng"},
	{GuestsView, "Khách lưu trú", "Xem tên, quốc tịch, lịch sử ở"},
	{GuestsUpdate, "Khách lưu trú", "Thêm và sửa hồ sơ khách"},
	{GuestsSensitive, "Khách lưu trú", "Xem số và ảnh giấy tờ, ngày sinh, SĐT"},
	{GuestsDeclare, "Khách lưu trú", "Xuất file và đánh dấu đã khai báo lưu trú"},
	{InvoicesView, "Hóa đơn", "Xem hóa đơn và công nợ"},
	{InvoicesCreate, "Hóa đơn", "Chốt điện nước, lập hóa đơn"},
	{InvoicesVoid, "Hóa đơn", "Hủy và sửa số tiền hóa đơn"},
	{PaymentsCreate, "Hóa đơn", "Ghi nhận thu tiền"},
	{PaymentsVoid, "Hóa đơn", "Hủy khoản thu"},
	{ExpensesView, "Thu chi", "Xem chi phí"},
	{ExpensesManage, "Thu chi", "Ghi và xóa chi phí"},
	{InventoryView, "Kho", "Xem hàng tồn và thẻ kho"},
	{InventoryManage, "Kho", "Nhập, xuất, kiểm kho, sửa sản phẩm"},
	{MaintenanceView, "Bảo trì", "Xem việc bảo trì"},
	{MaintenanceWrite, "Bảo trì", "Tạo và hoàn thành việc bảo trì"},
	{ReportsView, "Báo cáo", "Xem doanh thu, lợi nhuận, công suất"},
	{TaxManage, "Báo cáo", "Xem, sửa số và tải tờ khai thuế"},
	{SettingsManage, "Hệ thống", "Sửa cấu hình và tài khoản ngân hàng"},
	{UsersManage, "Hệ thống", "Quản lý tài khoản và ủy quyền tạm thời"},
	{RolesManage, "Hệ thống", "Quản lý vai trò và quyền"},
	{BackupManage, "Hệ thống", "Sao lưu và khôi phục dữ liệu"},
	{AuditView, "Hệ thống", "Xem nhật ký thao tác"},
}

// Quyền mặc định của hai vai trò có sẵn; OWNER luôn có mọi quyền.
var (
	ViewerPermissions   = []string{DashboardView, RoomsView, BookingsView, GuestsView, InvoicesView, ExpensesView, InventoryView, MaintenanceView, ReportsView}
	OperatorPermissions = append([]string{RoomsClean, RoomsBlock, RoomsDoorCode, BookingsCreate, BookingsUpdate, BookingsCheckin, BookingsCancel,
		GuestsUpdate, GuestsSensitive, GuestsDeclare, InvoicesCreate, PaymentsCreate, ExpensesManage, InventoryManage, MaintenanceWrite, TaxManage, NotesManage}, ViewerPermissions...)
)

// Banks: mã BIN theo danh mục ngân hàng tham gia Napas 247.
var Banks = map[string]string{
	"970436": "Vietcombank", "970415": "VietinBank", "970418": "BIDV", "970405": "Agribank", "970407": "Techcombank", "970422": "MB Bank",
	"970416": "ACB", "970432": "VPBank", "970423": "TPBank", "970403": "Sacombank", "970437": "HDBank", "970441": "VIB", "970443": "SHB",
	"970426": "MSB", "970448": "OCB", "970440": "SeABank", "970431": "Eximbank", "970449": "LPBank",
}
