export const BOOKING_TYPE = { SHORT_TERM: "Ngắn hạn", LONG_TERM: "Dài hạn" } as const;
export const BOOKING_STATUS = {
  CONFIRMED: "Đã đặt",
  CHECKED_IN: "Đang ở",
  CHECKED_OUT: "Đã trả phòng",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Không đến",
} as const;
export const BOOKING_SOURCE = {
  DIRECT: "Trực tiếp",
  ZALO: "Zalo",
  AIRBNB: "Airbnb",
  BOOKING: "Booking.com",
  AGODA: "Agoda",
  OTHER: "Khác",
} as const;
export const GENDER = { MALE: "Nam", FEMALE: "Nữ", OTHER: "Khác" } as const;
export const ID_TYPE = { PASSPORT: "Hộ chiếu", CCCD: "CCCD", OTHER: "Khác" } as const;
/** Tên giấy tờ trên hợp đồng và phiếu hai thứ tiếng. */
export const ID_LABEL = {
  PASSPORT: { vi: "Hộ chiếu", en: "Passport" },
  CCCD: { vi: "CCCD", en: "ID card" },
  OTHER: { vi: "Giấy tờ", en: "ID document" },
} as const;
export const CHANGE_TYPE = {
  EXTEND: "Gia hạn",
  SHORTEN: "Trả sớm",
  MOVE_ROOM: "Chuyển phòng",
  CHANGE_PRICE: "Đổi giá",
  CANCEL: "Hủy",
  NO_SHOW: "Không đến",
} as const;
export const ITEM_TYPE = {
  ROOM: "Tiền phòng",
  ELECTRIC: "Điện",
  WATER: "Nước",
  SERVICE: "Phí dịch vụ",
  EXTRA: "Phụ thu",
  DAMAGE: "Bồi thường",
  DISCOUNT: "Giảm giá",
} as const;
export const ITEM_TYPE_EN = {
  ROOM: "Room rent",
  ELECTRIC: "Electricity",
  WATER: "Water",
  SERVICE: "Service fee",
  EXTRA: "Extra charge",
  DAMAGE: "Damage",
  DISCOUNT: "Discount",
} as const;
/** Đơn vị trong bảng giá dịch vụ. Tiếng Anh: số ít, số nhiều. */
export const SERVICE_UNIT = {
  TURN: ["lượt", "time", "times"],
  DAY: ["ngày", "day", "days"],
  HOUR: ["giờ", "hour", "hours"],
  PERSON: ["người", "person", "people"],
  KG: ["kg", "kg", "kg"],
  ITEM: ["cái", "item", "items"],
  CAN: ["lon", "can", "cans"],
  BOTTLE: ["chai", "bottle", "bottles"],
  MEAL: ["suất", "serving", "servings"],
} as const;
export type ServiceUnit = keyof typeof SERVICE_UNIT;
/** Các loại khoản thêm tay vào booking. */
export const EXTRA_TYPES = ["EXTRA", "SERVICE", "DAMAGE", "DISCOUNT"] as const;
export const INVOICE_STATUS = { UNPAID: "Chưa thu", PARTIAL: "Thu một phần", PAID: "Đã thu đủ", VOID: "Đã hủy" } as const;
export const PAYMENT_METHOD = { TRANSFER: "Chuyển khoản", CASH: "Tiền mặt", CARD: "Thẻ", OTA: "Qua OTA", DEPOSIT: "Trừ vào cọc", OFFSET: "Bù trừ" } as const;
/** Các hình thức người dùng được chọn. DEPOSIT và OFFSET chỉ sinh ra khi quyết toán. */
export const MANUAL_METHODS = ["TRANSFER", "CASH", "CARD", "OTA"] as const;
export const DEPOSIT_ENTRY = { RECEIVED: "Nhận cọc", APPLIED: "Trừ vào tiền nợ", REFUNDED: "Hoàn cọc", FORFEITED: "Giữ lại cọc" } as const;
export const EXPENSE_CATEGORY = {
  ELECTRIC_WATER: "Điện nước",
  LAUNDRY: "Giặt là",
  AMENITIES: "Đồ dùng, vệ sinh",
  REPAIR: "Sửa chữa",
  INTERNET: "Internet, truyền hình",
  OTA_FEE: "Phí OTA",
  TAX: "Thuế, lệ phí",
  OTHER: "Khác",
} as const;
export const READING_KIND = { MOVE_IN: "Nhận phòng", MOVE_OUT: "Trả phòng", MONTHLY: "Hằng tháng", METER_OLD_END: "Đồng hồ cũ", METER_NEW_START: "Đồng hồ mới" } as const;
