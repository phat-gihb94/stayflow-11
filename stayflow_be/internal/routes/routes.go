// Package routes: danh sách toàn bộ API. Mỗi dòng ghi rõ quyền cần có.
package routes

import (
	"context"
	"fmt"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	ct "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/controller"
	mw "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/web"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/response"
)

// Route được giữ lại để test kiểm tra mọi API đều có quyền hợp lệ.
type Route struct{ Method, Path, Permission string }

type registrar struct {
	group *gin.RouterGroup
	list  []Route
}

// Quyền là tham số bắt buộc: thiếu quyền thì không biên dịch được.
func (r *registrar) add(method, path, permission string, h gin.HandlerFunc) {
	r.group.Handle(method, path, mw.Permission(permission), h)
	r.list = append(r.list, Route{method, path, permission})
}
func (r *registrar) get(path, permission string, h gin.HandlerFunc) {
	r.add("GET", path, permission, h)
}
func (r *registrar) post(path, permission string, h gin.HandlerFunc) {
	r.add("POST", path, permission, h)
}
func (r *registrar) put(path, permission string, h gin.HandlerFunc) {
	r.add("PUT", path, permission, h)
}
func (r *registrar) del(path, permission string, h gin.HandlerFunc) {
	r.add("DELETE", path, permission, h)
}

type (
	ctx   = context.Context
	actor = *service.Actor
)

