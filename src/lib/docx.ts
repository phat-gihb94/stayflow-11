import { strToU8, zipSync } from "fflate";
import { CONTRACT_TITLE, NATION, SIGN_NOTE, type Contract } from "./contract";

const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

type Style = { bold?: boolean; italic?: boolean; size?: number };
const run = (text: string, { bold, italic, size }: Style = {}) =>
  `<w:r><w:rPr>${bold ? "<w:b/>" : ""}${italic ? "<w:i/>" : ""}${size ? `<w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>` : ""}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
type Para = { center?: boolean; after?: number; before?: number; indent?: number; keep?: boolean };
/** `after`, `before`, `indent` tính bằng 1/20 điểm. */
const para = (runs: string, { center, after = 80, before = 0, indent = 0, keep }: Para = {}) =>
  `<w:p><w:pPr>${keep ? "<w:keepNext/>" : ""}<w:spacing w:before="${before}" w:after="${after}"/>${indent ? `<w:ind w:left="${indent}"/>` : ""}${center ? '<w:jc w:val="center"/>' : ""}</w:pPr>${runs}</w:p>`;

/** Hợp đồng thành file Word để quản lý sửa thêm trước khi in ký. */
export function contractDocx(c: Contract) {
  const cell = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="4819" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const body = [
    ...NATION.map((n, i) => para(run(n.vi, { bold: true }), { center: true, after: i ? 0 : 20 })),
    para(run(NATION.map((n) => n.en).join(". "), { italic: true, size: 10 }), { center: true, after: 240 }),
    para(run(CONTRACT_TITLE.vi, { bold: true, size: 16 }), { center: true, after: 0 }),
    para(run(CONTRACT_TITLE.en, { italic: true, size: 12 }), { center: true, after: 60 }),
    para(run(`Số / No.: ${c.number}`), { center: true, after: 200 }),
    para(run(c.place.vi), { after: 0 }),
    para(run(c.place.en, { italic: true, size: 11 }), { after: 120 }),
    ...c.parties.flatMap((p) => [
      para(run(p.title.vi, { bold: true }) + run(` / ${p.title.en}`, { italic: true }), { before: 120, keep: true }),
      ...p.rows.map((r) => para(run(`${r.label.vi} / `) + run(r.label.en, { italic: true }) + run(": ") + run(r.value, { bold: true }), { after: 40 })),
    ]),
    ...c.clauses.flatMap((k, i) => [
      para(run(`Điều ${i + 1}. ${k.title.vi}`, { bold: true }) + run(` / Article ${i + 1}. ${k.title.en}`, { italic: true }), { before: 160, keep: true }),
      ...k.items.flatMap((t, j) => [
        ...(t.vi ? [para(run(`${i + 1}.${j + 1}. ${t.vi}`), { after: t.en ? 0 : 80, indent: 200 })] : []),
        ...(t.en ? [para(run(t.vi ? t.en : `${i + 1}.${j + 1}. ${t.en}`, { italic: true, size: 11 }), { indent: 200 })] : []),
      ]),
    ]),
    `<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4819"/><w:gridCol w:w="4819"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${c.signatures
      .map((s) =>
        cell(
          para(run(s.title.vi, { bold: true }), { center: true, before: 360, after: 0 }) +
            para(run(s.title.en, { italic: true, size: 11 }), { center: true, after: 0 }) +
            para(run(`(${SIGN_NOTE.vi} / ${SIGN_NOTE.en})`, { italic: true, size: 10 }), { center: true, after: 1500 }) +
            para(run(s.name, { bold: true }), { center: true }),
        ),
      )
      .join("")}</w:tr></w:tbl>`,
    // Word đòi một đoạn văn sau bảng cuối cùng.
    para("", { after: 0 }),
  ].join("");
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const CT = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    // Khổ A4, lề 2 cm.
    "word/document.xml": `<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(head + v)])));
}
