const CODES =
  "AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW".split(" ");
/** Mã 3 chữ trên hộ chiếu, cùng thứ tự với CODES. */
const CODES3 =
  "AND ARE AFG ATG ALB ARM AGO ARG AUT AUS AZE BIH BRB BGD BEL BFA BGR BHR BDI BEN BRN BOL BRA BHS BTN BWA BLR BLZ CAN COD CAF COG CHE CIV CHL CMR CHN COL CRI CUB CPV CYP CZE DEU DJI DNK DMA DOM DZA ECU EST EGY ERI ESP ETH FIN FJI FSM FRA GAB GBR GRD GEO GHA GMB GIN GNQ GRC GTM GNB GUY HKG HND HRV HTI HUN IDN IRL ISR IND IRQ IRN ISL ITA JAM JOR JPN KEN KGZ KHM KIR COM KNA PRK KOR KWT KAZ LAO LBN LCA LIE LKA LBR LSO LTU LUX LVA LBY MAR MCO MDA MNE MDG MHL MKD MLI MMR MNG MAC MRT MLT MUS MDV MWI MEX MYS MOZ NAM NER NGA NIC NLD NOR NPL NRU NZL OMN PAN PER PNG PHL PAK POL PSE PRT PLW PRY QAT ROU SRB RUS RWA SAU SLB SYC SDN SWE SGP SVN SVK SLE SMR SEN SOM SUR SSD STP SLV SYR SWZ TCD TGO THA TJK TLS TKM TUN TON TUR TTO TUV TWN TZA UKR UGA USA URY UZB VAT VCT VEN VNM VUT WSM XKK YEM ZAF ZMB ZWE".split(" ");
/** Mã riêng của hộ chiếu, không theo chuẩn mã nước. */
const PASSPORT_CODES: Record<string, string> = { D: "DE", GBD: "GB", GBN: "GB", GBO: "GB", GBP: "GB", GBS: "GB", RKS: "XK" };
const COMMON = ["VN", "KR", "CN", "JP", "TW", "US", "GB", "AU", "FR", "DE", "RU", "IN", "TH", "SG", "MY"];

const names = new Intl.DisplayNames(["vi"], { type: "region" });
export const countryName = (code: string) => names.of(code) ?? code;
const namesEn = new Intl.DisplayNames(["en"], { type: "region" });
export const countryNameEn = (code: string) => namesEn.of(code) ?? code;
/** "Hàn Quốc" → "Hàn Quốc / South Korea", để in giấy tờ hai thứ tiếng. Không phải tên nước thì giữ nguyên. */
export function bothNames(text: string) {
  const code = CODES.find((c) => countryName(c) === text);
  return code && countryNameEn(code) !== text ? `${text} / ${countryNameEn(code)}` : text;
}
export const isCountry = (code: string) => CODES.includes(code);
/** "KOR" → "KR". Người không quốc tịch và mã lạ thì trả về null. */
export const countryFromPassport = (code: string): string | null => PASSPORT_CODES[code] ?? CODES[CODES3.indexOf(code)] ?? null;

/** "KR" → "KOR". */
export const passportCode = (code: string): string | null => CODES3[CODES.indexOf(code)] ?? null;

/** Nước hay gặp đứng trước, còn lại theo bảng chữ cái tiếng Việt. */
export const COUNTRY_GROUPS = [
  { label: "Thường gặp", codes: COMMON },
  {
    label: "Tất cả",
    codes: CODES.filter((c) => !COMMON.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b), "vi")),
  },
];
