import { IconChevronDown, IconPrinter } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Files } from "@/components/files";
import { Badge, DataTable, Empty, Facts, Loaded, Page, Panel, Status } from "@/components/page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { BookingAssetsPanel } from "@/features/booking-assets";
import { useBookingForms } from "@/features/booking-actions";
import { CheckOutDialog } from "@/features/checkout";
import { GuestMessages } from "@/features/guest-messages";
import { useSettlementEmail } from "@/features/invoice-email";
import { ReadingPhotos } from "@/features/meter-photos";
import { RenewalPanel, useRenewalForm } from "@/features/renewals";
import { useCatalog } from "@/features/catalog";
import { useVisitorForm } from "@/features/visitor-form";
import { useApi } from "@/features/useApi";
import { country, date, dateTime, money, nightsBetween, num, today, weekdayName } from "@/lib/format";
import { bookingStatus, bookingType, depositType, invoiceStatus, method, readingKind } from "@/lib/labels";
import type { BookingDetail } from "@/types";

export default function BookingPage() {
  const { id } = useParams();
  const query = useApi<BookingDetail>(`/bookings/${id}`);
  return query.data ? <Detail b={query.data} /> : <Page title="Đặt phòng" guide="booking"><Loaded query={query}>{() => null}</Loaded></Page>;
}

const change: Record<string, string> = { EXTEND: "Gia hạn", SHORTEN: "Rút ngắn", MOVE_ROOM: "Chuyển phòng", PRICE: "Đổi giá, tiền cọc", DATES: "Đổi ngày" };

