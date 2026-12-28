import { useQueryClient } from "@tanstack/react-query";
import { IconAlertTriangle, IconArrowLeft, IconDeviceDesktop, IconDeviceMobile, IconExternalLink, IconEye, IconEyeOff, IconPhoto, IconPhotoPlus, IconSend, IconStar, IconStarFilled, IconTrash } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { PostView } from "@/components/article";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Loaded, Page, Panel, Tag } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { POST_MIN, Uploader } from "@/components/upload";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { inLang, langName, languages, type Lang } from "@/features/seo";
import PostEditor, { type PostEditorHandle } from "@/features/post-editor";
import { useApi } from "@/features/useApi";
import { dateOf } from "@/lib/format";
import { photoName } from "@/lib/paste";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";
import type { PostDetail } from "@/types";

/** Phần viết chưa lưu, giữ trong trình duyệt để lỡ đóng trang hay mất mạng thì mở lại vẫn còn. */
const draftKey = (id: number) => `stayflow-post-${id}`;
function readDraft(p: PostDetail): Values | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(p.id)) ?? "null") as Values | null;
    return d && d.version === p.version ? { ...pick(p), ...d, is_published: p.is_published } : null;
  } catch { return null; }
}
const cover = (v: Values, photos: PostDetail["photos"]) => photos.find((x) => x.id === v.cover_photo_id);
const photoUrl = (id: string) => `/api/v1/post-photos/${id}`;
const kept = ["slug", "title_vi", "title_en", "excerpt_vi", "excerpt_en", "body_vi", "body_en", "cover_photo_id", "is_published", "version"] as const;
const pick = (p: PostDetail): Values => Object.fromEntries(kept.map((k) => [k, p[k]]));

export default function PostEditPage() {
  const { id } = useParams();
  const query = useApi<PostDetail>(`/posts/${id}`);
  const data = query.data && String(query.data.id) === id ? query.data : undefined;
  if (!data) return <Page form title="Bài viết" guide="blog"><Loaded query={query}>{() => null}</Loaded></Page>;
  return <Editor key={data.id} p={data} />;
}

