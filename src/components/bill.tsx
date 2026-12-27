import { BillActions } from "@/components/bill-actions";
import { BillRow, BillSum, NoBankWarning, TransferQr } from "@/components/transfer-qr";
import { formatDay } from "@/lib/dates";
import { ITEM_TYPE_EN } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { bankOf, getSettingRow } from "@/server/settings";

export type BillLine = { key: string | number; type: keyof typeof ITEM_TYPE_EN; description: string; descriptionEn?: string; amount: number; note?: string };

type Props = {
  title: string;
  titleEn: string;
  number: string;
  guestName: string;
  roomNumber: string;
  period: string;
  dueDate?: string;
  lines: BillLine[];
  total: number;
  paid: number;
  due: number;
  isVoid?: boolean;
};

/** Phiếu gửi khách, song ngữ. Mã QR chứa đúng số còn phải trả nên trả một phần rồi vẫn quét được. */
export async function Bill(p: Props) {
  const s = await getSettingRow();
  const bank = bankOf(s);
  return (
    <>
      <BillActions targetId="phieu" fileName={p.number} />
      {!bank && <NoBankWarning />}
      <article id="phieu" className="max-w-lg rounded-xl border bg-white p-5 text-sm text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="border-b pb-3">
          <p className="text-base font-semibold">{s.propertyName}</p>
          {s.propertyAddress && <p className="text-xs text-neutral-600">{s.propertyAddress}</p>}
          <h1 className="mt-3 text-lg font-semibold">{p.title}</h1>
          <p className="text-neutral-600">{p.titleEn}</p>
          {p.isVoid && <p className="mt-1 font-semibold text-red-800">ĐÃ HỦY / VOID</p>}
        </header>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b py-3">
          <BillRow label="Số / No." value={p.number} />
          <BillRow label="Khách / Guest" value={p.guestName} />
          <BillRow label="Phòng / Room" value={p.roomNumber} />
          <BillRow label="Thời gian / Period" value={p.period} />
          {p.dueDate && <BillRow label="Hạn trả / Due date" value={formatDay(p.dueDate)} />}
        </dl>
        <ul className="divide-y border-b">
          {p.lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-4 py-2">
              <span className="min-w-0">
                {l.description}
                <span className="block text-xs text-neutral-600">
                  {l.descriptionEn || ITEM_TYPE_EN[l.type]}
                  {l.note && `, ${l.note}`}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{formatAmount(l.amount)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 py-3">
          <BillSum label="Tổng cộng / Total" value={p.total} />
          {p.paid !== 0 && <BillSum label="Đã trả / Paid" value={p.paid} />}
          <div className="flex justify-between gap-4 text-base font-semibold">
            <dt>{p.due < 0 ? "Hoàn lại khách / Refund" : "Còn phải trả / Amount due"}</dt>
            <dd className="shrink-0 tabular-nums">{formatVnd(Math.abs(p.due))}</dd>
          </div>
        </dl>
        {bank && p.due > 0 && !p.isVoid && <TransferQr bank={bank} amount={p.due} code={p.number} />}
      </article>
    </>
  );
}
