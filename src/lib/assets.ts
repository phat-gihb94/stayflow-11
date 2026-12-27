import type { Bi } from "./contract";

export const ASSET_CONDITION = {
  NEW: { vi: "Mới", en: "New" },
  GOOD: { vi: "Tốt", en: "Good" },
  WORN: { vi: "Đã cũ, dùng được", en: "Worn, working" },
  FAULTY: { vi: "Có lỗi", en: "Has a fault" },
} as const satisfies Record<string, Bi>;
export type AssetCondition = keyof typeof ASSET_CONDITION;

export const ISSUE_KIND = {
  DAMAGED: { vi: "Hỏng", en: "Damaged" },
  LOST: { vi: "Mất", en: "Lost" },
} as const satisfies Record<string, Bi>;
export type IssueKind = keyof typeof ISSUE_KIND;

/** So tên khi chép danh sách và khi chèn gợi ý: bỏ qua hoa thường, khoảng trắng thừa. */
export const assetKey = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export type AssetState = { kind: IssueKind; quantity: number };
export const countOf = (issues: AssetState[], kind: IssueKind) => issues.reduce((n, i) => n + (i.kind === kind ? i.quantity : 0), 0);

const FRESH_HOURS = 48;
/** Lần kiểm tra giữa kỳ không thay được lần kiểm tra lúc trả phòng, nên chỉ tính lần trong 2 ngày gần nhất. */
export const isFreshCheck = (at: Date | null, now = new Date()) => at !== null && now.getTime() - at.getTime() < FRESH_HOURS * 3_600_000;

/** Ghi chú trên biên bản khi món đồ đang chờ sửa. */
export const awaitingRepair = (n: number) => `${n} cái đang hỏng, chờ sửa / ${n} awaiting repair`;

/** Việc bảo trì không hẹn ngày: đồ khách làm mất thì mua bù, còn lại là sửa. */
export const jobState = (issue: { kind: IssueKind } | null) => (issue?.kind === "LOST" ? { short: "Đang thiếu", full: "Đang thiếu, cần mua bù" } : { short: "Đang hỏng", full: "Đang hỏng, cần sửa" });

/** Dòng tiền đền in trên phiếu. */
export function issueLine(kind: IssueKind, a: { name: string; nameEn: string }, quantity: number): Bi {
  return {
    vi: `Bồi thường ${ISSUE_KIND[kind].vi.toLowerCase()}: ${a.name} x${quantity}`,
    en: `${kind === "LOST" ? "Lost item" : "Damaged item"}: ${a.nameEn || a.name} x${quantity}`,
  };
}

/** Đồ thường có trong căn hộ dịch vụ, để khỏi gõ từ đầu. Giá đền để chủ nhà tự đặt. */
export const SUGGESTED_ASSETS: [name: string, nameEn: string, quantity: number][] = [
  ["Chìa khóa / thẻ từ", "Key / access card", 1],
  ["Giường", "Bed", 1],
  ["Nệm", "Mattress", 1],
  ["Bộ chăn ga", "Bedding set", 1],
  ["Gối", "Pillow", 2],
  ["Tủ quần áo", "Wardrobe", 1],
  ["Móc treo quần áo", "Clothes hanger", 10],
  ["Bàn", "Table", 1],
  ["Ghế", "Chair", 2],
  ["Rèm cửa", "Curtains", 1],
  ["Máy lạnh", "Air conditioner", 1],
  ["Điều khiển máy lạnh", "Air conditioner remote", 1],
  ["Tivi", "Television", 1],
  ["Điều khiển tivi", "TV remote", 1],
  ["Tủ lạnh", "Refrigerator", 1],
  ["Bếp điện", "Electric stove", 1],
  ["Nồi", "Pot", 1],
  ["Chảo", "Frying pan", 1],
  ["Bộ chén đũa", "Tableware set", 1],
  ["Ly", "Glass", 2],
  ["Ấm siêu tốc", "Electric kettle", 1],
  ["Máy sấy tóc", "Hair dryer", 1],
  ["Máy nước nóng", "Water heater", 1],
  ["Khăn tắm", "Bath towel", 2],
  ["Gương", "Mirror", 1],
  ["Đèn bàn", "Desk lamp", 1],
];
