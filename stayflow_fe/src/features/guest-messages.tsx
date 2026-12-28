import { ComingSoon } from "@/components/coming-soon";
import { ready } from "@/data/features";
import { IconAlertTriangle, IconCopy, IconLink, IconMessage2 } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Chips } from "@/components/filters";
import { Empty, Loaded } from "@/components/page";
import { Dropdown } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { Popup } from "@/components/popup";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { copy } from "@/lib/copy";
import { placeholders } from "@/lib/labels";
import { api } from "@/services/api";
import type { BookingDetail, Messages } from "@/types";

/** Tin nhắn điền sẵn và link thông tin cho khách. App không tự gửi, người dùng chép rồi dán vào Zalo, WhatsApp. */
export function GuestMessages({ b }: { b: BookingDetail }) {
  const active = b.status === "CONFIRMED" || b.status === "CHECKED_IN";
  return (
    <Popup title={`Nhắn ${b.guest_name}`} trigger={<Button variant="outline"><IconMessage2 />Nhắn khách</Button>} hint={ready.guestMessages ? "Chép rồi dán vào Zalo, WhatsApp hoặc kênh đặt phòng." : "Tạm thời hãy nhắn khách bằng Zalo hoặc kênh đặt phòng như bình thường."}>
        {ready.guestMessages ? <Body b={b} active={active} /> : <ComingSoon />}
    </Popup>
  );
}

function Body({ b, active }: { b: BookingDetail; active: boolean }) {
  const query = useApi<Messages>(`/bookings/${b.id}/messages`);
  const [lang, setLang] = useState(b.nationality === "VN" ? "vi" : "en");
  const [picked, setPicked] = useState("");
  const open = useForm();
  const create = useAction("Đã tạo link.");
  const url = `/bookings/${b.id}/guest-link`;
  return (
    <Loaded query={query}>{(d) => {
      const link = d.link_token && `${window.location.origin}/stay#${d.link_token}`;
      const m = d.items.find((x) => String(x.id) === picked) ?? d.items[0];
      const text = m && ((lang === "en" && m.en) || m.vi).replaceAll("{link}", link || "{link}");
      return (
        <div className="space-y-6 text-sm">
          {!m ? <Empty>Chưa có tin nhắn mẫu. Thêm trong mục Gửi khách.</Empty> : (
            <section className="space-y-3">
              <div className="flex flex-wrap gap-2"><Dropdown aria-label="Tin nhắn mẫu" className="min-w-48 flex-1" value={String(m.id)} onChange={setPicked} options={d.items.map((x) => ({ value: String(x.id), label: x.name }))} /><Chips label="Ngôn ngữ" value={lang} onChange={setLang} options={[{ value: "vi", label: "Việt" }, { value: "en", label: "Anh" }]} /></div>
              {lang === "en" && !m.en && <p className="text-muted-foreground">Mẫu này chưa có bản tiếng Anh, đang hiện bản tiếng Việt.</p>}
              <p className="rounded-lg bg-muted p-4 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
              {m.missing.length > 0 && <p role="alert" className="flex gap-2 rounded-md bg-[var(--st-dirty-bg)] p-3"><IconAlertTriangle className="size-5 shrink-0 text-[var(--st-dirty)]" /><span>Chưa có dữ liệu cho: {m.missing.map((k) => placeholders[k] ?? k).join(", ")}. Hãy sửa lại trước khi gửi.</span></p>}
              <Button className="w-full" onClick={(e) => void copy(text, e.currentTarget, "Đã chép tin nhắn.")}><IconCopy />Chép tin nhắn</Button>
            </section>
          )}
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Link thông tin cho khách</h3>
            {link ? (
              <>
                <p className="text-muted-foreground">Khách mở bằng điện thoại để xem Wi-Fi, chỉ đường, nội quy. Ai có link đều xem được. Link tự hết hạn một ngày sau khi trả phòng.</p>
                <div className="mx-auto w-fit rounded-lg bg-white p-4"><QRCodeSVG value={link} size={168} /></div>
                <Button variant="outline" className="w-full" onClick={(e) => void copy(link, e.currentTarget, "Đã chép link.")}><IconLink />Chép link</Button>
                <div className="flex gap-2">
                  {active && <Button variant="ghost" className="flex-1" onClick={() => open({ title: "Đổi link mới?", description: "Link cũ hết tác dụng ngay. Bạn cần gửi lại link mới cho khách.", action: "Đổi link", done: "Đã đổi link.", submit: () => api.post(url) })}>Đổi link mới</Button>}
                  <Button variant="ghost" className="flex-1 text-destructive" onClick={() => open({ title: "Thu hồi link?", description: "Khách sẽ không mở được link này nữa.", action: "Thu hồi link", danger: true, done: "Đã thu hồi link.", submit: () => api.del(url) })}>Thu hồi</Button>
                </div>
              </>
            ) : active ? <><p className="text-muted-foreground">Trang riêng cho khách, có tiếng Anh: Wi-Fi, chỉ đường, giờ nhận trả phòng, nội quy, dịch vụ.</p><Button variant="outline" className="w-full" disabled={create.isPending} onClick={() => create.mutate(() => api.post(url))}><IconLink />Tạo link</Button></> : <p className="text-muted-foreground">Đặt phòng đã kết thúc nên không tạo link được.</p>}
          </section>
        </div>
      );
    }}</Loaded>
  );
}
