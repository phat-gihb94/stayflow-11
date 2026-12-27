import { strToU8, zipSync } from "fflate";

const xml = (s: string) =>
  s
    // Ký tự điều khiển không hợp lệ trong XML sẽ làm Excel báo file hỏng.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function column(i: number) {
  let name = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

export type Cell = string | number;
/** `title`: dòng đầu gộp ngang cả bảng, đẩy tiêu đề cột xuống dòng 2. */
export type Sheet = { name: string; header: string[]; rows: Cell[][]; title?: string };
const NS = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const OFFICE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** Chữ luôn lưu dạng Text nên số 0 ở đầu CCCD/SĐT được giữ nguyên; số tiền lưu dạng số để cộng được trong Excel. */
function sheetXml({ header, rows, title }: Sheet) {
  const top = title === undefined ? 1 : 2;
  const cell = (v: Cell, r: number, c: number) =>
    typeof v === "number"
      ? `<c r="${column(c)}${r + top}" s="2"><v>${v}</v></c>`
      : `<c r="${column(c)}${r + top}" s="${r === 0 ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const widths = header.map((h, c) => Math.min(40, rows.reduce((max, r) => Math.max(max, String(r[c]).length + (typeof r[c] === "number" ? 3 : 0)), h.length) + 3));
  const titleRow = title === undefined ? "" : `<row r="1" ht="42" customHeight="1"><c r="A1" s="3" t="inlineStr"><is><t xml:space="preserve">${xml(title)}</t></is></c></row>`;
  const merge = title === undefined ? "" : `<mergeCells count="1"><mergeCell ref="A1:${column(header.length - 1)}1"/></mergeCells>`;
  return `<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${titleRow}${[header, ...rows].map((row, r) => `<row r="${r + top}">${row.map((v, c) => cell(v, r, c)).join("")}</row>`).join("")}</sheetData>${merge}</worksheet>`;
}

export function toWorkbook(sheets: Sheet[]) {
  const each = (f: (s: Sheet, n: number) => string) => sheets.map((s, i) => f(s, i + 1)).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${OFFICE}.sheet.main+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${OFFICE}.worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="${OFFICE}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook ${NS} xmlns:r="${REL}"><sheets>${each((s, n) => `<sheet name="${xml(s.name.slice(0, 31))}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    // Kiểu 0: chữ, định dạng "@" (Text). Kiểu 1: tiêu đề in đậm. Kiểu 2: số có dấu ngăn nghìn. Kiểu 3: dòng tên bảng, in đậm, giữa ô, xuống dòng.
    "xl/styles.xml": `<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s)));
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(head + v)])));
}

export const toXlsx = (name: string, header: string[], rows: string[][]) => toWorkbook([{ name, header, rows }]);

/** CSV có BOM để Excel đọc đúng tiếng Việt; ô bắt đầu bằng ký tự công thức được vô hiệu hóa. */
export function toCsv(header: string[], rows: string[][]) {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}
