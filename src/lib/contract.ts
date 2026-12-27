import { formatDay, formatDayEn } from "./dates";
import { formatVnd, formatVndEn, vndInWords } from "./money";
import type { OddMonthTier } from "./rent";

/** Mỗi câu có bản tiếng Việt và bản tiếng Anh; khi hai bản khác nhau thì bản tiếng Việt có giá trị (Điều cuối). */
export type Bi = { vi: string; en: string };
export type Contract = {
  title: Bi;
  number: string;
  signDate: string;
  place: Bi;
  parties: { title: Bi; rows: { label: Bi; value: string }[] }[];
  clauses: { title: Bi; items: Bi[] }[];
  signatures: { title: Bi; name: string }[];
};

type Person = { fullName: string; dateOfBirth: string | null; nationality: Bi; idLabel: Bi; idNumber: string; idIssueDate: string | null; idIssuePlace: string; idExpiry: string | null; address: string; phone: string; email: string };
export type ContractInput = {
  code: string;
  signDate: string;
  noticeDays: number;
  refundDays: number;
  owner: { name: string; idNumber: string; idIssueDate: string; idIssuePlace: string; address: string; phone: string; property: string; propertyAddress: string };
  tenant: Person;
  others: Person[];
  room: { number: string; floor: number; type: string; maxGuests: number };
  from: string;
  to: string;
  checkInTime: string;
  checkOutTime: string;
  monthlyPrice: number;
  deposit: number;
  tiers: OddMonthTier[];
  electricUnitPrice: number | null;
  waterUnitPrice: number | null;
  fees: { name: string; amount: number }[];
  bank: { name: string; accountNo: string; accountName: string } | null;
  terms: { vi: string; en: string };
};

export const CONTRACT_TITLE: Bi = { vi: "HỢP ĐỒNG THUÊ PHÒNG Ở", en: "RESIDENTIAL LEASE CONTRACT" };
export const DOTS = "…………………………………";
const or = (v: string | null) => v || DOTS;
const SHORT = "…………";
/** "số, ngày cấp, nơi cấp" trên một dòng; ô nào chưa có thì chừa chỗ viết tay. */
const paper = (p: { idNumber: string; idIssueDate: string | null; idIssuePlace: string }) => `${or(p.idNumber)}, ${p.idIssueDate ? formatDay(p.idIssueDate) : SHORT}, ${p.idIssuePlace || SHORT}`;

/** Hai bên và chỗ ký, dùng chung cho hợp đồng và phụ lục. */
export const contractParties = (owner: ContractInput["owner"], tenant: Person): Pick<Contract, "parties" | "signatures"> => ({
  parties: [
    {
      title: { vi: "BÊN CHO THUÊ (Bên A)", en: "LANDLORD (Party A)" },
      rows: [
        { label: { vi: "Họ tên", en: "Full name" }, value: or(owner.name) },
        { label: { vi: "Số CCCD, ngày cấp, nơi cấp", en: "ID number, date and place of issue" }, value: paper(owner) },
        { label: { vi: "Địa chỉ", en: "Address" }, value: or(owner.address) },
        { label: { vi: "Điện thoại", en: "Phone" }, value: or(owner.phone) },
      ],
    },
    {
      title: { vi: "BÊN THUÊ (Bên B)", en: "TENANT (Party B)" },
      rows: [
        { label: { vi: "Họ tên", en: "Full name" }, value: tenant.fullName },
        { label: { vi: "Ngày sinh", en: "Date of birth" }, value: tenant.dateOfBirth ? formatDay(tenant.dateOfBirth) : DOTS },
        { label: { vi: "Quốc tịch", en: "Nationality" }, value: tenant.nationality.vi === tenant.nationality.en ? tenant.nationality.vi : `${tenant.nationality.vi} / ${tenant.nationality.en}` },
        { label: { vi: `${tenant.idLabel.vi}, ngày cấp, nơi cấp`, en: `${tenant.idLabel.en}, date and place of issue` }, value: paper(tenant) },
        ...(tenant.idExpiry ? [{ label: { vi: "Giấy tờ có giá trị đến", en: "Document valid until" }, value: formatDay(tenant.idExpiry) }] : []),
        { label: { vi: "Địa chỉ thường trú", en: "Permanent address" }, value: or(tenant.address) },
        { label: { vi: "Điện thoại, email", en: "Phone, email" }, value: [tenant.phone, tenant.email].filter(Boolean).join(", ") || DOTS },
      ],
    },
  ],
  signatures: [
    { title: { vi: "BÊN CHO THUÊ (Bên A)", en: "Landlord" }, name: owner.name },
    { title: { vi: "BÊN THUÊ (Bên B)", en: "Tenant" }, name: tenant.fullName },
  ],
});

