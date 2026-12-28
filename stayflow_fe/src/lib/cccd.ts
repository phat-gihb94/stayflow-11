import { cccdIssuer } from "@/lib/issue-places";

/** Mã QR trên căn cước: số|số cũ|họ tên|ngày sinh ddmmyyyy|giới tính|địa chỉ|ngày cấp */
export function parseCccd(text: string): Record<string, string> | null {
  const p = text.trim().split("|");
  if (p.length < 5 || !/^\d{12}$/.test(p[0])) return null;
  const day = (s = "") => { const d = /^(\d{2})(\d{2})(\d{4})$/.exec(s); return d ? `${d[3]}-${d[2]}-${d[1]}` : ""; };
  const issued = day(p[6]);
  return { id_number: p[0], full_name: p[2], date_of_birth: day(p[3]), gender: p[4] === "Nam" ? "MALE" : p[4] === "Nữ" ? "FEMALE" : "", nationality: "VN", id_type: "CCCD",
    ...(p[5] && { permanent_address: p[5] }), ...(issued && { id_issued_on: issued, id_issued_by: cccdIssuer(issued) }) };
}
