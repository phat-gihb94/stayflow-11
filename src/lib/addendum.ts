import { contractParties, DOTS, type Bi, type Contract, type ContractInput } from "./contract";
import { formatDay, formatDayEn } from "./dates";
import { formatVnd, formatVndEn, vndInWords } from "./money";
import { formatMonth } from "./rent";

export type AddendumInput = Pick<ContractInput, "owner" | "tenant" | "checkOutTime"> & {
  code: string;
  number: number;
  signDate: string;
  roomNumber: string;
  /** Ngày bắt đầu thuê theo hợp đồng gốc. */
  from: string;
  oldTo: string;
  newTo: string;
  oldPrice: number;
  newPrice: number;
  priceFrom: string;
  oldDeposit: number;
  newDeposit: number;
};

export const ADDENDUM_TITLE: Bi = { vi: "PHỤ LỤC GIA HẠN HỢP ĐỒNG THUÊ PHÒNG Ở", en: "LEASE EXTENSION ADDENDUM" };

const monthEn = (month: string) => formatDayEn(`${month}-01`).replace(/^1 /, "");

/** Phụ lục chỉ ghi những gì đổi so với hợp đồng gốc và các phụ lục trước; mọi điều còn lại giữ nguyên. */
export function buildAddendum(c: AddendumInput): Contract {
  const place = c.owner.propertyAddress || DOTS;
  const more = c.newDeposit - c.oldDeposit;
  return {
    title: ADDENDUM_TITLE,
    number: `${c.code}/PL${String(c.number).padStart(2, "0")}`,
    signDate: c.signDate,
    place: { vi: `Hôm nay, ngày ${formatDay(c.signDate)}, tại ${place}, chúng tôi gồm:`, en: `Today, ${formatDayEn(c.signDate)}, at ${place}, we are:` },
    ...contractParties(c.owner, c.tenant),
    clauses: [
      {
        title: { vi: "Gia hạn thời hạn thuê", en: "Extension of the lease term" },
        items: [
          { vi: `Hai bên đang thực hiện hợp đồng thuê phòng số ${c.code}, bắt đầu từ ngày ${formatDay(c.from)}. Bên B đang ở phòng ${c.roomNumber}.`, en: `The parties are bound by lease contract No. ${c.code}, which started on ${formatDayEn(c.from)}. Party B is living in room ${c.roomNumber}.` },
          { vi: `Thời hạn thuê hết vào ngày ${formatDay(c.oldTo)}, nay được gia hạn đến ${c.checkOutTime} ngày ${formatDay(c.newTo)}.`, en: `The lease term ending on ${formatDayEn(c.oldTo)} is extended to ${c.checkOutTime} on ${formatDayEn(c.newTo)}.` },
        ],
      },
      {
        title: { vi: "Tiền thuê", en: "Rent" },
        items: [
          c.newPrice === c.oldPrice
            ? { vi: `Tiền thuê giữ nguyên ${formatVnd(c.oldPrice)} mỗi tháng (${vndInWords(c.oldPrice)}) đến hết thời hạn gia hạn.`, en: `The rent stays at ${formatVndEn(c.oldPrice)} per month until the end of the extended term.` }
            : { vi: `Từ tháng ${formatMonth(c.priceFrom)}, tiền thuê là ${formatVnd(c.newPrice)} mỗi tháng (${vndInWords(c.newPrice)}) và giữ nguyên đến hết thời hạn gia hạn. Các tháng trước đó vẫn là ${formatVnd(c.oldPrice)} mỗi tháng.`, en: `From ${monthEn(c.priceFrom)}, the rent is ${formatVndEn(c.newPrice)} per month and stays the same until the end of the extended term. Earlier months remain at ${formatVndEn(c.oldPrice)} per month.` },
        ],
      },
      {
        title: { vi: "Tiền cọc", en: "Deposit" },
        items: [
          more > 0
            ? { vi: `Tiền cọc tăng từ ${formatVnd(c.oldDeposit)} lên ${formatVnd(c.newDeposit)}. Bên B trả thêm ${formatVnd(more)} (${vndInWords(more)}) khi ký phụ lục này.`, en: `The deposit increases from ${formatVndEn(c.oldDeposit)} to ${formatVndEn(c.newDeposit)}. Party B pays an additional ${formatVndEn(more)} on signing this addendum.` }
            : c.newDeposit > 0
              ? { vi: `Tiền cọc giữ nguyên ${formatVnd(c.newDeposit)} và tiếp tục bảo đảm cho thời hạn gia hạn.`, en: `The deposit stays at ${formatVndEn(c.newDeposit)} and continues to secure the extended term.` }
              : { vi: "Bên A không thu tiền cọc.", en: "Party A does not take a deposit." },
        ],
      },
      {
        title: { vi: "Điều khoản chung", en: "General terms" },
        items: [
          { vi: "Các điều khoản khác của hợp đồng và phụ lục trước, nếu có, giữ nguyên. Phụ lục này là một phần của hợp đồng.", en: "All other terms of the contract and of earlier addenda, if any, stay the same. This addendum is part of the contract." },
          { vi: "Bên B là người nước ngoài phải có thị thực hoặc giấy tờ cư trú còn hiệu lực trong thời gian gia hạn và gửi bản mới cho Bên A.", en: "If Party B is a foreign national, Party B must keep a valid visa or residence document during the extended term and send Party A any new document." },
          { vi: "Phụ lục có hiệu lực từ ngày ký, lập bằng tiếng Việt và tiếng Anh thành 2 bản như nhau, mỗi bên giữ 1 bản. Khi hai bản ngôn ngữ khác nhau thì áp dụng bản tiếng Việt.", en: "This addendum takes effect on the signing date. It is made in Vietnamese and English in 2 identical copies, one for each party. If the two languages differ, the Vietnamese text applies." },
        ],
      },
    ],
  };
}
