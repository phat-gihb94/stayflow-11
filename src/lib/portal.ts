/**
 * Mẫu file tải lên của cổng tbltkbtt.bocongan.gov.vn (nút "Danh sách mẫu"), chép tên cột và danh mục từ bản mẫu
 * mà Phòng Quản lý xuất nhập cảnh Công an Lâm Đồng dùng ở huongdankbtt.com, xem ngày 27/12/2026.
 * Giữ nguyên cả dấu cách thừa và lỗi chính tả vì cổng có thể so khớp từng chữ.
 */
import { passportCode } from "./countries";

export const PORTAL_URL = "https://tbltkbtt.bocongan.gov.vn";
const NOTE = "\r\n(*Lưu ý: Người khai báo chịu trách nhiệm trước pháp luật về các nội dung thông tin cung cấp)";

export const PORTAL_NATIONS = [
  "AFG - Afghanistan|ALB - Albania|DZA - Algeria|AND - Andorra|AGO - Angola|ATG - Antigua and Barbuda|ARG - Argentina|ARM - Armenia|AUS - Australia",
  "AUT - Austria|AZE - Azerbaijan|BHS - Bahamas|BHR - Bahrain|BGD - Bangladesh|BRB - Barbados|BLR - Belarus|BEL - Belgium|BLZ - Belize|BEN - Benin",
  "BMU - Bermuda|BTN - Bhutan|BOL - Bolivia|BIH - Bosnia and Herzegovina|BWA - Botswana|BRA - Brazil|IOT - British India Ocean Territory|BRN - Bruney",
  "BGR - Bulgaria|BFA - Burkina Faso|BDI - Burundi|KHM - Cambodia|CMR - Cameroon|CAN - Canada|CPV - Cape Verde|CAF - Central African Republic|TCD - Chad",
  "CHL - Chile|CHN - China|COL - Colombia|COM - Comoros|COG - Congo|CRI - Costa Rica|CIV - Cote d' Ivoire|HRV - Croatia|CUB - Cuba|CYP - Cyprus",
  "CZE - Czech Republic|COD - Democratic Republic of the Congo|DNK - Denmark|DJI - Djibouti|DMA - Dominica|DOM - Dominican Republic|ECU - Ecuador",
  "EGY - Egypt|SLV - El Salvado|GNQ - Equatorial Guinea|ERI - Eritrea|EST - Estonia|ETH - Ethiopia|FJI - Fiji|FIN - Finland|FRA - France|GAB - Gabon",
  "GMB - Gambia|GEO - Georgia|D - Germany|GHA - Ghana|GIB - Gibraltar|GRC - Greece|GRL - Greenland|GRD - Grenada|GTM - Guatemala|GIN - Guinea",
  "GNB - Guinea-Bissau|GUY - Guyana|HTI - Haiti|VAT - Holy See (Vatican City State )|HND - Honduras|HUN - Hungary|ISL - Iceland|IND - India",
  "IDN - Indonesia|IRN - Iran Ilasmic Republic of|IRQ - Iraq|IRL - Ireland|ISR - Israel|ITA - Italy|JAM - Jamaica|JPN - Japan|JOR - Jordan",
  "KAZ - Kazakhstan|KEN - Kenya|KIR - Kiribati|KOR - Korea (South)|PRK - Korea Democratic Peoples Republic of|RKS - Kosovo|KWT - Kuwait|KGZ - Kyrgyzstan",
  "LAO - Lao Peoples Democratic Republic|LVA - Latvia|LBN - Lebanon|LSO - Lesotho|LBR - Liberia|LBY - Libyan Arab Jamahiriya|LIE - Liechtenstein",
  "LTU - Lithuania|LUX - Luxembourg|MKD - Macedonia|MDG - Madagascar|MWI - Malawi|MYS - Malaysia|MDV - Maldives|MLI - Mali|MLT - Malta",
  "MHL - Marshall Islands|MRT - Mauritania|MUS - Mauritius|MEX - Mexico|FSM - Micronesia|MDA - Moldova|MCO - Monaco|MNG - Mongolia|MNE - Montenegro",
  "MSR - Montserrat|MAR - Morocco|MOZ - Mozambique|MMR - Myanmar|NAM - Namibia|NRU - Nauru|NPL - Nepal|NLD - Netherland|NZL - New Zealand|NIC - Nicaragua",
  "NER - Niger|NGA - Nigeria|NOR - Norway|OMN - Oman|PAK - Pakistan|PLW - Palau|PSE - Palestine|PAN - Panama|PNG - Papua New Guinea|PRY - Paraguay",
  "PER - Peru|PHL - Philippines|POL - Poland|PRT - Portugal|QAT - Qatar|ROU - Romania|RUS - Russia|RWA - Rwanda|KNA - Saint Kitts and Nevis",
  "LCA - Saint Lucia|VCT - Saint Vincent and the Grenadines|SMR - San Marino|STP - Sao Tome and Principe|SAU - Saudi Arabia|SC- - Scotland|SEN - Senegal",
  "SRB - Serbia|SYC - Seychelles|SLE - Sierra Leone|SGP - Singapore|SVK - Slovakia|SVN - Slovenia|SLB - Solomon Islands|SOM - Somalia|ZAF - South Africa",
  "SSD - South Sudan|ESP - Spain|LKA - Sri Lanka|SDN - Sudan|SUR - Suriname|SWZ - Swaziland|SWE - Sweden|CHE - Switzerland|SYR - Syrian Arab Republic",
  "TWN - Taiwan|TJK - Tajikistan|TZA - Tanzania United Republic of|THA - Thailand|TLS - Timor Leste|TGO - Togo|TON - Tonga|TTO - Trinidad and Tobago",
  "TUN - Tunisia|TUR - Turkey|TKM - Turkmenistan|TUV - Tuvalu|UGA - Uganda|UKR - Ukraine|ARE - United Arab Emirates",
  "GBD - United Kingdom British Territories Citizen|GBR - United Kingdom of Great Britain and Northern Ireland|UNO - United Nations Organization",
  "USA - United States of America|URY - Uruguay|UZB - Uzbekistan|VUT - Vanuatu|VEN - Venezuela|VNM - Viet Nam|WSM - Western Samoa|YEM - Yemen|ZMB - Zambia",
  "ZWE - Zimbabwe",
].flatMap((line) => line.split("|"));
/** Mã của cổng khác mã trên hộ chiếu. */
const ODD_CODES: Record<string, string> = { DEU: "D", XKK: "RKS" };

