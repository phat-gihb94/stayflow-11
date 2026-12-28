import { IconArrowDown, IconArrowUp, IconExternalLink } from "@tabler/icons-react";
import { Fragment } from "react";
import { Search } from "@/components/filters";
import type { Field, Values } from "@/components/fields";
import { Badge, Empty, Loaded, Page, Panel, Tag } from "@/components/page";
import { Dropdown } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { colorTone } from "@/features/catalog";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { matches } from "@/lib/format";
import { choice, Choices, iconField } from "@/features/icon-field";
import { LookupIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import type { Lookup, LookupKind } from "@/types";

// Mỗi danh sách có những ô riêng; ô không liên quan thì không hiện, giá trị cũ vẫn được gửi lại nguyên vẹn.
type Extra = "en" | "color" | "status" | "icon" | "brand" | "unit" | "url" | "parent" | "public" | "input" | "quantity" | "code";
const kinds: { kind: LookupKind; title: string; hint: string; extra: Extra[] }[] = [
  { kind: "ROOM_STATUS", title: "Tình trạng phòng", hint: "Tình trạng có nhãn App cần do app tự đặt theo đặt phòng và dọn phòng. Còn lại do nhân viên chọn ở từng phòng.", extra: ["color", "status"] },
  { kind: "ROOM_TYPE", title: "Loại phòng", hint: "Đổi tên ở đây thì các phòng đang dùng loại đó đổi theo.", extra: ["en"] },
  { kind: "SPEC", title: "Thông số phòng", hint: "Các dòng điền cho từng phòng, như loại giường, hướng nhìn.", extra: ["en", "unit", "icon", "public"] },
  { kind: "AMENITY_GROUP", title: "Nhóm tiện ích", hint: "Dùng để gom tiện ích thành từng phần cho dễ đọc.", extra: ["en"] },
  { kind: "AMENITY", title: "Tiện ích", hint: "Danh sách để đánh dấu ở từng phòng.", extra: ["parent", "en", "icon", "public"] },
  { kind: "ASSET", title: "Tài sản gợi ý", hint: "Các món hiện sẵn để chọn khi lập danh sách tài sản của phòng. Sửa ở đây không đổi danh sách đã lập.", extra: ["en", "quantity"] },
  { kind: "PHOTO_TAG", title: "Khu vực trong ảnh", hint: "Nhãn cho ảnh phòng, như chỗ ngủ, phòng tắm.", extra: ["en"] },
  { kind: "SOURCE", title: "Khách đến từ", hint: "Kênh chọn khi tạo đặt phòng, dùng trong báo cáo. Mỗi kênh có ký tự đầu riêng cho mã đặt phòng, nhìn mã là biết khách từ đâu.", extra: ["code"] },
  { kind: "PURPOSE", title: "Lý do lưu trú", hint: "Chọn khi tạo đặt phòng, dùng khi khai báo lưu trú.", extra: ["en"] },
  { kind: "EXPENSE", title: "Loại chi", hint: "Dùng khi ghi chi phí và trong báo cáo.", extra: [] },
  { kind: "CONTACT", title: "Kênh liên lạc", hint: "Các lựa chọn khi khách gửi yêu cầu đặt phòng. Mục đứng đầu được chọn sẵn.", extra: ["en", "input", "brand"] },
  { kind: "CHANNEL", title: "Link kênh đặt phòng", hint: "Hiện trên trang giới thiệu. Chưa có link thì chỉ hiện logo.", extra: ["url", "brand"] },
  { kind: "LANGUAGE", title: "Ngôn ngữ trang giới thiệu", hint: "Tắt thứ tiếng chưa dùng: nút chọn và địa chỉ riêng của nó sẽ mất. Sửa câu chữ ở màn hình Bản dịch.", extra: [] },
  { kind: "SOCIAL", title: "Link mạng xã hội", hint: "Hiện trên trang giới thiệu. Chưa có link thì chỉ hiện logo.", extra: ["url", "brand"] },
];
const colors: { value: Lookup["color"]; label: string }[] = [{ value: "green", label: "Xanh lá" }, { value: "blue", label: "Xanh dương" }, { value: "teal", label: "Xanh ngọc" }, { value: "amber", label: "Vàng" }, { value: "red", label: "Đỏ" }, { value: "violet", label: "Tím" }, { value: "gray", label: "Xám" }];

const body = ({ kind, parent_id, name_vi, name_en, url, unit, icon, color, position, is_active, is_public, warn_check_in, clear_on_clean, input, quantity, code_prefix, asks_code }: Lookup) => ({ kind, parent_id, name_vi, name_en, url, unit, icon, color, position, is_active, is_public, warn_check_in, clear_on_clean, input, quantity, code_prefix, asks_code });
const inputs = [{ value: "PHONE", label: "Số điện thoại" }, { value: "EMAIL", label: "Địa chỉ email" }, { value: "ACCOUNT", label: "ID hoặc tên tài khoản" }];

const colorField: Field = { name: "color", label: "Màu", type: "custom", render: (v, set) => <Choices legend="Màu">{colors.map((c) => <label key={c.value} className={cn(choice, "min-h-9 px-3")}><input type="radio" name="color" className="sr-only" checked={v.color === c.value} onChange={() => set({ color: c.value })} /><span className="size-3 rounded-full" style={{ background: `var(--st-${colorTone[c.value]})` }} />{c.label}</label>)}</Choices> };

export default function CatalogPage() {
  const query = useApi<Lookup[]>("/lookups");
  const f = useFilters();
  const q = f.get("search");
  const open = useForm();
  const toggle = useAction("Đã lưu.");
  const sort = useAction();
  const at = kinds.find((k) => k.kind === f.get("kind")) ?? kinds[0];
  const go = (kind: string) => f.set({ kind, search: "" });
  const all = query.data ?? [];
  const groups = all.filter((l) => l.kind === "AMENITY_GROUP");
  const rows = all.filter((l) => l.kind === at.kind);
  const found = q ? rows.filter((l) => matches(q, l.name_vi, l.name_en, l.url)) : rows;

  const edit = (l?: Lookup, parent?: number) => {
    const has = (x: Extra) => at.extra.includes(x);
    const fields: Field[] = [
      { name: "name_vi", label: has("en") ? "Tên tiếng Việt" : "Tên", required: true, half: has("en") },
      ...(has("en") ? [{ name: "name_en", label: "Tên tiếng Anh", half: true, hint: "Hiện cho khách nước ngoài." }] : []),
      ...(has("parent") ? [{ name: "parent_id", label: "Nhóm", type: "select" as const, required: true, options: groups.map((g) => ({ value: String(g.id), label: g.name_vi })) }] : []),
      ...(has("input") ? [{ name: "input", label: "Khách cần điền gì", type: "select" as const, required: true, options: inputs }] : []),
      ...(has("quantity") ? [{ name: "quantity", label: "Số lượng điền sẵn", type: "number" as const, whole: true, min: "1", max: "999", required: true, half: true }] : []),
      ...(has("code") ? [{ name: "code_prefix", label: "Ký tự đầu của mã đặt phòng", required: true, half: true, placeholder: "AG", hint: "2 đến 4 chữ cái không dấu. AG thì mã là AG00012. Đổi ở đây chỉ áp dụng cho đặt phòng mới." }, { name: "asks_code", label: "Hỏi mã đặt phòng trên kênh", type: "checkbox" as const, hint: "Hiện thêm ô để chép mã của Agoda, Booking.com khi tạo đặt phòng." }] : []),
      ...(has("unit") ? [{ name: "unit", label: "Đơn vị", placeholder: "m², đêm", half: true }] : []),
      ...(has("url") ? [{ name: "url", label: "Link", placeholder: "https://…", hint: "Chép nguyên địa chỉ trên trình duyệt." }] : []),
      ...(has("color") ? [colorField] : []), ...(has("icon") ? [iconField(false)] : []), ...(has("brand") ? [iconField(true)] : []),
      ...(has("status") && !l?.is_system ? [{ name: "warn_check_in", label: "Hỏi lại khi nhận phòng", type: "checkbox" as const, hint: "Nhân viên phải xác nhận mới nhận khách vào phòng đang ở tình trạng này." }, { name: "clear_on_clean", label: "Tự bỏ khi bấm Đã dọn xong", type: "checkbox" as const }] : []),
      ...(has("public") ? [{ name: "is_public", label: "Hiện cho khách trên trang giới thiệu", type: "checkbox" as const }] : []),
    ];
    const blank: Omit<Lookup, "id" | "code" | "is_system"> = { kind: at.kind, parent_id: null, name_vi: "", name_en: "", unit: "", icon: "", url: "", color: has("color") ? "gray" : "", position: Math.max(0, ...rows.map((r) => r.position)) + 1, quantity: 1, is_active: true, is_public: at.kind !== "ASSET", warn_check_in: false, clear_on_clean: false, input: has("input") ? "ACCOUNT" : "", code_prefix: has("code") ? "BK" : "", asks_code: false };
    open({
      title: l ? `Sửa ${l.name_vi}` : `Thêm vào ${at.title.toLowerCase()}`, description: l?.is_system ? "App cần mục này để chạy, nên không tắt hay xóa được." : undefined, fields, action: l ? "Lưu" : "Thêm", done: l ? "Đã lưu." : "Đã thêm.",
      initial: { ...(l ?? blank), parent_id: String(l?.parent_id ?? parent ?? groups[0]?.id ?? "") },
      submit: (v: Values) => { const data = body({ ...(v as Lookup), url: v.url.trim(), parent_id: has("parent") ? Number(v.parent_id) || null : null }); return l ? api.put(`/lookups/${l.id}`, data) : api.post("/lookups", data); },
    });
  };
  // Đánh số lại từ 1, chỉ gửi những dòng đổi chỗ.
  const move = (list: Lookup[], from: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    sort.mutate(async () => { for (const [i, l] of next.entries()) if (l.position !== i + 1) await api.put(`/lookups/${l.id}`, { ...body(l), position: i + 1 }); });
  };

  const table = (list: Lookup[]) => <ul className="divide-y border-t text-sm">{list.map((l, i) => (
    <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-5">
      <span className="flex shrink-0"><Button size="icon-sm" variant="ghost" aria-label={`Đưa ${l.name_vi} lên`} disabled={Boolean(q) || i === 0 || sort.isPending} onClick={() => move(list, i, i - 1)}><IconArrowUp /></Button><Button size="icon-sm" variant="ghost" aria-label={`Đưa ${l.name_vi} xuống`} disabled={Boolean(q) || i === list.length - 1 || sort.isPending} onClick={() => move(list, i, i + 1)}><IconArrowDown /></Button></span>
      <div className={cn("flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-3 gap-y-1", !l.is_active && "opacity-60")}>
        {(at.extra.includes("icon") || at.extra.includes("brand")) && <LookupIcon name={l.icon} className="size-5 shrink-0 text-muted-foreground" />}
        {at.extra.includes("color") ? <Tag label={l.name_vi} tone={colorTone[l.color]} /> : <span className="font-medium">{l.name_vi}{l.unit && <span className="font-normal text-muted-foreground"> ({l.unit})</span>}{at.extra.includes("quantity") && l.quantity > 1 && ` × ${l.quantity}`}</span>}
        {at.extra.includes("en") && l.name_en && l.name_en !== l.name_vi && <span className="text-muted-foreground">{l.name_en}</span>}
        {at.extra.includes("url") && (l.url ? <a href={l.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-primary underline-offset-4 hover:underline"><span className="truncate">{l.url}</span><IconExternalLink className="size-4 shrink-0" /></a> : <span className="text-muted-foreground">Chưa gắn link</span>)}
        {at.extra.includes("code") && <span className="text-muted-foreground">Mã {l.code_prefix || "BK"}00012{l.asks_code && ", có hỏi mã trên kênh"}</span>}
        {at.extra.includes("input") && <span className="text-muted-foreground">{inputs.find((x) => x.value === l.input)?.label}</span>}
        {l.warn_check_in && <span className="text-xs text-muted-foreground">Hỏi lại khi nhận phòng</span>}{l.clear_on_clean && <span className="text-xs text-muted-foreground">Tự bỏ khi dọn xong</span>}
        {l.is_system && <Badge>App cần</Badge>}{!l.is_active && <Badge>Đã tắt</Badge>}{at.extra.includes("public") && !l.is_public && <Badge>Ẩn với khách</Badge>}
      </div>
      <span className="ml-auto flex shrink-0 gap-1">
        {!l.is_system && <><Button size="sm" variant="ghost" aria-label={`Xóa ${l.name_vi}`} onClick={() => open({ title: `Xóa “${l.name_vi}”?`, description: "Mục đang được dùng thì không xóa được, khi đó hãy tắt để không chọn mới nữa.", action: "Xóa", danger: true, done: "Đã xóa.", submit: () => api.del(`/lookups/${l.id}`) })}>Xóa</Button>
          <Button size="sm" variant="ghost" aria-label={`${l.is_active ? "Tắt" : "Bật"} ${l.name_vi}`} disabled={toggle.isPending} onClick={() => toggle.mutate(() => api.put(`/lookups/${l.id}`, { ...body(l), is_active: !l.is_active }))}>{l.is_active ? "Tắt" : "Bật"}</Button></>}
        <Button size="sm" variant="outline" aria-label={`Sửa ${l.name_vi}`} onClick={() => edit(l)}>Sửa</Button>
      </span>
    </li>))}</ul>;

  return (
    <Page title="Danh mục" guide="catalog" actions={<Button disabled={!query.data} onClick={() => edit()}>Thêm mục</Button>}>
      <div className="grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <Dropdown aria-label="Danh sách" className="lg:hidden" value={at.kind} onChange={go} options={kinds.map((k) => ({ value: k.kind, label: k.title }))} />
        <nav aria-label="Các danh sách" className="hidden lg:sticky lg:top-5 lg:block"><ul className="space-y-0.5 text-sm">{kinds.map((k) => <li key={k.kind}><button type="button" aria-current={k === at} onClick={() => go(k.kind)} className={cn("flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", k === at ? "bg-accent font-semibold" : "hover:bg-muted")}>{k.title}<span className="text-xs font-normal text-muted-foreground tabular-nums">{all.filter((l) => l.kind === k.kind).length}</span></button></li>)}</ul></nav>
        <Panel title={at.title} flush>
          <p className="px-4 pb-4 text-sm text-muted-foreground md:px-5">{at.hint}</p>
          <div className="px-4 pb-4 md:px-5"><Search value={q} onChange={f.search} placeholder="Tìm trong danh sách này" /></div>
          <Loaded query={query}>{() => rows.length > 0 && found.length === 0 ? <Empty>Không có mục nào khớp.</Empty> : q ? table(found) : rows.length === 0 ? <Empty>Danh sách đang trống. Bấm Thêm mục để bắt đầu.</Empty> : at.kind !== "AMENITY" ? table(rows) : groups.map((g) => { const list = rows.filter((r) => r.parent_id === g.id); return (
            <Fragment key={g.id}><div className="flex items-center justify-between gap-3 border-t bg-muted/50 px-4 py-1.5 md:px-5"><h3 className="text-sm font-semibold">{g.name_vi}</h3><Button size="sm" variant="ghost" aria-label={`Thêm vào nhóm ${g.name_vi}`} onClick={() => edit(undefined, g.id)}>Thêm</Button></div>{list.length ? table(list) : <p className="border-t px-5 py-3 text-sm text-muted-foreground">Nhóm này chưa có tiện ích.</p>}</Fragment>); })}</Loaded>
        </Panel>
      </div>
    </Page>
  );
}