function Editor({ p }: { p: PostDetail }) {
  const [saved, setSaved] = useState<Values>(() => pick(p));
  const [draft] = useState(() => readDraft(p));
  const [v, setV] = useState<Values>(draft ?? saved);
  const [lang, setLang] = useState<Lang>("vi");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const open = useForm();
  const navigate = useNavigate();
  const set = (x: Values) => setV((o) => ({ ...o, ...x }));
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const body = `body_${lang}`, text: string = v[body];
  const [phone, setPhone] = useState(false);
  const editor = useRef<PostEditorHandle>(null);
  const sending = `${v.body_vi}${v.body_en}`.includes("](dang-tai:");
  const gaps = text.split("\n").filter((l) => /^!\[[^\]]*\]\(thieu-anh\)$/.test(l.trim()) || photoName.test(l.trim())).length;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => { if (draft) toast.message("Đã mở lại phần viết chưa lưu.", { id: "draft", description: "Bấm Lưu bài để giữ, hoặc Bỏ thay đổi để quay về bản đã lưu." }); }, [draft]);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (dirty) localStorage.setItem(draftKey(p.id), JSON.stringify(v, (_, x: unknown) => (typeof x === "string" ? x.replace(/!\[[^\]]*\]\(dang-tai:[^)]*\)/g, "") : x))); else localStorage.removeItem(draftKey(p.id));
      } catch { /* bộ nhớ trình duyệt đầy hoặc bị chặn: vẫn viết và lưu bài bình thường */ }
    }, 600);
    return () => clearTimeout(t);
  }, [v, dirty, p.id]);

  async function save(extra: Values, done: string) {
    setBusy(true);
    setErrors({});
    try {
      await api.put(`/posts/${p.id}`, { ...v, ...extra });
      const next = pick(await api.get<PostDetail>(`/posts/${p.id}`));
      setSaved(next);
      setV(next);
      toast.success(done);
      await client.invalidateQueries();
    } catch (err) { const x = err as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }

  const field = (f: Field) => <FieldInput key={f.name} field={f} values={v} set={set} error={errors[f.name]} />;
  const used = (id: string) => v.cover_photo_id === id || String(v.body_vi).includes(id) || String(v.body_en).includes(id);

  return (
    <Page form title={saved.title_vi} guide="blog" actions={<>
      {saved.is_published && <Button variant="outline" asChild><a href={`/blog/${saved.slug}`} target="_blank" rel="noreferrer">Xem bài<IconExternalLink /></a></Button>}
      {v.is_published ? <Button variant="outline" disabled={busy} onClick={() => save({ is_published: false }, "Đã gỡ bài. Khách không còn thấy bài này.")}><IconEyeOff />Gỡ bài</Button> : <Button disabled={busy || sending} onClick={() => save({ is_published: true }, "Đã đăng bài.")}><IconSend />Đăng bài</Button>}
    </>}>
      <div className="-mt-2 flex flex-wrap items-center gap-3 text-sm"><Link to="/manage/blog" className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline"><IconArrowLeft className="size-4" />Tất cả bài viết</Link><Tag label={saved.is_published ? "Đã đăng" : "Bản nháp, khách chưa thấy"} tone={saved.is_published ? "ready" : "dirty"} /></div>
      <div role="group" aria-label="Thứ tiếng đang viết" className="flex w-fit gap-1 rounded-lg bg-muted p-1">{languages.map((l) => <button key={l} type="button" aria-pressed={lang === l} disabled={sending} onClick={() => setLang(l)} className={cn("rounded-md px-4 py-1.5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", lang === l ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>{langName[l]}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); void save({}, "Đã lưu bài."); }} className="space-y-5">
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <Panel title="Nội dung"><div className="space-y-4">
            {field({ name: `title_${lang}`, label: `Tên bài, ${inLang[lang]}`, required: lang === "vi" })}
            {field({ name: `excerpt_${lang}`, label: `Tóm tắt, ${inLang[lang]}`, type: "textarea", hint: "Một, hai câu. Hiện ở danh sách bài và trên Google." })}
            <div>
              <p className="mb-1.5 text-sm font-medium">Bài viết, {inLang[lang]}</p>
              <PostEditor key={lang} ref={editor} postId={p.id} value={text} onChange={(x) => set({ [body]: x })} invalid={Boolean(errors[body])} label={`Bài viết, ${inLang[lang]}`} />
              <p className="mt-1.5 text-sm text-muted-foreground">Dán bài từ nơi khác thì giữ tiêu đề, chữ đậm, danh sách và link. Ảnh thì chọn lại ảnh của bạn.</p>
              {errors[body] && <p role="alert" className="mt-1 text-sm text-destructive">{errors[body]}</p>}
            </div>
            {field({ name: "slug", label: "Địa chỉ bài", hint: `Trang sẽ ở /blog/${v.slug || "…"}. Bài đã đăng thì đừng đổi: link cũ sẽ hỏng.` })}
          </div></Panel>
          <div className="space-y-5 xl:sticky xl:top-5">
            <Panel title="Khách sẽ thấy" icon={IconEye} tone="occupied" flush action={<div role="group" aria-label="Xem trên" className="flex gap-1">{([[false, "Máy tính", IconDeviceDesktop], [true, "Điện thoại", IconDeviceMobile]] as const).map(([x, label, Shape]) => <Button key={label} type="button" size="sm" variant={phone === x ? "secondary" : "ghost"} aria-pressed={phone === x} onClick={() => setPhone(x)}><Shape />{label}</Button>)}</div>}>
              <div className="overflow-hidden rounded-b-xl border-t bg-muted/60 p-3 md:p-5">
                <div className={cn("mx-auto overflow-hidden rounded-xl border bg-background shadow-sm transition-[max-width] duration-300", phone ? "max-w-[24rem]" : "max-w-full")}>
                  <p className="truncate border-b bg-card px-4 py-2.5 text-xs text-muted-foreground">{location.host}/blog/{v.slug}</p>
                  <div tabIndex={0} role="region" aria-label="Bài viết như khách thấy" className={cn("max-h-[44rem] overflow-y-auto overscroll-contain py-8 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset", phone ? "px-5" : "px-5 md:px-9")}>
                    <PostView title={v[`title_${lang}`] || v.title_vi} excerpt={v[`excerpt_${lang}`] || v.excerpt_vi} date={dateOf(p.published_at ?? new Date().toISOString())} cover={cover(v, p.photos)} body={text || (lang === "vi" ? "" : v.body_vi)} photo={photoUrl} photos={p.photos} missing={(line, label) => <Gap key={line} label={label} busy={line.includes("(dang-tai:")} onPick={lang === "vi" || text ? () => editor.current?.choose(line) : undefined} />} />
                    {!text && <p className="mt-2 text-sm text-muted-foreground">{lang === "vi" ? "Chưa có nội dung. Viết hoặc dán bài vào ô bên cạnh." : "Chưa viết tiếng Anh nên khách nước ngoài thấy bản tiếng Việt."}</p>}
                  </div>
                </div>
                {gaps > 0 && <p className="mt-3 flex items-start gap-2 text-sm"><IconAlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--st-dirty)]" />Còn {gaps} chỗ thiếu ảnh. Đăng bài thì khách không thấy các ô này.</p>}
              </div>
            </Panel>
          </div>
        </div>
        <SaveBar dirty={dirty} busy={busy || sending} error={errors.form} label="Lưu bài" onReset={() => { setV(saved); setErrors({}); }} />
      </form>
      <Panel title="Ảnh trong bài" icon={IconPhoto} tone="violet">
        <Uploader photo min={POST_MIN} done="Đã tải ảnh" send={(file, _kind, progress) => api.upload(`/posts/${p.id}/photos`, file, "", progress)} />
        {p.photos.length > 0 && <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{p.photos.map((x, i) => (
          <li key={x.id}><div className="relative"><img src={photoUrl(x.small_id)} alt={`Ảnh ${i + 1}`} loading="lazy" className="aspect-[3/2] w-full rounded-lg bg-muted object-cover" />{v.cover_photo_id === x.id && <span className="absolute top-2 left-2"><Tag label="Ảnh bìa" tone="ready" /></span>}</div>
            <div className="mt-2 flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={() => { editor.current?.insertPhoto(x.id); toast.success("Đã chèn ảnh vào bài."); }}>Chèn vào bài</Button><Button type="button" size="icon-sm" variant="ghost" title={v.cover_photo_id === x.id ? "Bỏ làm ảnh bìa" : "Đặt làm ảnh bìa"} aria-label={v.cover_photo_id === x.id ? "Bỏ làm ảnh bìa" : "Đặt làm ảnh bìa"} onClick={() => set({ cover_photo_id: v.cover_photo_id === x.id ? null : x.id })}>{v.cover_photo_id === x.id ? <IconStarFilled className="text-[var(--st-dirty)]" /> : <IconStar />}</Button>
              <Button type="button" size="icon-sm" variant="ghost" title={used(x.id) ? "Ảnh đang dùng trong bài. Bỏ khỏi bài rồi lưu trước khi xóa." : "Xóa ảnh"} aria-label="Xóa ảnh" disabled={used(x.id) || dirty} onClick={() => open({ title: "Xóa ảnh này?", action: "Xóa", danger: true, done: "Đã xóa ảnh.", submit: () => api.del(`/post-photos/${x.id}`) })}><IconTrash /></Button></div></li>))}</ul>}
      </Panel>
      <div><Button type="button" variant="ghost" className="text-destructive" onClick={() => open({ title: `Xóa bài “${saved.title_vi}”?`, description: "Bài và toàn bộ ảnh trong bài sẽ mất. Muốn tạm ẩn thì bấm Gỡ bài.", action: "Xóa bài", danger: true, done: "Đã xóa bài.", submit: () => api.del(`/posts/${p.id}`), onDone: () => navigate("/manage/blog", { replace: true }) })}><IconTrash />Xóa bài viết</Button></div>
    </Page>
  );
}

/** Chỗ bài gốc có ảnh. Bấm để chọn ảnh thay vào đúng chỗ đó. */
const Gap = ({ label, busy, onPick }: { label: string; busy: boolean; onPick?: () => void }) => (busy
  ? <div role="status" className="flex aspect-[5/2] animate-pulse items-center justify-center rounded-2xl bg-muted text-sm text-muted-foreground">Đang tải ảnh…</div>
  : <button type="button" onClick={onPick} disabled={!onPick} className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-5 py-8 text-center text-sm leading-snug text-muted-foreground outline-none hover:border-primary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconPhotoPlus className="size-7 text-primary" /><b className="font-semibold text-foreground">Chọn ảnh cho chỗ này</b>{label && <span className="max-w-full break-words">Bài gốc: {label}</span>}</button>);