/** "KR" → "KOR - Korea (South)". Nước không có trong danh mục của cổng thì trả về null. */
export function portalNation(nationality: string): string | null {
  const code = passportCode(nationality);
  return (code && PORTAL_NATIONS.find((n) => n.startsWith(`${ODD_CODES[code] ?? code} - `))) || null;
}

export const PORTAL_GENDER: Record<string, string | undefined> = { MALE: "M - Nam", FEMALE: "F - Nữ" };
export const PORTAL_ID_TYPES = ["1 - Thẻ CCCD", "2 - Thẻ CMND", "3 - Giấy phép lái xe", "4 - Hộ chiếu", "5 - Giấy khai sinh", "6 - Thẻ BHYT", "7 - Thông báo số định danh cá nhân", "8 - Thẻ Căn Cước", "9 - Giấy Tờ Khác"];
export const PORTAL_ID_TYPE: Record<string, string | undefined> = { CCCD: PORTAL_ID_TYPES[0], PASSPORT: PORTAL_ID_TYPES[3] };
export const PORTAL_REASONS = ["1 - Du lịch", "2 - Công tác", "3 - Học tập", "4 - Thăm viếng", "5 - Hội nghị", "6 - Thăm thân", "7 - Từ thiện", "8 - Tổ chức quốc tế", "9 - Kết hôn", "10 - Lãnh sự quán", "11 - Viện trợ", "12 - Đại sứ quán", "13 - Định cư", "14 - Tiếp thị", "15 - Báo chí, phóng viên", "16 - Thương mại", "17 - Gia hạn thị thực", "18 - Chữa bệnh", "19 - Lao động", "20 - Mục đích khác"];
/** Mục 20 bắt nhập thêm lý do bằng chữ nên không cho chọn ở app. */
export const REASON_CHOICES = PORTAL_REASONS.slice(0, -1);