func New(cfg *config.Config, s *service.Service) (*gin.Engine, []Route) {
	gin.SetMode(gin.ReleaseMode)
	e := gin.New()
	_ = e.SetTrustedProxies(cfg.Server.TrustedProxies)
	e.ContextWithFallback = true
	e.Use(mw.Log, mw.Recover, mw.Secure(cfg))
	e.NoRoute(web.New(cfg.Server.WebDir, s), func(c *gin.Context) { response.Fail(c, apperr.NotFound) })
	h := ct.New(s, cfg)

	api := e.Group("/api/v1")
	api.GET("/health", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"code": "OK"}) })
	read, write := api.Group("", mw.Limit(s, "read", cfg.Server.PublicReads)), api.Group("", mw.Limit(s, "write", cfg.Server.PublicWrites))
	read.GET("/public/property", h.Public)
	read.GET("/public/rooms", h.PublicRooms)
	read.GET("/public/photos/:id", h.RoomPhoto(true))
	read.GET("/public/site-photos/:id", h.SitePhoto)
	read.GET("/public/posts", h.PublicPosts)
	read.GET("/public/posts/:slug", h.PublicPost)
	read.GET("/public/post-photos/:id", h.PostPhoto(true))
	write.POST("/public/guest", h.GuestPage)
	write.POST("/public/booking-requests", h.BookingRequest)
	write.POST("/auth/login", h.Login)

	r := &registrar{group: api.Group("", mw.Auth(s), mw.LimitUser(s, cfg.Server.UserCalls))}

	// Tài khoản của chính mình
	r.post("/auth/logout", mw.AnyUser, h.Logout)
	r.get("/me", mw.AnyUser, ct.Read(func(_ ctx, a actor) (actor, error) { return a, nil }))
	r.post("/me/password", mw.AnyUser, h.ChangePassword)
	r.post("/me/two-step", mw.AnyUser, ct.PostData(s.StartTwoStep))
	r.post("/me/two-step/confirm", mw.AnyUser, h.ConfirmTwoStep)
	r.post("/me/two-step/off", mw.AnyUser, ct.Post(s.StopTwoStep))

	r.get("/dashboard", constants.DashboardView, ct.Read(s.GetDashboard))
	r.get("/dashboard/export", constants.ReportsView, ct.Export("tong-quan", func(c ctx, a actor, _ struct{}) ([]byte, error) { return s.ExportDashboard(c, a) }))

	// Phòng và sơ đồ tòa nhà
	r.get("/rooms", constants.RoomsView, ct.List(s.ListRooms, func(r service.RoomView, q service.Query) bool {
		return (q.Status == "" || r.State == q.Status) && q.Has(r.RoomNumber, r.RoomType, fmt.Sprintf("tầng %d", r.Floor))
	}))
	r.get("/rooms/export", constants.RoomsView, ct.Export("phong-va-gia", func(c ctx, a actor, _ struct{}) ([]byte, error) { return s.ExportRooms(c, a) }))
	r.get("/rooms/:id", constants.RoomsView, h.RoomDetail)
	r.put("/rooms/:id/details", constants.RoomsUpdate, ct.PostID(s.SaveRoomDetail))
	r.post("/rooms/:id/status", constants.RoomsClean, ct.PostID(s.SetRoomStatus))
	r.post("/rooms/:id/photos", constants.RoomsUpdate, h.UploadRoomPhoto)
	r.put("/rooms/:id/photos", constants.RoomsUpdate, ct.PostID(s.SaveRoomPhotos))
	r.get("/room-photos/:id", constants.RoomsView, h.RoomPhoto(false))
	r.del("/room-photos/:id", constants.RoomsUpdate, h.DeleteRoomPhoto)
	// Ghi chú chung ở Tổng quan
	r.get("/notes", constants.DashboardView, ct.Read(s.ListNotes))
	r.post("/notes", constants.NotesManage, ct.Post(s.CreateNote))
	r.put("/notes/:id", constants.NotesManage, ct.PostID(s.UpdateNote))
	r.post("/notes/:id/done", constants.NotesManage, ct.PostID(s.FinishNote))
	r.del("/notes/:id", constants.NotesManage, ct.Do(s.DeleteNote))
	// Danh mục: tình trạng phòng, tiện ích, thông số, kênh đặt, loại chi...
	r.get("/site", constants.SettingsManage, ct.Read(s.GetSite))
	r.get("/site-photos", constants.SettingsManage, ct.Read(s.ListSitePhotos))
	r.put("/site-photos", constants.SettingsManage, ct.Post(s.ShowSitePhoto))
	r.post("/site-photos/:slot", constants.SettingsManage, h.UploadSitePhoto)
	r.del("/site-photos/:slot", constants.SettingsManage, h.ResetSitePhoto)
	r.del("/site-slides/:id", constants.SettingsManage, h.DeleteSiteSlide)
	r.put("/site", constants.SettingsManage, ct.Post(s.SaveSite))
	r.get("/faqs", constants.SettingsManage, ct.ReadQuery(s.ListFaqs))
	r.post("/faqs", constants.SettingsManage, ct.Post(func(c ctx, a actor, in service.FaqInput) error { return s.SaveFaq(c, a, 0, in) }))
	r.put("/faqs/:id", constants.SettingsManage, ct.PostID(s.SaveFaq))
	r.post("/faqs/:id/move", constants.SettingsManage, ct.PostID(s.MoveFaq))
	r.del("/faqs/:id", constants.SettingsManage, ct.Do(s.DeleteFaq))
	r.get("/posts", constants.SettingsManage, ct.ReadQuery(s.ListPosts))
	r.post("/posts", constants.SettingsManage, ct.Create(s.CreatePost))
	r.get("/posts/:id", constants.SettingsManage, ct.ReadID(s.GetPost))
	r.put("/posts/:id", constants.SettingsManage, ct.PostID(s.SavePost))
	r.del("/posts/:id", constants.SettingsManage, ct.Do(s.DeletePost))
	r.post("/posts/:id/photos", constants.SettingsManage, h.UploadPostPhoto)
	r.get("/post-photos/:id", constants.SettingsManage, h.PostPhoto(false))
	r.del("/post-photos/:id", constants.SettingsManage, h.DeletePostPhoto)
	r.get("/lookups", mw.AnyUser, ct.Read(s.ListLookups))
	r.post("/lookups", constants.SettingsManage, ct.Post(func(c ctx, a actor, in service.LookupInput) error { return s.SaveLookup(c, a, 0, in) }))
	r.put("/lookups/:id", constants.SettingsManage, ct.PostID(s.SaveLookup))
	r.del("/lookups/:id", constants.SettingsManage, ct.Do(s.DeleteLookup))
	r.post("/rooms", constants.RoomsUpdate, ct.Post(func(c ctx, a actor, in service.RoomInput) error { return s.SaveRoom(c, a, 0, in) }))
	r.put("/rooms/:id", constants.RoomsUpdate, ct.PostID(s.SaveRoom))
	r.post("/rooms/:id/clean", constants.RoomsClean, ct.Do(func(c ctx, a actor, id int64) error { return s.SetClean(c, a, id, true) }))
	r.get("/rooms/:id/assets", constants.RoomsView, ct.ReadID(s.ListRoomAssets))
	r.put("/rooms/:id/assets", constants.RoomsUpdate, ct.PostID(s.SaveRoomAssets))
	r.post("/rooms/:id/assets/copy", constants.RoomsUpdate, ct.PostIDData(s.CopyRoomAssets))
	r.post("/rooms/:id/dirty", constants.RoomsClean, ct.Do(func(c ctx, a actor, id int64) error { return s.SetClean(c, a, id, false) }))
	r.get("/rooms/:id/door-code", constants.RoomsDoorCode, h.DoorCode)
	r.put("/rooms/:id/door-code", constants.RoomsDoorCode, ct.PostID(func(c ctx, a actor, id int64, in struct {
		Code string `json:"code" binding:"required,max=30"`
	}) error {
		return s.SetDoorCode(c, a, id, in.Code)
	}))
	r.post("/rates", constants.RoomsUpdate, ct.Post(s.SetRates))
	r.get("/price-events", constants.RoomsView, ct.List(s.ListPriceEvents, func(e repo.PriceEvent, q service.Query) bool {
		return (q.Status == "" || (e.ToDate >= day.Today()) == (q.Status == "UPCOMING")) && q.Has(e.Name)
	}))
	r.post("/price-events", constants.RoomsUpdate, ct.Post(func(c ctx, a actor, in service.EventInput) error { return s.SaveEvent(c, a, 0, in) }))
	r.post("/price-events/preview", constants.RoomsUpdate, ct.PostData(s.PreviewEvent))
	r.put("/price-events/:id", constants.RoomsUpdate, ct.PostID(s.SaveEvent))
	r.del("/price-events/:id", constants.RoomsUpdate, ct.Do(s.DeleteEvent))
	r.post("/blocks", constants.RoomsBlock, ct.Post(s.CreateBlock))
	r.del("/blocks/:id", constants.RoomsBlock, ct.Do(s.DeleteBlock))
	r.get("/calendar", constants.BookingsView, h.Calendar)

	// Đặt phòng
	r.get("/bookings", constants.BookingsView, ct.ReadQuery(s.ListBookings))
	r.put("/bookings/:id/external-id", constants.BookingsUpdate, ct.PostID(s.SetExternalID))
	r.get("/bookings/export", constants.BookingsView, ct.Export("dat-phong", s.ExportBookings))
	r.get("/bookings/:id", constants.BookingsView, ct.ReadID(s.GetBooking))
	r.post("/bookings", constants.BookingsCreate, ct.PostData(s.CreateBooking))
	r.post("/bookings/quote", constants.BookingsCreate, ct.PostData(func(c ctx, _ actor, in service.QuoteInput) (*service.Quote, error) { return s.Quote(c, in) }))
	r.post("/bookings/:id/check-in", constants.BookingsCheckin, ct.PostID(s.CheckIn))
	r.post("/bookings/:id/check-out", constants.BookingsCheckin, ct.PostIDData(s.CheckOut))
	r.post("/bookings/:id/dates", constants.BookingsUpdate, ct.PostID(s.ChangeDates))
	r.get("/bookings/:id/assets", constants.BookingsView, ct.ReadID(s.GetBookingAssets))
	r.post("/bookings/:id/assets/check", constants.BookingsCheckin, ct.PostID(s.CheckAssets))
	r.post("/bookings/:id/assets/refresh", constants.BookingsCheckin, ct.Do(s.RefreshHandover))
	r.del("/asset-issues/:id", constants.BookingsCheckin, ct.Do(s.RemoveAssetIssue))
	r.post("/bookings/:id/move", constants.BookingsUpdate, ct.PostID(s.MoveRoom))
	r.post("/bookings/:id/charges", constants.BookingsUpdate, ct.PostID(s.AddCharge))
	r.put("/bookings/:id/fees", constants.BookingsUpdate, ct.PostID(func(c ctx, a actor, id int64, in struct {
		Fees []service.FeeInput `json:"fees" binding:"max=20,dive"`
	}) error {
		return s.SetFees(c, a, id, in.Fees)
	}))
	r.post("/bookings/:id/cancel", constants.BookingsCancel, ct.PostID(s.CancelBooking))
	r.post("/bookings/:id/guests", constants.GuestsUpdate, ct.PostIDData(s.AddGuestToBooking))
	r.post("/bookings/:id/meter", constants.InvoicesCreate, ct.PostID(s.ReplaceMeter))
	r.post("/bookings/:id/deposits", constants.PaymentsCreate, ct.PostID(s.AddDeposit))
	r.post("/readings/:id/photo", constants.InvoicesCreate, h.UploadMeterPhoto)
	r.post("/bookings/:id/files", constants.GuestsSensitive, h.UploadContract)

	// Hợp đồng, phụ lục và phiếu cho khách. Bản có số giấy tờ thì cần thêm quyền xem số giấy tờ.
	r.get("/papers/contract", constants.BookingsUpdate, ct.Sensitive(ct.ReadQuery(s.Contract)))
	r.get("/papers/contract/word", constants.BookingsUpdate, ct.Sensitive(ct.Word("hop-dong", s.ExportContract)))
	r.get("/papers/addendum", constants.BookingsUpdate, ct.Sensitive(ct.ReadQuery(s.Addendum)))
	r.get("/papers/addendum/word", constants.BookingsUpdate, ct.Sensitive(ct.Word("phu-luc", s.ExportAddendum)))
	r.get("/papers/deposit", constants.PaymentsCreate, ct.ReadQuery(s.DepositSlip))
	r.get("/bookings/:id/renewals", constants.BookingsUpdate, ct.ReadID(s.RenewalOptions))
	r.post("/bookings/:id/renewals", constants.BookingsUpdate, ct.PostIDData(s.CreateRenewal))
	r.post("/renewals/:id/cancel", constants.BookingsUpdate, ct.Do(s.CancelRenewal))
	r.post("/renewals/:id/files", constants.BookingsUpdate, ct.Sensitive(h.UploadRenewal))
	r.get("/bookings/:id/confirmation", constants.BookingsUpdate, ct.ReadID(s.ConfirmSlip))
	r.post("/bookings/:id/confirmation/sent", constants.BookingsUpdate, ct.Do(s.MarkConfirmSent))
	r.get("/bookings/:id/confirmation/email", constants.BookingsUpdate, ct.ReadID(s.ConfirmEmail))
	r.post("/bookings/:id/confirmation/email", constants.BookingsUpdate, ct.PostID(s.SendConfirm))

	r.get("/bookings/:id/messages", constants.BookingsUpdate, ct.ReadID(s.BookingMessages))
	r.get("/bookings/:id/settlement-email", constants.PaymentsCreate, ct.ReadID(s.SettlementEmail))
	r.post("/bookings/:id/settlement-email", constants.PaymentsCreate, ct.PostID(s.SendSettlement))
	r.post("/bookings/:id/thanks", constants.BookingsUpdate, ct.Do(s.SendThanks))
	r.get("/bookings/:id/guest-link", constants.BookingsUpdate, ct.ReadID(s.GuestLink))
	r.post("/bookings/:id/guest-link", constants.BookingsUpdate, ct.ReadID(s.CreateGuestLink))
	r.del("/bookings/:id/guest-link", constants.BookingsUpdate, ct.Do(s.DeleteGuestLink))
	r.get("/booking-requests", constants.BookingsView, ct.ReadQuery(s.ListBookingRequests))
	r.post("/booking-requests/:id/status", constants.BookingsCreate, ct.PostID(s.SetRequestStatus))
	r.get("/services", constants.BookingsView, ct.List(s.ListServices, func(x repo.Service, q service.Query) bool {
		return (q.Status == "" || x.Billing == q.Status) && q.Has(x.NameVi, x.NameEn, x.Provider)
	}))
	r.post("/services", constants.InventoryManage, ct.Post(func(c ctx, a actor, in service.ServiceInput) error { return s.SaveService(c, a, 0, in) }))
	r.put("/services/:id", constants.InventoryManage, ct.PostID(s.SaveService))

	// Khách lưu trú và khai báo
	r.get("/guests", constants.GuestsView, h.Guests)
	r.get("/guests/export", constants.GuestsDeclare, ct.Sensitive(ct.Export("ho-so-khach", s.ExportGuests)))
	r.get("/guests/:id", constants.GuestsView, ct.ReadID(s.GetGuest))
	r.post("/guests", constants.GuestsUpdate, ct.PostData(s.CreateGuest))
	r.put("/guests/:id", constants.GuestsUpdate, ct.PostID(s.UpdateGuest))
	r.post("/guests/:id/files", constants.GuestsSensitive, h.UploadGuestFile)
	r.get("/files/:id", constants.GuestsSensitive, h.File)
	r.del("/files/:id", constants.GuestsSensitive, h.DeleteFile)
	r.get("/permits", constants.GuestsSensitive, ct.ReadQuery(s.ListPermits))
	r.post("/permits/:id/reminded", constants.GuestsUpdate, ct.Do(s.MarkPermitReminded))
	r.get("/visitors", constants.GuestsSensitive, ct.ReadQuery(s.ListVisitors))
	r.get("/visitors/known", constants.GuestsSensitive, ct.Read(s.KnownVisitors))
	r.get("/visitors/export", constants.GuestsDeclare, ct.Sensitive(ct.Export("so-nguoi-den-tham", s.ExportVisitors)))
	r.post("/visitors", constants.GuestsUpdate, ct.PostData(s.CreateVisitor))
	r.post("/visitors/:id/left", constants.GuestsUpdate, ct.Do(s.VisitorLeft))
	r.get("/visitors/:id/files", constants.GuestsSensitive, ct.ReadID(s.VisitorFiles))
	r.post("/visitors/:id/files", constants.GuestsSensitive, h.UploadVisitorFile)
	r.get("/stay-history", constants.GuestsView, ct.ReadQuery(s.ListHistory))
	r.get("/stay-history/export", constants.GuestsDeclare, ct.Sensitive(ct.Export("lich-su-o", s.ExportHistory)))
	r.get("/data-requests", constants.GuestsSensitive, ct.ReadQuery(s.ListDataRequests))
	r.get("/data-requests/notice", constants.GuestsView, ct.Read(s.PrivacyNotice))
	r.post("/data-requests", constants.GuestsUpdate, ct.Sensitive(ct.Post(s.CreateDataRequest)))
	r.post("/data-requests/:id", constants.GuestsUpdate, ct.Sensitive(ct.PostID(s.UpdateDataRequest)))
	r.get("/declarations", constants.GuestsView, ct.ReadQuery(s.ListDeclarations))
	r.get("/declarations/print", constants.GuestsView, ct.ReadQuery(s.GuestRegister))
	r.get("/declarations/export", constants.GuestsDeclare, ct.Sensitive(ct.ExportDays("khai-bao-luu-tru", func(c *gin.Context, a actor, _ []day.Day) ([]byte, error) { return s.ExportDeclarations(c, a, "", "") })))
	r.get("/declarations/register", constants.GuestsDeclare, ct.Sensitive(ct.ExportDays("so-khach-luu-tru", func(c *gin.Context, a actor, d []day.Day) ([]byte, error) {
		return s.ExportDeclarations(c, a, d[0], d[1])
	}, "from", "to")))
	r.get("/declarations/form", constants.GuestsDeclare, ct.Sensitive(ct.ReadQuery(s.OfficialForm)))
	r.get("/declarations/form/word", constants.GuestsDeclare, ct.Sensitive(ct.Word("phieu-khai-bao", s.ExportOfficialForm)))
	r.get("/declarations/portal", constants.GuestsDeclare, ct.Sensitive(ct.ReadQuery(s.PortalGuests)))
	r.get("/declarations/portal/file", constants.GuestsDeclare, ct.Sensitive(ct.Export("khai-bao-cong-bca", s.ExportPortal)))
	r.post("/declarations/declared", constants.GuestsDeclare, ct.Post(func(c ctx, a actor, in struct {
		IDs []int64 `json:"ids" binding:"required,min=1,max=500,unique"`
	}) error {
		return s.DeclareMany(c, a, in.IDs)
	}))
	r.post("/declarations/:id", constants.GuestsDeclare, ct.PostID(func(c ctx, a actor, id int64, in struct {
		Ref string `json:"ref" binding:"max=100"`
	}) error {
		return s.Declare(c, a, id, in.Ref)
	}))
	r.post("/files/purge", constants.SettingsManage, ct.Post(func(c ctx, a actor, _ struct{}) error { _, err := s.PurgeExpiredFiles(c, a); return err }))

	// Hóa đơn, thu tiền
	r.get("/invoices", constants.InvoicesView, ct.ReadQuery(func(c ctx, _ actor, f service.InvoiceFilter) (any, error) { return s.ListInvoices(c, f) }))
	r.get("/invoices/export", constants.InvoicesView, ct.Export("hoa-don", s.ExportInvoices))
	r.get("/invoices/:id", constants.InvoicesView, ct.ReadID(func(c ctx, _ actor, id int64) (*service.InvoiceDetail, error) { return s.GetInvoice(c, id) }))
	r.get("/monthly", constants.InvoicesCreate, h.Monthly)
	r.get("/monthly/export", constants.InvoicesCreate, ct.ExportDays("dien-nuoc", func(c *gin.Context, a actor, d []day.Day) ([]byte, error) { return s.ExportMonthly(c, a, d[0]) }, "month"))
	r.post("/monthly", constants.InvoicesCreate, ct.PostData(s.BillMonthly))
	r.post("/invoices/:id/payments", constants.PaymentsCreate, ct.PostID(s.Pay))
	r.get("/invoices/:id/email", constants.PaymentsCreate, ct.ReadID(s.InvoiceEmail))
	r.post("/invoices/:id/email", constants.PaymentsCreate, ct.PostID(s.SendInvoice))
	r.post("/invoices/:id/void", constants.InvoicesVoid, ct.PostID(func(c ctx, a actor, id int64, in service.ReasonInput) error {
		return s.VoidInvoice(c, a, id, in.Reason)
	}))
	r.post("/invoices/:id/adjust", constants.InvoicesVoid, ct.PostID(s.AdjustInvoice))
	r.post("/payments/:id/void", constants.PaymentsVoid, ct.PostID(func(c ctx, a actor, id int64, in service.ReasonInput) error {
		return s.VoidPayment(c, a, id, in.Reason)
	}))

	// Chi phí, kho, bảo trì
	r.get("/expenses", constants.ExpensesView, ct.ReadQuery(s.ListExpenses))
	r.get("/expenses/export", constants.ExpensesView, ct.ExportDays("so-chi", func(c *gin.Context, a actor, d []day.Day) ([]byte, error) {
		return s.ExportExpenses(c, a, d[0], d[1], c.Query("category"), c.Query("search"))
	}, "from", "to"))
	r.post("/expenses", constants.ExpensesManage, ct.Post(s.CreateExpense))
	r.del("/expenses/:id", constants.ExpensesManage, ct.Do(s.DeleteExpense))
	r.get("/utility-bills", constants.ExpensesView, ct.ReadQuery(s.UtilityBills))
	r.post("/utility-bills", constants.ExpensesManage, ct.Post(s.CreateUtilityBill))
	r.post("/utility-bills/use-price", constants.SettingsManage, ct.Post(s.UseBillPrice))
	r.del("/utility-bills/:id", constants.ExpensesManage, ct.Do(s.DeleteUtilityBill))
	r.get("/lost-items", constants.RoomsView, ct.ReadQuery(s.ListLostItems))
	r.get("/cleaning-logs", constants.RoomsView, ct.ReadQuery(s.ListCleaningLogs))
	r.post("/lost-items", constants.RoomsClean, ct.Post(s.CreateLostItem))
	r.post("/lost-items/:id/return", constants.RoomsClean, ct.PostID(func(c ctx, a actor, id int64, in struct {
		Note string `json:"note" binding:"max=300"`
	}) error {
		return s.ReturnLostItem(c, a, id, in.Note)
	}))
	r.get("/inventory/export", constants.InventoryView, ct.Export("kho", s.ExportInventory))
	r.get("/products", constants.InventoryView, ct.List(func(c ctx, _ actor) ([]repo.ListProductsRow, error) { return s.ListProducts(c) }, func(p repo.ListProductsRow, q service.Query) bool {
		return (q.Status != "LOW" || p.IsActive && p.Stock <= int64(p.MinStock)) && q.Has(p.Name)
	}))
	r.get("/inventory/history", constants.InventoryView, ct.ReadQuery(s.StockHistory))
	r.get("/inventory/summary", constants.InventoryView, ct.ReadQuery(s.StockSummary))
	r.post("/products", constants.InventoryManage, ct.Post(func(c ctx, a actor, in service.ProductInput) error { return s.SaveProduct(c, a, 0, in) }))
	r.put("/products/:id", constants.InventoryManage, ct.PostID(s.SaveProduct))
	r.post("/products/:id/stock", constants.InventoryManage, ct.PostID(s.MoveStock))
	r.get("/maintenances", constants.MaintenanceView, ct.ReadQuery(s.ListMaintenances))
	r.post("/maintenances", constants.MaintenanceWrite, ct.Post(s.CreateMaintenance))
	r.post("/maintenances/:id/finish", constants.MaintenanceWrite, ct.PostID(s.FinishMaintenance))

	// Báo cáo
	r.get("/reports", constants.ReportsView, h.Report)
	r.get("/reports/export", constants.ReportsView, ct.ExportDays("bao-cao", func(c *gin.Context, a actor, d []day.Day) ([]byte, error) { return s.ExportReport(c, a, d[0], d[1]) }, "from", "to"))

	r.get("/analytics", constants.ReportsView, ct.ReadQuery(s.Analytics))
	r.get("/analytics/entries", constants.ReportsView, ct.ReadQuery(s.ListEntries))
	r.get("/analytics/export", constants.ReportsView, ct.Export("phan-tich", s.ExportAnalytics))
	r.get("/tax-book/export", constants.ReportsView, ct.Export("so-doanh-thu", s.ExportTaxBook))
	r.get("/tax-form", constants.TaxManage, ct.ReadQuery(s.TaxForm))
	r.put("/tax-form", constants.TaxManage, ct.Post(s.SaveTaxForm))
	r.get("/tax-form/xml", constants.TaxManage, ct.XML("01-TKN-CNKD", s.ExportTaxForm))
	r.put("/tax-profile", constants.SettingsManage, ct.Post(s.SaveTaxProfile))

	// Hệ thống
	r.get("/settings", constants.SettingsManage, ct.Read(func(c ctx, _ actor) (any, error) { return s.Settings(c) }))
	r.get("/translations", constants.SettingsManage, ct.ReadQuery(s.Translations))
	r.put("/translations", constants.SettingsManage, ct.Post(s.SaveTranslations))
	r.get("/config", constants.SettingsManage, ct.Read(s.ListConfig))
	r.put("/config", constants.SettingsManage, ct.Post(s.SaveConfig))
	r.get("/settings/email", constants.SettingsManage, ct.Read(s.EmailStatus))
	r.post("/settings/email/test", constants.SettingsManage, ct.Post(s.TestEmail))
	r.put("/settings", constants.SettingsManage, ct.Post(s.SaveSettings))
	r.get("/contract-settings", constants.SettingsManage, ct.Sensitive(ct.Read(s.ContractSettings)))
	r.put("/contract-settings", constants.SettingsManage, ct.Sensitive(ct.Post(s.SaveContractSettings)))
	r.get("/confirm-settings", constants.SettingsManage, ct.Read(s.ConfirmSettings))
	r.put("/confirm-settings", constants.SettingsManage, ct.Post(s.SaveConfirmSettings))
	r.get("/guest-info", constants.SettingsManage, ct.Read(s.GuestInfo))
	r.put("/guest-info", constants.SettingsManage, ct.Post(s.SaveGuestInfo))
	r.get("/message-templates", constants.SettingsManage, ct.Read(s.ListTemplates))
	r.post("/message-templates", constants.SettingsManage, ct.Post(func(c ctx, a actor, in service.TemplateInput) error { return s.SaveTemplate(c, a, 0, in) }))
	r.put("/message-templates/:id", constants.SettingsManage, ct.PostID(s.SaveTemplate))
	r.del("/message-templates/:id", constants.SettingsManage, ct.Do(s.DeleteTemplate))
	r.get("/users", constants.UsersManage, ct.List(func(c ctx, _ actor) ([]service.UserView, error) { return s.ListUsers(c) }, func(u service.UserView, q service.Query) bool {
		return q.Has(u.FullName, u.Username, u.RoleName)
	}))
	r.post("/users", constants.UsersManage, ct.PostData(s.CreateUser))
	r.put("/users/:id", constants.UsersManage, ct.PostID(s.UpdateUser))
	r.post("/users/:id/reset-password", constants.UsersManage, ct.ReadID(s.ResetPassword))
	r.post("/users/:id/grants", constants.UsersManage, ct.PostID(s.CreateGrant))
	r.del("/grants/:id", constants.UsersManage, ct.Do(s.RevokeGrant))
	r.get("/roles", constants.UsersManage, ct.List(func(c ctx, _ actor) ([]repo.ListRolesRow, error) { return s.ListRoles(c) }, func(r repo.ListRolesRow, q service.Query) bool {
		return q.Has(r.Name, r.Description)
	}))
	r.get("/permissions", constants.RolesManage, ct.Read(func(c ctx, _ actor) (any, error) { return s.ListPermissions(c) }))
	r.post("/roles", constants.RolesManage, ct.Post(func(c ctx, a actor, in service.RoleInput) error { return s.SaveRole(c, a, 0, in) }))
	r.put("/roles/:id", constants.RolesManage, ct.PostID(s.SaveRole))
	r.del("/roles/:id", constants.RolesManage, ct.Do(s.DeleteRole))
	r.get("/audit", constants.AuditView, ct.ReadQuery(s.ListAudit))
	r.get("/backups", constants.BackupManage, ct.ReadQuery(s.BackupStatus))
	r.post("/backups", constants.BackupManage, ct.Post(func(c ctx, a actor, _ struct{}) error { _, err := s.CreateBackup(c, a); return err }))
	r.get("/backups/:name", constants.BackupManage, h.InspectBackup)
	r.get("/backups/:name/download", constants.BackupManage, h.DownloadBackup)
	r.post("/backups/:name/restore", constants.BackupManage, h.RestoreBackup)
	return e, r.list
}
