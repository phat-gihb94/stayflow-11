// Tình trạng phòng, kênh đặt, loại chi, lý do lưu trú nằm trong danh mục (database), xem src/features/catalog.tsx.
export type Tone = "ready" | "occupied" | "dirty" | "maintenance" | "violet" | "teal" | "neutral";
export type Labels = Record<string, { label: string; tone: Tone }>;

export const bookingStatus: Labels = {
  CONFIRMED: { label: "Chờ nhận phòng", tone: "dirty" },
  CHECKED_IN: { label: "Đang ở", tone: "occupied" },
  CHECKED_OUT: { label: "Đã trả phòng", tone: "neutral" },
  CANCELLED: { label: "Đã hủy", tone: "maintenance" },
  NO_SHOW: { label: "Không tới", tone: "maintenance" },
};
export const invoiceStatus: Labels = {
  UNPAID: { label: "Chưa thu", tone: "maintenance" },
  PARTIAL: { label: "Thu một phần", tone: "dirty" },
  PAID: { label: "Đã thu đủ", tone: "ready" },
  VOID: { label: "Đã hủy", tone: "neutral" },
};
export const requestStatus: Labels = {
  NEW: { label: "Mới", tone: "maintenance" },
  CONTACTED: { label: "Đã liên hệ", tone: "dirty" },
  CONVERTED: { label: "Đã đặt phòng", tone: "ready" },
  REJECTED: { label: "Bỏ qua", tone: "neutral" },
};
/** Chỗ điền tự động trong tin nhắn mẫu, xem stayflow_be/internal/service/guest_services.go. */
export const placeholders: Record<string, string> = {
  ten_khach: "Tên khách", ma: "Mã đặt phòng", phong: "Số phòng", ngay_nhan: "Ngày nhận phòng", ngay_tra: "Ngày trả phòng", gio_nhan: "Giờ nhận phòng", gio_tra: "Giờ trả phòng",
  con_no: "Số tiền còn nợ", hoa_don: "Phiếu còn nợ và hạn trả", chuyen_khoan: "Tài khoản nhận tiền và nội dung chuyển khoản", con_lai: "Số ngày còn lại tới ngày trả phòng",
  dia_chi: "Địa chỉ", ban_do: "Link bản đồ", link: "Link thông tin cho khách", co_so: "Tên tòa nhà", dien_thoai: "Điện thoại của tòa nhà",
};
export const messageUse: Record<string, string> = { ANY: "Lúc nào cũng được", ARRIVAL: "Khách sắp đến", PAYMENT: "Khách còn nợ tiền", CHECKOUT: "Sắp trả phòng", RENEWAL: "Hợp đồng tháng sắp hết hạn", LEFT: "Khách đã trả phòng" };
/** Ảnh cho phiếu in và thư, sửa ở Cấu hình chứ không ở Trang giới thiệu. */
export const slipSlots = ["LOGO", "SLIP_COVER"];
export const bookingType: Record<string, string> = { SHORT_TERM: "Theo đêm", LONG_TERM: "Theo tháng" };
export const method: Record<string, string> = { CASH: "Tiền mặt", TRANSFER: "Chuyển khoản", CARD: "Thẻ", OTA: "Qua kênh đặt phòng", DEPOSIT: "Cấn trừ cọc" };
export const gender: Record<string, string> = { "": "Chưa ghi", MALE: "Nam", FEMALE: "Nữ", OTHER: "Khác" };
export const idType: Record<string, string> = { CCCD: "Căn cước / CCCD", PASSPORT: "Hộ chiếu", OTHER: "Giấy tờ khác" };
export const depositType: Record<string, string> = { RECEIVED: "Nhận cọc", APPLIED: "Cấn trừ vào hóa đơn", REFUNDED: "Hoàn cọc", FORFEITED: "Giữ cọc" };
export const chargeType: Record<string, string> = { EXTRA: "Phát sinh", SERVICE: "Dịch vụ", DAMAGE: "Hư hỏng", DISCOUNT: "Giảm giá" };
export const stockType: Record<string, string> = { IN: "Nhập kho", OUT: "Xuất dùng", SALE: "Bán cho khách", ADJUST: "Kiểm kho" };
/** Tình trạng và lỗi của tài sản, in song ngữ trên biên bản bàn giao. */
export const assetCondition: Record<string, { vi: string; en: string }> = { NEW: { vi: "Mới", en: "New" }, GOOD: { vi: "Tốt", en: "Good" }, WORN: { vi: "Đã cũ, dùng được", en: "Worn, working" }, FAULTY: { vi: "Có lỗi", en: "Has a fault" } };
export const assetIssue = { DAMAGED: { vi: "Hỏng", en: "Damaged" }, LOST: { vi: "Mất", en: "Lost" } };
/** Việc bảo trì không thuộc phòng nào. */
export const sharedArea = "Khu vực chung";
export const assetWork: Record<string, string> = { DAMAGED: "đang hỏng, cần sửa", LOST: "đang thiếu, cần mua bù" };
export const readingKind: Record<string, string> = { MOVE_IN: "Nhận phòng", MONTHLY: "Chốt tháng", MOVE_OUT: "Trả phòng", OLD_END: "Đồng hồ cũ, số cuối", NEW_START: "Đồng hồ mới, số đầu" };

export const taxPeriod: Record<string, string> = { Y: "Cả năm", H1: "6 tháng đầu năm", H2: "6 tháng cuối năm" };
export const longTermAs: Record<string, string> = { IN_FORM: "Khai riêng, trên cùng tờ khai", SEPARATE: "Khai riêng, ở mẫu 01/BĐS", LODGING: "Gộp chung với khách theo đêm" };
export const taxKind: Record<string, string> = { MERGED: "Bản gộp chung", SPLIT: "Bản khai riêng" };
/** Nơi ghi từng khoản doanh thu trên tờ khai thuế. */
export const taxBucket = {
  lodging: { label: "Lưu trú và dịch vụ", short: "Tại nhà" }, goods: { label: "Bán đồ uống, hàng hóa", short: "Hàng hóa" }, platform_self: { label: "Khách trả tiền tại nhà", short: "Qua kênh, trả tại nhà" },
  platform_paid: { label: "Kênh thu tiền hộ", short: "Kênh thu hộ" }, rental: { label: "Tiền thuê nhà", short: "Cho thuê" },
};

export const options = (labels: Record<string, string>, ...skip: string[]) =>
  Object.entries(labels).filter(([value]) => !skip.includes(value)).map(([value, label]) => ({ value, label }));
