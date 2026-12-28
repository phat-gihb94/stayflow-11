import { useQueryClient } from "@tanstack/react-query";
import { IconArrowBackUp, IconArrowForwardUp, IconBold, IconH2, IconH3, IconLink, IconList, IconListNumbers, IconPhotoPlus, IconQuote, IconTrash, type Icon } from "@tabler/icons-react";
import { Node } from "@tiptap/core";
import { ListItem } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState, type Editor, type NodeViewProps } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { toast } from "sonner";
import { safe } from "@/components/article";
import { shrink } from "@/components/upload";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { fromDoc, photoLine, toDoc } from "@/features/post-doc";
import { fromHtml } from "@/lib/paste";
import { api } from "@/services/api";

const photoUrl = (id: string) => `/api/v1/post-photos/${id}`;

/** Ảnh trong bài: ảnh thật, chỗ đang tải, hoặc chỗ bài gốc có ảnh mà chưa chọn ảnh thay. */
function PhotoView({ node, updateAttributes, deleteNode, selected, extension, getPos }: NodeViewProps) {
  const { id, caption, job } = node.attrs as { id: string; caption: string; job: string };
  const pick = () => (extension.options as { pick: (at: number) => void }).pick(getPos() ?? 0);
  if (job) return <NodeViewWrapper><div role="status" className="my-4 flex aspect-[5/2] animate-pulse items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">Đang tải ảnh…</div></NodeViewWrapper>;
  return (
    <NodeViewWrapper className="my-4" contentEditable={false}>
      {id ? <figure className="relative">
        <img src={photoUrl(id)} alt={caption} data-drag-handle className={`mx-auto max-h-96 max-w-full rounded-xl bg-muted ${selected ? "outline-[3px] outline-ring" : ""}`} />
        <span className="absolute top-2 right-2 flex gap-1"><Button type="button" size="sm" variant="secondary" onClick={pick}>Đổi ảnh</Button><Button type="button" size="icon-sm" variant="secondary" title="Bỏ ảnh khỏi bài" aria-label="Bỏ ảnh khỏi bài" onClick={deleteNode}><IconTrash /></Button></span>
        <input value={caption} onChange={(e) => updateAttributes({ caption: e.target.value })} placeholder="Chú thích ảnh, không bắt buộc" aria-label="Chú thích ảnh" maxLength={200} className="mt-2 w-full rounded-md bg-transparent px-2 py-1 text-center text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted focus-visible:text-foreground" />
      </figure> : <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed p-4 text-sm">
        <IconPhotoPlus className="size-7 shrink-0 text-primary" /><span className="min-w-0 flex-1"><b className="block font-semibold">Chỗ này thiếu ảnh</b>{caption && <span className="break-words text-muted-foreground">Bài gốc: {caption}</span>}</span>
        <Button type="button" size="sm" variant="outline" onClick={pick}>Chọn ảnh</Button><Button type="button" size="icon-sm" variant="ghost" title="Bỏ ô này" aria-label="Bỏ ô ảnh này" onClick={deleteNode}><IconTrash /></Button>
      </div>}
    </NodeViewWrapper>
  );
}

const attr = (name: string) => ({ default: "", parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? "", renderHTML: (a: Record<string, string>) => ({ [`data-${name}`]: a[name] }) });
const Photo = Node.create<{ pick: (at: number) => void }>({
  name: "photo", group: "block", atom: true, draggable: true,
  addOptions: () => ({ pick: () => undefined }),
  addAttributes: () => ({ id: attr("id"), caption: attr("caption"), job: { default: "", rendered: false } }),
  parseHTML: () => [{ tag: "figure[data-post-photo]" }],
  renderHTML: ({ HTMLAttributes }) => ["figure", { ...HTMLAttributes, "data-post-photo": "" }],
  addNodeView: () => ReactNodeViewRenderer(PhotoView, { stopEvent: ({ event }) => event.target instanceof HTMLElement && Boolean(event.target.closest("input, button")) }),
});
// Bài viết chỉ có danh sách một cấp.
const Item = ListItem.extend({ content: "paragraph" });

export interface PostEditorHandle { /** line: dòng thiếu ảnh cần thay; để trống thì chèn ở con trỏ. */ choose: (line?: string) => void; insertPhoto: (id: string) => void }

