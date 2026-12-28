// Bài chép từ Word, Google Docs hay trang web khác: giữ tiêu đề, chữ đậm, danh sách, link và chỗ có ảnh, bỏ màu, phông chữ và mã lạ.
// DOMParser không chạy script và không tải ảnh, nên đọc nội dung lạ ở đây là an toàn.

/** Chỗ bài gốc có ảnh mà chưa có ảnh trong app. Khách không thấy, người viết thấy ô để chọn ảnh thay. */
export const missingPhoto = (name = "") => `![${name.replace(/[[\]\n]/g, " ").trim()}](thieu-anh)`;
/** Dòng chỉ có tên file ảnh: dấu vết ảnh bị rớt khi chép dạng chữ thường. */
export const photoName = /^[^\s/\\]+\.(jpe?g|png|webp|gif)$/i;

const SKIP = new Set(["SCRIPT", "STYLE", "HEAD", "META", "LINK", "TITLE", "NOSCRIPT", "TEMPLATE", "IFRAME", "SVG", "BUTTON", "INPUT", "FORM", "NAV"]);
const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "FIGURE", "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE", "PRE", "HR", "IMG", "PICTURE", "BODY"]);
const tagOf = (n: Node) => n.nodeName.toUpperCase();
/** Trang nguồn giấu đi thì người chép không thấy, nên cũng không đưa vào bài. */
const hidden = (el: Element) => el.hasAttribute("hidden") || /display:\s*none|visibility:\s*hidden/i.test(el.getAttribute("style") ?? "");
const hasBlock = (el: Element) => [...el.querySelectorAll("*")].some((x) => BLOCK.has(tagOf(x)));

/** Trả về bài theo cách viết của app, và số chỗ thiếu ảnh. */
export function fromHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  let missing = 0;
  const push = (x: string) => { const text = x.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n"); if (text) out.push(text); };

  function inline(n: Node): string {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/[\s\u00a0]+/g, " ");
    if (!(n instanceof Element) || SKIP.has(tagOf(n)) || hidden(n)) return "";
    const style = n.getAttribute("style") ?? "", tag = tagOf(n);
    if (/mso-list:\s*Ignore/i.test(style)) return ""; // dấu đầu dòng của Word, tự thêm lại sau
    if (tag === "BR") return "\n";
    const inner = [...n.childNodes].map(inline).join("");
    if (!inner.trim()) return inner && " ";
    const wrap = (a: string, b: string) => inner.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, l: string, x: string, r: string) => l + a + x + b + r);
    if (tag === "A") { const url = n.getAttribute("href") ?? ""; return /^(https?:\/\/|mailto:|tel:)/i.test(url) && !/[\s)]/.test(url) ? wrap("[", `](${url})`).replace(/\*\*/g, "") : inner; }
    const weight = /font-weight:\s*(\w+)/i.exec(style)?.[1];
    const bold = weight ? weight === "bold" || Number(weight) >= 600 : tag === "B" || tag === "STRONG";
    return bold && !/\*\*|\n/.test(inner) ? wrap("**", "**") : inner;
  }
  const flat = (x: string) => x.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

  function list(el: Element, ordered: boolean) {
    const lines: string[] = [], later: Element[] = [];
    let n = Number(el.getAttribute("start")) || 1;
    for (const li of el.children) {
      if (/^(UL|OL)$/.test(tagOf(li))) { later.push(li); continue; }
      const nested = [...li.children].filter((x) => /^(UL|OL)$/.test(tagOf(x)));
      later.push(...nested);
      const text = [...li.childNodes].filter((x) => !nested.includes(x as Element)).map(inline).join(" ").replace(/\s+/g, " ").trim();
      if (text) lines.push(`${ordered ? `${n++}.` : "-"} ${text}`);
      later.push(...li.querySelectorAll(":scope > img, :scope > p > img, :scope > figure"));
    }
    push(lines.join("\n"));
    later.forEach(block);
  }

  function block(el: Element) {
    if (hidden(el)) return;
    const tag = tagOf(el);
    if (SKIP.has(tag) || tag === "HR") return;
    if (tag === "IMG") {
      const width = Number(el.getAttribute("width"));
      if (width && width < 80) return; // biểu tượng, ảnh đo lượt xem
      missing++;
      out.push(missingPhoto(el.getAttribute("alt") ?? ""));
      return;
    }
    const level = /^H([1-6])$/.exec(tag)?.[1];
    if (level) { const text = flat(inline(el)); if (text) push(`${Number(level) <= 2 ? "##" : "###"} ${text}`); el.querySelectorAll("img").forEach(block); return; }
    if (tag === "UL" || tag === "OL") return list(el, tag === "OL");
    if (tag === "BLOCKQUOTE") return push(inline(el).split("\n").map((l) => l.trim()).filter(Boolean).map((l) => `> ${l}`).join("\n"));
    if (tag === "TABLE") return push([...el.querySelectorAll("tr")].map((r) => [...r.children].map((c) => inline(c).replace(/\s+/g, " ").trim()).filter(Boolean).join(" – ")).filter(Boolean).map((x) => `- ${x}`).join("\n"));
    if (tag === "PRE") return push(el.textContent ?? "");
    const word = /mso-list:\s*(?!none)/i.test(el.getAttribute("style") ?? "");
    let run = "";
    const flush = () => {
      const text = run.trim();
      run = "";
      if (!text) return;
      const mark = word ? /mso-list:\s*Ignore[^>]*>([\s\S]*?)<\/span>/i.exec(el.innerHTML)?.[1].replace(/<[^>]+>|&nbsp;/g, "").trim() : undefined;
      if (word) return push(`${/^\d+/.test(mark ?? "") ? `${parseInt(mark!, 10)}.` : "-"} ${text.replace(/\s+/g, " ")}`);
      // Cả dòng in đậm, ngắn, đánh số hoặc không có dấu câu ở cuối: người viết dùng chữ đậm thay cho tiêu đề.
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      const title = (l: string) => /^\*\*(\d+[.)] [^*]{3,140}|[^*]{2,110}[^.,;:!*])\*\*$/.test(l);
      let rest: string[] = [];
      for (const l of lines) { if (!title(l)) { rest.push(l); continue; } push(rest.join("\n")); rest = []; push(`${lines.length === 1 ? "##" : "###"} ${flat(l)}`); }
      push(rest.join("\n"));
    };
    for (const c of el.childNodes) {
      if (c instanceof Element && (BLOCK.has(tagOf(c)) || hasBlock(c))) { flush(); block(c); } else run += inline(c);
    }
    flush();
  }
  block(doc.body);
  // Các mục danh sách của Word là từng đoạn riêng: gộp lại thành một danh sách.
  const joined: string[] = [];
  for (const x of out) {
    const last = joined[joined.length - 1], kind = /^(- |\d+\. )/.exec(x)?.[1], before = last && /^(- |\d+\. )/.exec(last)?.[1];
    if (kind && before && !x.includes("\n") && (kind === "- ") === (before === "- ") && (kind === "- " || parseInt(kind, 10) > 1)) joined[joined.length - 1] = `${last}\n${x}`; else joined.push(x);
  }
  return { text: joined.join("\n\n"), missing };
}
