import { toPng } from "html-to-image";
import { IconDownload, IconMail, IconPrinter } from "@tabler/icons-react";
import { useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import type { Values } from "@/components/fields";
import { EmailNote, sendInvoice, useInvoiceEmail } from "@/features/invoice-email";
import { useAction, useApi } from "@/features/useApi";
import { date, dateTime, money, today } from "@/lib/format";
import { method, options } from "@/lib/labels";
import { InvoicePaper } from "@/print/InvoicePaper";
import { api } from "@/services/api";
import type { InvoiceDetail } from "@/types";

const reason = [{ name: "reason", label: "Lý do", required: true }];

/** Chụp ở đúng bề rộng khổ A4, để ảnh tải từ điện thoại cũng giống ảnh tải từ máy tính. */
async function savePng(node: HTMLElement, name: string) {
  Object.assign(node.style, { width: "794px", border: "0", borderRadius: "0" });
  try {
    const a = document.createElement("a");
    a.href = await toPng(node, { pixelRatio: 2, backgroundColor: "#fff", style: { margin: "0" } });
    a.download = `${name}.png`;
    a.click();
  } finally {
    Object.assign(node.style, { width: "", border: "", borderRadius: "" });
  }
}

export default function InvoicePage() {
  const { id } = useParams();
  const query = useApi<InvoiceDetail>(`/invoices/${id}`);
  const { can } = useAuth();
  const open = useForm();
  const paper = useRef<HTMLDivElement>(null);
  const image = useAction();
  const i = query.data;
  const mail = useInvoiceEmail(can("payments:create") ? id : undefined);
  const due = i && i.status !== "VOID" ? i.total - i.paid : 0;
  const pay = (direction: "IN" | "REFUND") => i && open({
    title: direction === "IN" ? "Thu tiền" : "Hoàn tiền", description: direction === "IN" ? `Còn phải thu ${money(due)}.` : `Đã thu ${money(i.paid)}.`, done: direction === "IN" ? "Đã ghi nhận khoản thu." : "Đã ghi nhận khoản hoàn.", initial: { amount: direction === "IN" ? due : "", method: "TRANSFER", date: today(), email: direction === "IN" && mail.on && Boolean(mail.info?.to), to: mail.info?.masked ? "" : (mail.info?.to ?? "") },
    fields: [{ name: "amount", label: "Số tiền", type: "money", required: true, half: true }, { name: "method", label: "Cách trả", type: "select", options: options(method, ...(i.booking_type === "LONG_TERM" && direction === "IN" ? [] : ["DEPOSIT"])), half: true }, { name: "date", label: "Ngày", type: "date", required: true, max: today() }, { name: "notes", label: "Ghi chú" }, ...(mail.on && direction === "IN" ? [{ name: "email", label: "Gửi hóa đơn qua email cho khách sau khi thu", type: "checkbox" as const, hint: <EmailNote info={mail.info} /> }, { ...mail.address, show: (v: Values) => Boolean(v.email) }] : [])],
    // Khoản thu đã ghi xong mới gửi thư. Thư lỗi thì chỉ báo, không để người dùng bấm lại và ghi thu hai lần.
    submit: async ({ email, to, ...v }) => { await api.post(`/invoices/${i.id}/payments`, { ...v, direction }); return email ? { to } : null; },
    onDone: (x: { to: string } | null) => { if (x) sendInvoice(i.id, mail.input(x)); },
  });
  const adjust = (d: InvoiceDetail) => open({
    title: "Sửa số tiền", description: `Hóa đơn đang là ${money(d.total)}. App giữ nguyên các dòng cũ và thêm một dòng điều chỉnh kèm lý do.${d.paid ? ` Khách đã trả ${money(d.paid)}, không sửa xuống thấp hơn số này.` : ""}`, action: "Sửa số tiền", done: "Đã sửa số tiền.", initial: { total: d.total },
    fields: [{ name: "total", label: "Tổng tiền đúng", type: "money", required: true }, { name: "reason", label: "Lý do", required: true, hint: "Lý do hiện trên phiếu của khách, tối thiểu 3 ký tự." }],
    submit: (v) => api.post(`/invoices/${d.id}/adjust`, v),
  });
  return (
    <Page title={i ? `Hóa đơn ${i.number}` : "Hóa đơn"} guide="invoice" actions={i && <>
      <Button variant="outline" asChild><Link to={`/print/invoice/${i.id}`} target="_blank"><IconPrinter />In</Link></Button>
      <Button variant="outline" disabled={image.isPending} onClick={() => image.mutate(() => savePng(paper.current!, i.number))}><IconDownload />Tải ảnh</Button>
      {mail.info && i.status !== "VOID" && <Button variant="outline" onClick={() => mail.open(i)}><IconMail />Gửi email</Button>}
      {due > 0 && can("payments:create") && <Button onClick={() => pay("IN")}>Thu tiền</Button>}</>}>
      <Loaded query={query}>{(d) => (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px] print:block">
          <InvoicePaper d={d} ref={paper} />
          <div className="no-print grid gap-5">
            <Panel title="Các khoản đã thu" flush>
              {d.payments.length ? <ul className="divide-y border-t text-sm">{d.payments.map((p) => <li key={p.id} className={`flex items-center gap-3 px-5 py-3 ${p.voided_at ? "opacity-50" : ""}`}><span className="flex-1"><b className={`tabular-nums ${p.voided_at ? "line-through" : ""}`}>{p.direction === "REFUND" && "−"}{money(p.amount)}</b><span className="block text-xs text-muted-foreground">{date(p.paid_date)}, {method[p.method]}{p.notes && `, ${p.notes}`}{p.voided_at && `. Đã hủy: ${p.void_reason}`}</span></span>{p.direction === "REFUND" && <Badge>Hoàn tiền</Badge>}<Button size="sm" variant="ghost" asChild><Link to={`/print/receipt/${d.id}/${p.id}`} target="_blank" aria-label={`In phiếu ${p.direction === "REFUND" ? "hoàn tiền" : "thu"} ${money(p.amount)}`}><IconPrinter />Phiếu</Link></Button>{!p.voided_at && can("payments:void") && <Button size="sm" variant="ghost" onClick={() => open({ title: "Hủy khoản này?", description: `${money(p.amount)} ngày ${date(p.paid_date)}. Khoản hủy vẫn còn trong sổ để đối chiếu.`, action: "Hủy khoản", danger: true, done: "Đã hủy khoản.", fields: reason, submit: (v) => api.post(`/payments/${p.id}/void`, v) })}>Hủy</Button>}</li>)}</ul> : <p className="border-t px-5 py-5 text-sm text-muted-foreground">Chưa thu khoản nào.</p>}
            </Panel>
            {d.emailed_at && <p className="flex items-center gap-2 text-sm text-muted-foreground"><IconMail className="size-4" />Đã gửi email cho khách lúc {dateTime(d.emailed_at)}</p>}
            <div className="flex flex-wrap gap-2">{can("bookings:view") && <Button variant="outline" asChild><Link to={`/manage/bookings/${d.booking_id}`}>Mở đặt phòng</Link></Button>}{d.paid > 0 && d.status !== "VOID" && can("payments:create") && <Button variant="outline" onClick={() => pay("REFUND")}>Hoàn tiền</Button>}{d.status !== "VOID" && can("invoices:void") && <Button variant="outline" onClick={() => adjust(d)}>Sửa số tiền</Button>}{d.kind !== "STAY" && d.status !== "VOID" && can("invoices:void") && <Button variant="outline" onClick={() => open({ title: `Hủy hóa đơn ${d.number}?`, description: "Khoản phát sinh và chỉ số điện nước trong hóa đơn này sẽ chờ tính lại ở phiếu sau.", action: "Hủy hóa đơn", danger: true, done: "Đã hủy hóa đơn.", fields: reason, submit: (v) => api.post(`/invoices/${d.id}/void`, v) })}>Hủy hóa đơn</Button>}</div>
          </div>
        </div>
      )}</Loaded>
    </Page>
  );
}