/** Ô viết bài: thấy tiêu đề, chữ đậm, ảnh thật ngay khi viết. value vẫn là chữ có ký hiệu, xem post-doc.ts. */
export default function PostEditor({ postId, value, onChange, invalid, label, ref }: { postId: number; value: string; onChange: (v: string) => void; invalid?: boolean; label: string; ref?: Ref<PostEditorHandle> }) {
  const client = useQueryClient();
  const open = useForm();
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<number | null>(null);
  const last = useRef(value);
  const live = useRef<Editor | null>(null);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });

  function choose(at: number | null) { target.current = at; picker.current?.click(); }

  async function send(files: File[], at: number | null = null) {
    const ed = live.current, images = files.filter((f) => ["image/jpeg", "image/png", "image/webp"].includes(f.type));
    if (images.length < files.length) toast.error("Chỉ chèn được ảnh JPG, PNG hoặc WebP.");
    if (!ed || !images.length) return;
    const jobs = images.map((file, i) => ({ file, job: `${Date.now()}${i}` }));
    const nodes = jobs.map(({ job }) => ({ type: "photo", attrs: { job } }));
    if (at === null) ed.chain().focus().insertContent(nodes).run();
    else ed.chain().insertContentAt({ from: at, to: at + 1 }, nodes).run();
    let ok = 0;
    for (const { file, job } of jobs) {
      const url = URL.createObjectURL(file);
      let id = "";
      try { id = (await api.upload(`/posts/${postId}/photos`, await shrink(file, url)) as { id: string }).id; ok++; } catch (e) { toast.error((e as Error).message || "Không tải được ảnh. Hãy thử lại."); } finally { URL.revokeObjectURL(url); }
      if (ed.isDestroyed) return;
      ed.commands.command(({ tr, state }) => {
        state.doc.descendants((n, pos) => { if (n.type.name === "photo" && n.attrs.job === job) { if (id) tr.setNodeMarkup(pos, undefined, { ...n.attrs, id, job: "" }); else tr.delete(pos, pos + n.nodeSize); } });
        return true;
      });
    }
    if (ok) await client.invalidateQueries();
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false, italic: false, strike: false, underline: false, horizontalRule: false, listItem: false, link: { openOnClick: false, defaultProtocol: "https", isAllowedUri: (url) => safe(url) } }),
      // eslint-disable-next-line react-hooks/refs -- chỉ chạy khi bấm nút, không chạy lúc vẽ
      Item, Photo.configure({ pick: (at) => choose(at) }), Placeholder.configure({ placeholder: "Viết ở đây, hoặc dán bài từ Word, Google Docs hay trang web." }),
    ],
    content: toDoc(value),
    editorProps: {
      attributes: { id: "post-body", role: "textbox", "aria-multiline": "true", "aria-label": label, class: "post-editor" },
      handlePaste: (_view, e) => {
        const data = e.clipboardData, ed = live.current;
        if (!data || !ed) return false;
        const html = data.getData("text/html"), files = [...data.files];
        if (html.includes("data-pm-slice")) return false; // chép trong chính ô này
        const doc = html ? fromHtml(html) : { text: "", missing: 0 };
        // Bấm Sao chép ảnh trên trang web: có cả file ảnh lẫn thẻ ảnh, chỉ cần file.
        if (files.length && doc.text.split("\n\n").every((x) => !x || x.startsWith("!["))) { void send(files); return true; }
        const text = doc.text || data.getData("text/plain");
        if (!text.trim()) return false;
        const { content = [] } = toDoc(text);
        // Một đoạn ngắn thì chèn vào giữa câu đang viết, không tách dòng.
        ed.chain().focus().insertContent(content.length === 1 && content[0].type === "paragraph" ? content[0].content ?? [] : content).scrollIntoView().run();
        if (doc.missing) toast.message(`Đã dán bài. Còn ${doc.missing} chỗ thiếu ảnh.`, { description: "Bấm Chọn ảnh ở từng ô để thay bằng ảnh của bạn." });
        return true;
      },
      handleDrop: (view, e, _slice, moved) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (moved || !files.length) return false;
        e.preventDefault();
        const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
        if (at) live.current?.commands.setTextSelection(at.pos);
        void send(files);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => { last.current = fromDoc(ed.getJSON()); change.current(last.current); },
  });
  useEffect(() => { live.current = editor; }, [editor]);
  // Nội dung đổi từ bên ngoài (Bỏ thay đổi, vừa lưu xong) thì nạp lại.
  useEffect(() => { if (value !== last.current) { last.current = value; editor.commands.setContent(toDoc(value), { emitUpdate: false }); } }, [value, editor]);

  useImperativeHandle(ref, () => ({
    choose: (line) => {
      let at: number | null = null;
      if (line) editor.state.doc.descendants((n, pos) => { if (at === null && n.type.name === "photo" && photoLine(n.attrs) === line) at = pos; });
      choose(at);
    },
    insertPhoto: (id) => { editor.chain().focus().insertContent({ type: "photo", attrs: { id } }).scrollIntoView().run(); },
  }), [editor]);

  const on = useEditorState({ editor, selector: ({ editor: ed }) => ({ h2: ed.isActive("heading", { level: 2 }), h3: ed.isActive("heading", { level: 3 }), bold: ed.isActive("bold"), ul: ed.isActive("bulletList"), ol: ed.isActive("orderedList"), quote: ed.isActive("blockquote"), link: ed.isActive("link"), undo: ed.can().undo(), redo: ed.can().redo() }) });
  const run = () => editor.chain().focus();
  function link() {
    const { from, to, empty } = editor.state.selection, chosen = editor.state.doc.textBetween(from, to, " ");
    const href = (editor.getAttributes("link").href as string | undefined) ?? "";
    open({
      title: href ? "Sửa link" : "Gắn link", action: "Lưu", initial: { url: href, label: chosen },
      fields: [...(empty && !href ? [{ name: "label", label: "Chữ hiện ra", required: true }] : []), { name: "url", label: "Địa chỉ", required: !href, placeholder: "https://…", hint: href ? "Để trống để bỏ link." : undefined }],
      submit: async (x) => {
        const raw = String(x.url ?? "").trim(), url = !raw || safe(raw) ? raw : `https://${raw}`;
        if (!url) run().extendMarkRange("link").unsetLink().run();
        else if (empty && !href) run().insertContent({ type: "text", text: String(x.label), marks: [{ type: "link", attrs: { href: url } }] }).run();
        else run().extendMarkRange("link").setLink({ href: url }).run();
      },
    });
  }
  const tools: [string, Icon, boolean, () => void][] = [
    ["Tiêu đề lớn", IconH2, on.h2, () => run().toggleHeading({ level: 2 }).run()], ["Tiêu đề nhỏ", IconH3, on.h3, () => run().toggleHeading({ level: 3 }).run()], ["Chữ đậm", IconBold, on.bold, () => run().toggleBold().run()],
    ["Danh sách", IconList, on.ul, () => run().toggleBulletList().run()], ["Danh sách đánh số", IconListNumbers, on.ol, () => run().toggleOrderedList().run()], ["Trích dẫn", IconQuote, on.quote, () => run().toggleBlockquote().run()], ["Gắn link", IconLink, on.link, link],
  ];
  return (
    <div className={`rounded-md border ${invalid ? "border-destructive" : "border-input"} focus-within:border-ring`}>
      <div role="toolbar" aria-label="Định dạng" className="sticky top-0 z-10 flex flex-wrap gap-0.5 rounded-t-md border-b bg-card p-1">
        {tools.map(([name, Shape, active, act]) => <Button key={name} type="button" size="icon-sm" variant={active ? "secondary" : "ghost"} title={name} aria-label={name} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={act}><Shape /></Button>)}
        <Button type="button" size="sm" variant="ghost" onClick={() => choose(null)}><IconPhotoPlus />Chèn ảnh</Button>
        <span className="ml-auto flex gap-0.5"><Button type="button" size="icon-sm" variant="ghost" title="Lùi lại" aria-label="Lùi lại" disabled={!on.undo} onClick={() => run().undo().run()}><IconArrowBackUp /></Button><Button type="button" size="icon-sm" variant="ghost" title="Làm lại" aria-label="Làm lại" disabled={!on.redo} onClick={() => run().redo().run()}><IconArrowForwardUp /></Button></span>
      </div>
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Chọn ảnh chèn vào bài" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void send(target.current === null ? files : files.slice(0, 1), target.current); }} />
      <EditorContent editor={editor} />
    </div>
  );
}
