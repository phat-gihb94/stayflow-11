/**
 * Loại giấy tờ cho phép khách nước ngoài ở lại, để quản lý chọn sẵn.
 * Nguồn: Luật Nhập cảnh, xuất cảnh, quá cảnh, cư trú của người nước ngoài và các lần sửa đổi
 * (51/2019/QH14, 23/2023/QH15, sửa đổi hiệu lực 01/7/2026), tra ngày 27/12/2026.
 * `max` chỉ là gợi ý thời hạn dài nhất; ngày hết hạn luôn theo dấu nhập cảnh hoặc thẻ.
 */
export type PermitType = { label: string; max?: string; maxDays?: number };

const DAY = (n: number) => ({ max: `tối đa ${n} ngày`, maxDays: n });
const YEAR = (n: number) => ({ max: `tối đa ${n} năm`, maxDays: n * 366 });

export const PERMIT_GROUPS: { group: string; types: PermitType[] }[] = [
  {
    group: "Không cần visa",
    types: [
      { label: "Miễn thị thực theo quốc tịch", max: "số ngày tùy quốc tịch, nhiều nước là 45 ngày" },
      { label: "Giấy miễn thị thực (Việt kiều, thân nhân)", max: "theo dấu nhập cảnh" },
      { label: "Thẻ miễn thị thực đặc biệt", max: "90 ngày mỗi lần nhập cảnh", maxDays: 90 },
      { label: "Thẻ doanh nhân APEC (ABTC)", max: "90 ngày mỗi lần nhập cảnh", maxDays: 90 },
    ],
  },
  {
    group: "Visa hay gặp",
    types: [
      { label: "EV · Visa điện tử", ...DAY(90) },
      { label: "DL · Du lịch", ...DAY(90) },
      { label: "VR · Thăm người thân", ...DAY(180) },
      { label: "DN1 · Làm việc với doanh nghiệp", ...YEAR(1) },
      { label: "DN2 · Chào bán dịch vụ, lập hiện diện thương mại", ...YEAR(1) },
      { label: "LĐ1 · Lao động, miễn giấy phép", ...YEAR(2) },
      { label: "LĐ2 · Lao động, có giấy phép", ...YEAR(2) },
      { label: "ĐT1 · Nhà đầu tư", ...YEAR(5) },
      { label: "ĐT2 · Nhà đầu tư", ...YEAR(5) },
      { label: "ĐT3 · Nhà đầu tư", ...YEAR(3) },
      { label: "ĐT4 · Nhà đầu tư", ...YEAR(1) },
      { label: "TT · Vợ, chồng, con", ...YEAR(1) },
      { label: "DH · Du học, thực tập", ...YEAR(1) },
    ],
  },
  {
    group: "Visa ít gặp",
    types: [
      { label: "HN · Dự hội nghị, hội thảo", ...DAY(90) },
      { label: "LS · Luật sư nước ngoài", ...YEAR(5) },
      { label: "UĐ1 · Loại mới từ 01/7/2026", ...YEAR(5) },
      { label: "UĐ2 · Loại mới từ 01/7/2026", ...YEAR(5) },
      { label: "NN1 · Tổ chức, dự án nước ngoài", ...YEAR(1) },
      { label: "NN2 · Văn phòng đại diện, chi nhánh", ...YEAR(1) },
      { label: "NN3 · Tổ chức phi chính phủ, văn phòng", ...YEAR(1) },
      { label: "PV1 · Báo chí thường trú", ...YEAR(1) },
      { label: "PV2 · Báo chí ngắn hạn", ...YEAR(1) },
      { label: "LV1 · Làm việc với cơ quan trung ương", ...YEAR(1) },
      { label: "LV2 · Làm việc với tổ chức, địa phương", ...YEAR(1) },
      { label: "NG1–NG4 · Ngoại giao", ...YEAR(1) },
      { label: "SQ · Trường hợp đặc biệt", ...DAY(30) },
    ],
  },
  {
    group: "Thẻ cư trú",
    types: [
      { label: "Thẻ tạm trú ĐT1, UĐ1, UĐ2", ...YEAR(10) },
      { label: "Thẻ tạm trú NG3, LV, LS, ĐT2, DH", ...YEAR(5) },
      { label: "Thẻ tạm trú NN1, NN2, ĐT3, TT", ...YEAR(3) },
      { label: "Thẻ tạm trú LĐ, PV1", ...YEAR(2) },
      { label: "Thẻ thường trú", max: "xem ngày ghi trên thẻ" },
    ],
  },
];

const ALL = PERMIT_GROUPS.flatMap((g) => g.types);
export const VISA_FREE_LABEL = ALL[0].label;
export const findPermitType = (label: string) => ALL.find((t) => t.label === label);