/** Khách Việt Nam: sheet đầu tiên, dữ liệu từ dòng 5. Cột có (*) là bắt buộc. */
export const VIETNAMESE = {
  sheet: "DS_KHACH_VIET_NAM_LUU_TRU",
  title: `DANH SÁCH THÔNG BÁO LƯU TRÚ CHO CÔNG DÂN VIỆT NAM${NOTE}`,
  header: ["STT", "HỌ TÊN (*)", "NGÀY SINH (*)", "GIỚI TÍNH (*)", "QUỐC TỊCH (*)", "LOẠI GIẤY TỜ (*)", "TÊN GIẤY TỜ", "SỐ GIẤY TỜ (*)", "SỐ ĐIỆN THOẠI", "NƠI CƯ TRÚ HIỆN NAY", "TỈNH/ THÀNH PHỐ ", "PHƯỜNG/ XÃ/ ĐẶC KHU ", "ĐỊA CHỈ CHI TIẾT", "NGÀY ĐẾN (*)", "NGÀY ĐI DỰ KIẾN (*)", "SỐ PHÒNG/ KHOA (*)", " LÝ DO CƯ TRÚ (*)", "NHẬP LÝ DO", "GHI CHÚ"],
  /** Hai dòng hướng dẫn và ví dụ có sẵn trong mẫu, phải giữ để dữ liệu nằm đúng dòng. */
  sample: [
    ["Mẫu dữ liệu", "<Họ và tên gồm chữ cái và ký tự>", "<Giá trị: dd/mm/yyyy>", "<Giá trị: F - Nữ, M - Nam>", "<Chọn Quốc tịch theo  Sheet [DANH_MUC]>", "<Chọn Loại Giấy Tờ theo  Sheet [DANH_MUC]>", "<Bắt buộc nhập với Giấy tờ khác >", "<Bắt buộc nhập: Số giấy tờ>", "<Không bắt buộc>", "<Chọn Nơi cư trú  Sheet [DANH_MUC]>", "<Chọn Tỉnh/Thành phố  Sheet [TINH_THANH]>", "<Chọn Phường/Xã/Đặc khu  Sheet [PHUONG_XA]>", "<Nhập thông tin địa chỉ chi tiết>", "<dd/MM/yyyy>", "<dd/MM/yyyy>", "< Nhập tên Phòng/Khoa>", "<Chọn Lý do cư trú theo  Sheet [DANH_MUC]>", "<Bắt buộc nhập với Lý do cư\r\ntrú là Mục đích khác >", ""],
    ["[EXAMPLE]", "[TEST] NGUYỄN QUANG MINH", "10/02/1999", "M - Nam", "VNM - Viet Nam", "1 - Thẻ CCCD", "", "034099009984", "03669541874", "1 - Thường trú", "101 - TP. Hà Nội", "101900565 - Xã Gia Lâm", "Ngõ 3/6A", "20/03/2026", "30/04/2026", "205A0", "3 - Học tập", "", ""],
  ],
};

/** Khách nước ngoài: sheet thứ hai, sau "Lookup"; dữ liệu từ dòng 4. */
export const FOREIGN = {
  sheet: "KBTT",
  title: `DANH SÁCH HỒ SƠ KBTT${NOTE}`,
  header: ["STT", "HỌ TÊN ", "NGÀY SINH", "NGÀY SINH ĐÚNG ĐẾN", "GIỚI TÍNH", "MÃ QUỐC TỊCH", "SỐ HỘ CHIẾU", "SỐ PHÒNG", "NGÀY ĐẾN ", "THỜI GIAN DỰ KIẾN TẠM TRÚ TẠI CSLT", "NGÀY TRẢ PHÒNG", "THỜI HẠN ĐƯỢC PHÉP TẠM TRÚ TẠI VIỆT NAM"],
  sample: [["1", "[TEST] SAMPLE", "01/01/1990", "D - Ngày", "F - Nữ", "VNM - Viet Nam", "[TEST] AVAD123", "P134", "20/10/2026", "22/10/2026", "22/10/2026", "30/10/2026"]],
};
