import type { JSONContent } from "@tiptap/react";
import { blocks, BULLET, NUMBER, PHOTO, safe, token } from "@/components/article";
import { photoName } from "@/lib/paste";

// Bài viết lưu dạng chữ có ký hiệu (## tiêu đề, **đậm**, ![](photo:mã)). Ô viết hiện đúng như bài thật, hai hàm này đổi qua lại.

function runs(line: string): JSONContent[] {
  return line.split(token).filter(Boolean).map((x): JSONContent => {
    if (/^\*\*[^*]+\*\*$/.test(x)) return { type: "text", text: x.slice(2, -2), marks: [{ type: "bold" }] };
    const [, label, href] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(x) ?? [];
    return href && safe(href) ? { type: "text", text: label, marks: [{ type: "link", attrs: { href } }] } : { type: "text", text: label ?? x };
  });
}
const para = (lines: string[]): JSONContent => ({ type: "paragraph", content: lines.flatMap((l, i) => [...(i ? [{ type: "hardBreak" }] : []), ...runs(l)]) });
const heading = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: runs(text.replace(/\*\*/g, "")) });

export function toDoc(text: string): JSONContent {
  const content = blocks(text).map((b): JSONContent => {
    const l = b[0], items = (mark: RegExp) => b.map((x) => ({ type: "listItem", content: [para([x.replace(mark, "")])] }));
    const img = PHOTO.exec(l), other = /^!\[([^\]]*)\]\(([^)]*)\)$/.exec(l);
    if (img) return { type: "photo", attrs: { id: img[2], caption: img[1] } };
    if (other || photoName.test(l)) return { type: "photo", attrs: { caption: other?.[1] ?? l, job: /^dang-tai:(.+)/.exec(other?.[2] ?? "")?.[1] ?? "" } };
    if (/^#{2,3} /.test(l)) return heading(l.startsWith("###") ? 3 : 2, l.replace(/^#+ /, ""));
    if (BULLET.test(l)) return { type: "bulletList", content: items(BULLET) };
    if (NUMBER.test(l) && b.length === 1 && l.length < 140) return heading(2, l);
    if (NUMBER.test(l)) return { type: "orderedList", attrs: { start: Number(NUMBER.exec(l)![1]) }, content: items(NUMBER) };
    if (l.startsWith("> ")) return { type: "blockquote", content: b.map((x) => para([x.slice(2)])) };
    return para(b);
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

const markOf = (n: JSONContent, type: string) => n.marks?.find((m) => m.type === type);
function line(nodes: JSONContent[] = [], plain = false): string {
  let out = "";
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.type === "hardBreak") { out += "\n"; continue; }
    const href = markOf(n, "link")?.attrs?.href as string | undefined, bold = Boolean(markOf(n, "bold")) && !href;
    let text = n.text ?? "";
    // Các mẩu liền nhau cùng kiểu chữ là một cụm.
    while (nodes[i + 1]?.type === "text" && (markOf(nodes[i + 1], "link")?.attrs?.href as string | undefined) === href && (href || Boolean(markOf(nodes[i + 1], "bold")) === bold)) text += nodes[++i].text ?? "";
    if (plain || (!href && !bold) || !text.trim()) { out += text; continue; }
    const [, before, inner, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
    out += before + (href ? `[${inner.replace(/[[\]]/g, "")}](${href.replace(/\s/g, "%20").replace(/\)/g, "%29")})` : `**${inner.replace(/\*/g, "")}**`) + after;
  }
  return out.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}
export const photoLine = (a: { id?: string; caption?: string; job?: string }) => `![${(a.caption ?? "").replace(/[[\]\n]/g, " ").trim()}](${a.id ? `photo:${a.id}` : a.job ? `dang-tai:${a.job}` : "thieu-anh"})`;

export function fromDoc(doc: JSONContent): string {
  const item = (x: JSONContent) => (x.content ?? []).map((p) => line(p.content)).join(" ").replace(/\n/g, " ").trim();
  return (doc.content ?? []).map((b) => {
    if (b.type === "photo") return photoLine(b.attrs ?? {});
    if (b.type === "heading") { const t = line(b.content, true).replace(/\n/g, " "); return t && `${b.attrs?.level === 3 ? "###" : "##"} ${t}`; }
    if (b.type === "bulletList") return (b.content ?? []).map(item).filter(Boolean).map((t) => `- ${t}`).join("\n");
    if (b.type === "orderedList") return (b.content ?? []).map(item).filter(Boolean).map((t, i) => `${Number(b.attrs?.start ?? 1) + i}. ${t}`).join("\n");
    if (b.type === "blockquote") return (b.content ?? []).flatMap((p) => line(p.content).split("\n")).filter(Boolean).map((t) => `> ${t}`).join("\n");
    return line(b.content);
  }).filter(Boolean).join("\n\n");
}
