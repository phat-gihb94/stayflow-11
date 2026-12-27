/** Nơi cấp in trên CCCD và thẻ căn cước, đổi tên theo thời gian. Mã QR không có ô này nên chỉ gợi ý theo ngày cấp. */
const CCCD_ISSUERS = [
  ["2024-07-01", "Bộ Công an"],
  ["2018-10-10", "Cục Cảnh sát quản lý hành chính về trật tự xã hội"],
  ["2016-01-01", "Cục Cảnh sát đăng ký quản lý cư trú và dữ liệu quốc gia về dân cư"],
] as const;
export const ISSUE_PLACES = CCCD_ISSUERS.map(([, name]) => name);
export const cccdIssuer = (issued: string) => CCCD_ISSUERS.find(([from]) => issued >= from)?.[1] ?? null;