/** Hạn trả tiền hằng tháng (SPEC 4.4). */
const DUE_DAY = 5;

/**
 * Hợp đồng thuê theo tháng. Đủ các nội dung bắt buộc ở Điều 163 Luật Nhà ở 2023; các trường hợp chấm dứt
 * trước hạn và thời hạn báo trước theo Điều 172. Không ghi số điều luật trong hợp đồng vì Luật Nhà ở mới
 * (56/2026/QH16) có hiệu lực từ 01/07/2027, nhiều hợp đồng sẽ kéo qua ngày đó.
 */
export function buildContract(c: ContractInput): Contract {
  const price = (n: number | null, unit: Bi): Bi => ({ vi: n === null ? `${SHORT} ₫/${unit.vi}` : `${formatVnd(n)}/${unit.vi}`, en: n === null ? `VND ${SHORT}/${unit.en}` : `${formatVndEn(n)}/${unit.en}` });
  const electric = price(c.electricUnitPrice, { vi: "kWh", en: "kWh" });
  const water = price(c.waterUnitPrice, { vi: "m³", en: "m³" });
  const last = c.tiers.at(-1);
  const tiers: Bi = {
    vi: `${c.tiers.map((t) => `đến ${t.maxNights} đêm tính ${t.percent}%`).join(", ")}${last ? `, từ ${last.maxNights + 1} đêm tính 100%` : "tính 100%"}`,
    en: `${c.tiers.map((t) => `up to ${t.maxNights} nights ${t.percent}%`).join(", ")}${last ? `, ${last.maxNights + 1} nights or more 100%` : "100%"}`,
  };
  const people = [c.tenant, ...c.others];
  const listed = (lang: "vi" | "en") => people.map((p) => `${p.fullName} (${p.nationality[lang]}, ${p.idLabel[lang]} ${p.idNumber || SHORT})`).join("; ");
  const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
  const [vi, en] = [lines(c.terms.vi), lines(c.terms.en)];
  const own = Array.from({ length: Math.max(vi.length, en.length) }, (_, i) => ({ vi: vi[i] ?? "", en: en[i] ?? "" }));

  return {
    title: CONTRACT_TITLE,
    number: c.code,
    signDate: c.signDate,
    place: { vi: `Hôm nay, ngày ${formatDay(c.signDate)}, tại ${or(c.owner.propertyAddress)}, chúng tôi gồm:`, en: `Today, ${formatDayEn(c.signDate)}, at ${or(c.owner.propertyAddress)}, we are:` },
    ...contractParties(c.owner, c.tenant),
    clauses: [
      {
        title: { vi: "Phòng cho thuê", en: "The premises" },
        items: [
          { vi: `Bên A cho Bên B thuê phòng ${c.room.number}, tầng ${c.room.floor}, loại ${c.room.type}, tại ${or(c.owner.propertyAddress)} (${c.owner.property}).`, en: `Party A leases to Party B room ${c.room.number}, floor ${c.room.floor}, type ${c.room.type}, at ${or(c.owner.propertyAddress)} (${c.owner.property}).` },
          { vi: `Mục đích: chỉ để ở. Tối đa ${c.room.maxGuests} người. Người ở gồm: ${listed("vi")}.`, en: `Purpose: residential use only. Maximum ${c.room.maxGuests} people. Occupants: ${listed("en")}.` },
          { vi: "Nội thất, thiết bị và tình trạng phòng ghi trong biên bản bàn giao, hai bên ký khi nhận phòng.", en: "Furniture, equipment and the condition of the room are listed in the handover record signed by both parties at check-in." },
        ],
      },
      {
        title: { vi: "Thời hạn thuê", en: "Lease term" },
        items: [
          { vi: `Từ ${c.checkInTime} ngày ${formatDay(c.from)} đến ${c.checkOutTime} ngày ${formatDay(c.to)}. Bên A giao phòng vào ngày bắt đầu.`, en: `From ${c.checkInTime} on ${formatDayEn(c.from)} to ${c.checkOutTime} on ${formatDayEn(c.to)}. Party A hands over the room on the start date.` },
          { vi: `Muốn gia hạn, Bên B báo trước ít nhất ${c.noticeDays} ngày. Việc gia hạn và giá mới phải được hai bên đồng ý bằng văn bản hoặc tin nhắn.`, en: `To extend, Party B gives at least ${c.noticeDays} days' notice. Any extension and new rent must be agreed by both parties in writing or by message.` },
        ],
      },
      {
        title: { vi: "Tiền thuê và cách trả", en: "Rent and payment" },
        items: [
          { vi: `Tiền thuê: ${formatVnd(c.monthlyPrice)} mỗi tháng (${vndInWords(c.monthlyPrice)}). Giá này giữ nguyên trong thời hạn thuê.`, en: `Rent: ${formatVndEn(c.monthlyPrice)} per month. The rent stays the same for the whole lease term.` },
          { vi: `Trả trước theo tháng dương lịch, chậm nhất ngày ${DUE_DAY} hằng tháng hoặc ngày muộn hơn ghi trên phiếu báo tiền. Tháng đầu trả khi nhận phòng.`, en: `Rent is paid in advance for each calendar month, by day ${DUE_DAY} of the month or a later date shown on the bill. The first month is paid at check-in.` },
          { vi: `Tháng nhận phòng hoặc trả phòng mà ở không đủ tháng thì tính theo số đêm ở trong tháng đó: ${tiers.vi} tiền thuê một tháng.`, en: `For a check-in or check-out month that is not a full month, rent depends on the nights stayed in that month: ${tiers.en} of the monthly rent.` },
          c.bank
            ? { vi: `Trả bằng đồng Việt Nam, tiền mặt hoặc chuyển khoản tới ${c.bank.name}, số tài khoản ${c.bank.accountNo}, chủ tài khoản ${c.bank.accountName}.`, en: `Payment is in Vietnamese dong, in cash or by transfer to ${c.bank.name}, account ${c.bank.accountNo}, account name ${c.bank.accountName}.` }
            : { vi: "Trả bằng đồng Việt Nam, tiền mặt hoặc chuyển khoản theo thông tin trên phiếu báo tiền.", en: "Payment is in Vietnamese dong, in cash or by transfer using the details on the bill." },
        ],
      },
      {
        title: { vi: "Tiền cọc", en: "Deposit" },
        items:
          c.deposit === 0
            ? [{ vi: "Bên A không thu tiền cọc.", en: "Party A does not take a deposit." }]
            : [
                { vi: `Bên B đặt cọc ${formatVnd(c.deposit)} (${vndInWords(c.deposit)}). Tiền cọc không phải tiền thuê trả trước.`, en: `Party B pays a deposit of ${formatVndEn(c.deposit)}. The deposit is not prepaid rent.` },
                { vi: `Bên A trả lại tiền cọc trong ${c.refundDays} ngày sau khi Bên B trả phòng, sau khi trừ các khoản còn nợ và chi phí sửa hư hỏng do Bên B gây ra, có liệt kê từng khoản. Hao mòn thông thường không bị trừ.`, en: `Party A returns the deposit within ${c.refundDays} days after check-out, less unpaid amounts and the cost of repairing damage caused by Party B, with each item listed. Normal wear and tear is not deducted.` },
              ],
      },
      {
        title: { vi: "Điện, nước và dịch vụ", en: "Electricity, water and services" },
        items: [
          { vi: `Tính theo đồng hồ riêng của phòng, ghi chỉ số khi nhận phòng, hằng tháng và khi trả phòng. Điện ${electric.vi}, nước ${water.vi}.`, en: `Charged by the room's own meters, read at check-in, every month and at check-out. Electricity ${electric.en}, water ${water.en}.` },
          { vi: "Đơn giá chỉ thay đổi khi nhà cung cấp đổi giá, và Bên A báo trước cho Bên B. Bên A không thu tiền điện cao hơn giá trên hóa đơn điện.", en: "Unit prices change only when the supplier changes its price, and Party A tells Party B beforehand. Party A does not charge more for electricity than the price on the electricity bill." },
          c.fees.length
            ? { vi: `Phí hằng tháng: ${c.fees.map((f) => `${f.name} ${formatVnd(f.amount)}`).join(", ")}.`, en: `Monthly fees: ${c.fees.map((f) => `${f.name} ${formatVndEn(f.amount)}`).join(", ")}.` }
            : { vi: "Không có phí hằng tháng nào khác.", en: "There are no other monthly fees." },
        ],
      },
      {
        title: { vi: "Quyền và nghĩa vụ của Bên A", en: "Rights and duties of Party A" },
        items: [
          { vi: "Giao phòng đúng ngày, trong tình trạng sử dụng tốt và an toàn.", en: "Hand over the room on time, in good and safe condition." },
          { vi: "Sửa chữa hư hỏng không do Bên B gây ra trong thời gian hợp lý sau khi được báo.", en: "Repair damage not caused by Party B within a reasonable time after being told." },
          { vi: "Báo trước khi cần vào phòng, trừ trường hợp khẩn cấp như cháy, rò điện, rò nước.", en: "Give notice before entering the room, except in an emergency such as fire, an electrical fault or a water leak." },
          { vi: "Khai báo tạm trú, lưu trú cho Bên B theo quy định và giữ kín giấy tờ, thông tin cá nhân của Bên B.", en: "Register Party B's stay with the authorities as required and keep Party B's documents and personal information private." },
          { vi: "Được nhận tiền thuê đúng hạn và nhận lại phòng khi hết hạn thuê.", en: "Receive the rent on time and take back the room when the lease ends." },
        ],
      },
      {
        title: { vi: "Quyền và nghĩa vụ của Bên B", en: "Rights and duties of Party B" },
        items: [
          { vi: "Được sử dụng phòng ổn định trong thời hạn thuê và yêu cầu Bên A sửa chữa hư hỏng.", en: "Have undisturbed use of the room during the lease term and ask Party A to repair damage." },
          { vi: "Trả đủ và đúng hạn tiền thuê, điện, nước và các phí đã thỏa thuận.", en: "Pay the rent, electricity, water and agreed fees in full and on time." },
          { vi: "Giữ gìn phòng và đồ đạc, bồi thường hư hỏng do mình gây ra. Không đục phá, sửa chữa, cho thuê lại hoặc cho người khác ở khi chưa được Bên A đồng ý.", en: "Take care of the room and furniture and pay for damage caused by Party B. Do not alter the room, sublet it or let others live in it without Party A's consent." },
          { vi: "Cung cấp giấy tờ để khai báo tạm trú và báo cho Bên A khi có người đến thăm. Người nước ngoài phải giữ thị thực, hạn tạm trú còn hiệu lực và gửi bản mới cho Bên A.", en: "Provide documents for residence registration and tell Party A about visitors. Foreign nationals must keep their visa or permitted stay valid and send Party A any new document." },
          { vi: "Tuân thủ quy định về phòng cháy chữa cháy, an ninh trật tự và giữ yên tĩnh cho người xung quanh.", en: "Follow fire safety and public order rules and respect the quiet of other residents." },
        ],
      },
      {
        title: { vi: "Chấm dứt trước hạn", en: "Early termination" },
        items: [
          { vi: "Hai bên có thể thỏa thuận chấm dứt hợp đồng bất cứ lúc nào.", en: "The parties may agree to end this contract at any time." },
          { vi: "Bên A được chấm dứt trước hạn khi Bên B: không trả đủ tiền thuê từ 3 tháng trở lên; dùng phòng sai mục đích; tự ý đục phá, cải tạo; tự ý cho thuê lại hoặc cho mượn phòng; gây mất trật tự, vệ sinh nghiêm trọng, đã bị lập biên bản đến lần thứ ba mà không khắc phục.", en: "Party A may end the contract early if Party B: has not fully paid rent for 3 months or more; uses the room for another purpose; alters the room without consent; sublets or lends the room without consent; or seriously disturbs order or hygiene and does not correct it after a third written record." },
          { vi: "Bên B được chấm dứt trước hạn khi Bên A: không sửa hư hỏng nặng; tăng giá thuê trái thỏa thuận; hoặc khi quyền sử dụng phòng bị hạn chế vì lợi ích của người thứ ba.", en: "Party B may end the contract early if Party A: does not repair serious damage; raises the rent against this contract; or if use of the room is limited by the interests of a third party." },
          { vi: `Bên chấm dứt trước hạn phải báo cho bên kia bằng văn bản hoặc tin nhắn trước ít nhất ${c.noticeDays} ngày.`, en: `The party ending the contract early must tell the other in writing or by message at least ${c.noticeDays} days before.` },
          ...(c.deposit === 0
            ? []
            : [
                { vi: "Bên B trả phòng trước hạn ngoài các trường hợp trên thì Bên A được giữ tiền cọc. Bên A lấy lại phòng trước hạn ngoài các trường hợp trên thì phải trả lại tiền cọc và trả thêm một khoản bằng tiền cọc.", en: "If Party B leaves early outside the cases above, Party A may keep the deposit. If Party A takes back the room early outside the cases above, Party A returns the deposit and pays an equal amount in addition." },
              ]),
        ],
      },
      ...(own.length ? [{ title: { vi: "Thỏa thuận riêng", en: "Additional terms" }, items: own }] : []),
      {
        title: { vi: "Cam kết chung", en: "General terms" },
        items: [
          { vi: "Hai bên cam kết thông tin đã khai là đúng, tự nguyện ký và làm đúng hợp đồng. Bên A cam kết có quyền cho thuê phòng này.", en: "Both parties confirm that the information given is true, that they sign freely and will follow this contract. Party A confirms it has the right to lease this room." },
          { vi: "Hợp đồng theo pháp luật Việt Nam đang có hiệu lực. Tranh chấp được thương lượng trước, không được thì đưa ra tòa án có thẩm quyền tại Việt Nam.", en: "This contract follows the laws of Vietnam in force. Disputes are first negotiated, then brought to the competent court in Vietnam." },
          { vi: "Hợp đồng có hiệu lực từ ngày ký, lập bằng tiếng Việt và tiếng Anh thành 2 bản như nhau, mỗi bên giữ 1 bản. Khi hai bản ngôn ngữ khác nhau thì áp dụng bản tiếng Việt.", en: "This contract takes effect on the signing date. It is made in Vietnamese and English in 2 identical copies, one for each party. If the two languages differ, the Vietnamese text applies." },
        ],
      },
    ],
  };
}

export const NATION: Bi[] = [
  { vi: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", en: "SOCIALIST REPUBLIC OF VIETNAM" },
  { vi: "Độc lập - Tự do - Hạnh phúc", en: "Independence - Freedom - Happiness" },
];
export const SIGN_NOTE: Bi = { vi: "Ký, ghi rõ họ tên", en: "Signature and full name" };

/** Hỏi khách có ở tiếp không trước hạn báo trước 30 ngày trong hợp đồng. */
export const RENEW_ASK_DAYS = 45;
