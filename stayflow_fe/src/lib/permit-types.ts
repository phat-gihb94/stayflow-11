/**
 * Loại giấy tờ cho phép khách nước ngoài ở lại, để chọn sẵn. value là chữ được lưu và in lên phiếu, nên visa chỉ ghi ký hiệu.
 * Nguồn: Luật Nhập cảnh, xuất cảnh, quá cảnh, cư trú của người nước ngoài và các lần sửa đổi, xem ngày 27/12/2026.
 * max chỉ là gợi ý thời hạn dài nhất. Ngày hết hạn luôn theo dấu nhập cảnh hoặc thẻ.
 */
interface PermitType { value: string; name?: string; max: string }
export const VISA_FREE = "Miễn thị thực";
export const permitTypes: PermitType[] = [
  { value: VISA_FREE, name: "Miễn thị thực theo quốc tịch", max: "số ngày tùy quốc tịch" },
  { value: "Giấy miễn thị thực", name: "Giấy miễn thị thực (Việt kiều, thân nhân)", max: "theo dấu nhập cảnh" },
  { value: "Thẻ miễn thị thực đặc biệt", max: "90 ngày mỗi lần nhập cảnh" },
  { value: "Thẻ ABTC", name: "Thẻ doanh nhân APEC (ABTC)", max: "90 ngày mỗi lần nhập cảnh" },
  { value: "EV", name: "Visa điện tử", max: "90 ngày" },
  { value: "DL", name: "Du lịch", max: "90 ngày" },
  { value: "VR", name: "Thăm người thân", max: "180 ngày" },
  { value: "DN1", name: "Làm việc với doanh nghiệp", max: "1 năm" },
  { value: "DN2", name: "Chào bán dịch vụ, lập hiện diện thương mại", max: "1 năm" },
  { value: "LĐ1", name: "Lao động, không cần giấy phép", max: "2 năm" },
  { value: "LĐ2", name: "Lao động, có giấy phép", max: "2 năm" },
  { value: "ĐT1", name: "Nhà đầu tư", max: "5 năm" },
  { value: "ĐT2", name: "Nhà đầu tư", max: "5 năm" },
  { value: "ĐT3", name: "Nhà đầu tư", max: "3 năm" },
  { value: "ĐT4", name: "Nhà đầu tư", max: "1 năm" },
  { value: "TT", name: "Vợ, chồng, con", max: "1 năm" },
  { value: "DH", name: "Du học, thực tập", max: "1 năm" },
  { value: "HN", name: "Dự hội nghị, hội thảo", max: "90 ngày" },
  { value: "LS", name: "Luật sư nước ngoài", max: "5 năm" },
  { value: "UĐ1", name: "Loại mới từ 01/7/2026", max: "5 năm" },
  { value: "UĐ2", name: "Loại mới từ 01/7/2026", max: "5 năm" },
  { value: "NN1", name: "Tổ chức, dự án nước ngoài", max: "1 năm" },
  { value: "NN2", name: "Văn phòng đại diện, chi nhánh", max: "1 năm" },
  { value: "NN3", name: "Tổ chức phi chính phủ, văn phòng", max: "1 năm" },
  { value: "PV1", name: "Báo chí thường trú", max: "1 năm" },
  { value: "PV2", name: "Báo chí ngắn hạn", max: "1 năm" },
  { value: "LV1", name: "Làm việc với cơ quan trung ương", max: "1 năm" },
  { value: "LV2", name: "Làm việc với tổ chức, địa phương", max: "1 năm" },
  { value: "SQ", name: "Trường hợp đặc biệt", max: "30 ngày" },
  { value: "Thẻ tạm trú", max: "2 đến 10 năm, xem ngày ghi trên thẻ" },
  { value: "Thẻ thường trú", max: "xem ngày ghi trên thẻ" },
];
export const permitLabel = (t: PermitType) => (!t.name ? t.value : t.name.startsWith(t.value) || t.value.startsWith("Thẻ") ? t.name : `${t.value}, ${t.name}`);

// Số ngày miễn thị thực theo quốc tịch, xem trên vietnam.travel ngày 27/12/2026. until là ngày nhập cảnh cuối còn được miễn.
const free: { countries: string; days: number; until?: string }[] = [
  { countries: "DE FR IT ES GB RU JP KR DK SE NO FI BY", days: 45, until: "2028-03-14" },
  { countries: "BE BG HR CZ HU LU NL PL RO SK SI CH", days: 45, until: "2028-08-14" },
  { countries: "CL PA", days: 90 },
  { countries: "KH LA MY MM SG TH", days: 30 },
  { countries: "PH", days: 21 },
  { countries: "BN ID", days: 14 },
];
export function visaFreeDays(country: string, entry: string): number | null {
  const rule = free.find((r) => r.countries.split(" ").includes(country));
  return rule && (!rule.until || entry <= rule.until) ? rule.days : null;
}