function Detail({ b }: { b: BookingDetail }) {
  const { can } = useAuth();
  const forms = useBookingForms(b);
  const { source, of } = useCatalog();
  const hasCode = Boolean(b.external_id || of("SOURCE").find((l) => l.code === b.source)?.asks_code) && can("guests:sensitive");
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const visitor = useVisitorForm();
  const renew = useRenewalForm(b);
  const early = b.status === "CONFIRMED" && b.check_in > today();
  // Danh sách đặt phòng mở thẳng tới việc cần làm bằng ?do=...
  const act = params.get("do");
  const [leaving, setLeaving] = useState(act === "check-out" && b.status === "CHECKED_IN" && can("bookings:check-in-out"));
  useEffect(() => {
    if (!act) return;
    setParams({}, { replace: true });
    if (act === "check-in" && b.status === "CONFIRMED" && !early && can("bookings:check-in-out")) forms.checkIn();
    if (act === "early" && early && can("bookings:update")) forms.early();
  }, [act]); // eslint-disable-line react-hooks/exhaustive-deps -- chỉ chạy khi mở từ danh sách
  const active = b.status === "CONFIRMED" || b.status === "CHECKED_IN";
  const staying = b.status === "CHECKED_IN";
  const live = b.status !== "CANCELLED" && b.status !== "NO_SHOW";
  const long = b.type === "LONG_TERM";
  const owesDeposit = active && long && can("payments:create") && b.money && b.money.deposit_held < b.deposit_required;
  const settle = b.status === "CHECKED_OUT" && Boolean(b.money?.invoices.some((i) => i.status !== "VOID")) && can("payments:create");
  const sendSettlement = useSettlementEmail(settle ? b.id : undefined);
  const more = [
    staying && can("guests:update") && can("guests:sensitive") && ["Ghi người đến thăm", () => void visitor({ id: b.id, room: b.room_number, name: b.guest_name })],
    settle && ["Gửi quyết toán qua email", () => sendSettlement(b.code)],
    b.status === "CHECKED_OUT" && can("bookings:update") && ["Gửi thư cảm ơn", forms.thanks],
    staying && long && can("bookings:update") && ["Gia hạn hợp đồng", () => void renew().catch((e: Error) => toast.error(e.message))],
    active && can("bookings:update") && [staying ? "Đổi ngày trả phòng" : "Đổi ngày nhận, ngày trả", forms.dates], live && hasCode && can("bookings:update") && [`Sửa mã trên ${source[b.source]}`, forms.externalId], active && can("bookings:update") && ["Chuyển phòng", () => void forms.move()], active && long && can("bookings:update") && ["Phí hằng tháng", forms.fees],
    long && can("payments:create") && ["Ghi tiền cọc", forms.deposit], owesDeposit && ["Phiếu chuyển tiền cọc có mã QR", forms.depositSlip], staying && long && can("invoices:create") && ["Thay đồng hồ điện nước", forms.meter], b.status === "CONFIRMED" && can("bookings:cancel") && ["Hủy đặt phòng", forms.cancel],
  ].filter(Boolean) as [string, () => void][];
  const papers = can("bookings:update") && live;
  const contracts = b.files.filter((f) => f.kind === "CONTRACT");
  const prints = [papers && ["Phiếu xác nhận đặt phòng", "confirmation"], ["Phiếu đăng ký lưu trú", "registration"], live && ["Biên bản bàn giao phòng, tài sản", "handover"], papers && long && can("guests:sensitive") && ["Hợp đồng thuê phòng", "contract"], b.money && ["Quyết toán trả phòng", "settlement"]].filter(Boolean) as [string, string][];
  return (
    <Page title={`${b.room_number}, ${b.guest_name}`} guide="booking" actions={<>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline"><IconPrinter />In<IconChevronDown /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{prints.map(([label, path]) => <DropdownMenuItem key={path} asChild><Link to={`/print/${path}/${b.id}`} target="_blank">{label}</Link></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
      <GuestMessages b={b} />
      {more.length > 0 && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline">Thao tác khác<IconChevronDown /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{more.map(([label, fn]) => <DropdownMenuItem key={label} onSelect={() => setTimeout(fn)}>{label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}
      {active && can("bookings:update") && <Button variant="outline" onClick={forms.charge}>Thêm khoản</Button>}
      {early && can("bookings:update") && <Button onClick={forms.early}>Khách đến sớm</Button>}
      {b.status === "CONFIRMED" && !early && can("bookings:check-in-out") && <Button onClick={forms.checkIn}>Nhận phòng</Button>}
      {staying && can("bookings:check-in-out") && <Button onClick={() => setLeaving(true)}>Trả phòng</Button>}</>}>
      {leaving && <CheckOutDialog b={b} onClose={() => setLeaving(false)} />}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Thông tin" action={<Status value={b.status} map={bookingStatus} />}>
          <Facts items={[["Mã đặt phòng", b.code + (b.group_code ? `, đoàn ${b.group_code}` : "")], ["Loại thuê", bookingType[b.type]], ["Nhận phòng", date(b.check_in)], ["Trả phòng", `${date(b.check_out)} (${nightsBetween(b.check_in, b.check_out)} đêm)`], ["Khách đến từ", source[b.source]], ...(hasCode ? [[`Mã trên ${source[b.source]}`, b.external_id] as [string, string]] : []), ["Lý do lưu trú", b.stay_purpose],
            ...(b.actual_check_in_at ? [["Nhận thực tế", dateTime(b.actual_check_in_at)] as [string, string]] : []), ...(b.actual_check_out_at ? [["Trả thực tế", dateTime(b.actual_check_out_at)] as [string, string]] : []), ...(b.confirm_sent_at ? [["Phiếu xác nhận", `Đã gửi ${b.confirm_sent_via === "EMAIL" ? "qua email " : ""}${dateTime(b.confirm_sent_at)}`] as [string, string]] : []), ...(b.thanked_at ? [["Thư cảm ơn", `Đã gửi ${dateTime(b.thanked_at)}`] as [string, string]] : []),
            ...(long ? ([["Giá mỗi tháng", money(b.monthly_price ?? 0)], ["Tiền cọc", b.money ? `Đang giữ ${money(b.money.deposit_held)} / ${money(b.deposit_required)}` : money(b.deposit_required)], ["Phí hằng tháng", b.fees.map((f) => `${f.name} ${money(f.amount)}${f.quantity > 1 ? ` × ${f.quantity}` : ""}`).join(", ") || "Không có"]] as [string, string][]) : []), ...(b.notes ? [["Ghi chú", b.notes] as [string, string]] : [])]} />
        </Panel>
        <Panel title={`Khách (${b.guests.length}/${b.max_guests})`} flush action={active && can("guests:update") && <Button size="sm" variant="outline" onClick={forms.guest}>Thêm khách</Button>}>
          <ul className="divide-y border-t text-sm">{b.guests.map((g) => <li key={g.id}><Link to={`/manage/guests/${g.guest_id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted"><span className="flex-1 font-medium">{g.full_name}<span className="block text-xs font-normal text-muted-foreground">{country(g.nationality)}</span></span>{g.arrived_at && (g.declared_at ? <Badge tone="ready">Đã khai báo</Badge> : <Badge tone="maintenance">Chưa khai báo</Badge>)}</Link></li>)}</ul>
          {b.guests.length > b.max_guests && <p className="border-t px-5 py-3 text-sm text-[var(--st-dirty)]">Số khách đang nhiều hơn mức tối đa của phòng.</p>}
        </Panel>
        {b.money && <Panel title="Hóa đơn" flush className="lg:col-span-2" action={b.money.debt > 0 && <span className="text-sm">Còn nợ <b className="text-destructive">{money(b.money.debt)}</b></span>}>
          <DataTable rows={b.money.invoices} rowKey={(i) => i.id} onRow={(i) => navigate(`/manage/invoices/${i.id}`)} faded={(i) => i.status === "VOID"} empty="Chưa có hóa đơn." columns={[{ head: "Hóa đơn", cell: (i) => <span><b className="font-medium">{i.title}</b><span className="block text-xs text-muted-foreground">{i.number}</span></span> }, { head: "Trạng thái", cell: (i) => <Status value={i.status} map={invoiceStatus} /> }, { head: "Tổng", right: true, cell: (i) => money(i.total) }, { head: "Đã thu", right: true, cell: (i) => money(i.paid) }, { head: "Còn lại", right: true, cell: (i) => (i.status === "VOID" ? "–" : money(i.total - i.paid)) }]} />
        </Panel>}
        <BookingAssetsPanel b={b} />
        {b.pending_charges.length > 0 && <Panel title="Chờ tính vào phiếu kế tiếp" flush><ul className="divide-y border-t text-sm">{b.pending_charges.map((c) => <li key={c.id} className="flex justify-between gap-4 px-5 py-2.5"><span>{c.description}{c.quantity > 1 && ` × ${c.quantity}`}</span><span className="whitespace-nowrap tabular-nums">{money(c.quantity * c.unit_price)}</span></li>)}</ul></Panel>}
        {b.nights.length > 0 && <Panel title="Giá từng đêm" flush><ul className="max-h-72 divide-y overflow-y-auto border-t text-sm">{b.nights.map((n) => <li key={n.date} className="flex justify-between px-5 py-2"><span>{weekdayName(n.date)} {date(n.date)}</span><span className="tabular-nums">{money(n.price)}</span></li>)}</ul></Panel>}
        {b.money && b.money.deposits.length > 0 && <Panel title="Sổ tiền cọc" flush><ul className="divide-y border-t text-sm">{b.money.deposits.map((d) => <li key={d.id} className={`flex items-center gap-3 px-5 py-2.5 ${d.voided_at ? "line-through opacity-50" : ""}`}><span className="flex-1">{depositType[d.type]}<span className="block text-xs text-muted-foreground">{date(d.date)}{d.method !== "DEPOSIT" && `, ${method[d.method]}`}</span></span><span className="tabular-nums">{d.type === "RECEIVED" ? "+" : "−"}{money(d.amount)}</span><Button size="sm" variant="ghost" asChild><Link to={`/print/deposit/${b.id}/${d.id}`} target="_blank" aria-label={`In phiếu ${depositType[d.type].toLowerCase()} ${money(d.amount)}`}><IconPrinter />Phiếu</Link></Button></li>)}</ul></Panel>}
        {b.readings.length > 0 && <Panel title="Chỉ số điện nước" flush><DataTable rows={b.readings} rowKey={(r) => r.id} empty="" columns={[{ head: "Ngày", cell: (r) => date(r.read_date) }, { head: "Lúc", cell: (r) => readingKind[r.kind] }, { head: "Điện", right: true, cell: (r) => num(r.electric) }, { head: "Nước", right: true, cell: (r) => num(r.water) }, { head: "Ảnh", right: true, cell: (r) => <ReadingPhotos reading={r} /> }]} /></Panel>}
        {b.changes.length > 0 && <Panel title="Lịch sử thay đổi" flush><ul className="divide-y border-t text-sm">{b.changes.map((c) => <li key={c.id} className="px-5 py-2.5">{change[c.type]}: {c.type === "MOVE_ROOM" || c.type === "PRICE" || c.type === "DATES" ? `${c.old_value} → ${c.new_value}` : `${date(c.old_value)} → ${date(c.new_value)}`}<span className="block text-xs text-muted-foreground">{dateTime(c.created_at)}{c.notes && `, ${c.notes}`}</span></li>)}</ul></Panel>}
        {b.renewals.length > 0 && <RenewalPanel b={b} />}
        {can("guests:sensitive") && <Panel title="Hợp đồng đã ký">{contracts.length === 0 && <Empty>Chưa có hợp đồng nào được tải lên.</Empty>}<Files url={`/bookings/${b.id}/files`} files={contracts} kinds={["CONTRACT"]} /></Panel>}
      </div>
    </Page>
  );
}
