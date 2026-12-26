import { BillActions } from "@/components/bill-actions";
import { formatDay } from "@/lib/dates";
import { ITEM_TYPE_EN } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { qrPath, transferNote, vietQrPayload } from "@/lib/vietqr";
import { getSettingRow } from "@/server/settings";

export type BillLine = { key: string | number; type: keyof typeof ITEM_TYPE_EN; description: string; amount: number; note?: string };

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
  const hasBank = !!(s.bankBin && s.bankAccountNo && s.bankAccountName);
  const note = transferNote(p.number);
  const qr = hasBank && p.due > 0 && !p.isVoid ? qrPath(vietQrPayload({ bankBin: s.bankBin, accountNo: s.bankAccountNo, amount: p.due, note })) : null;
  return (
    <>
      <BillActions targetId="phieu" fileName={p.number} />
      {!hasBank && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 print:hidden">Chưa có mã QR vì chưa nhập tài khoản ngân hàng. Quản lý nhập ở trang Cấu hình.</p>
      )}
      <article id="phieu" className="max-w-lg rounded-xl border bg-white p-5 text-sm text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="border-b pb-3">
          <p className="text-base font-semibold">{s.propertyName}</p>
          {s.propertyAddress && <p className="text-xs text-neutral-600">{s.propertyAddress}</p>}
          <h1 className="mt-3 text-lg font-semibold">{p.title}</h1>
          <p className="text-neutral-600">{p.titleEn}</p>
          {p.isVoid && <p className="mt-1 font-semibold text-red-800">ĐÃ HỦY / VOID</p>}
        </header>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b py-3">
          <Row label="Số / No." value={p.number} />
          <Row label="Khách / Guest" value={p.guestName} />
          <Row label="Phòng / Room" value={p.roomNumber} />
          <Row label="Thời gian / Period" value={p.period} />
          {p.dueDate && <Row label="Hạn trả / Due date" value={formatDay(p.dueDate)} />}
        </dl>
        <ul className="divide-y border-b">
          {p.lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-4 py-2">
              <span className="min-w-0">
                {l.description}
                <span className="block text-xs text-neutral-600">
                  {ITEM_TYPE_EN[l.type]}
                  {l.note && `, ${l.note}`}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{formatAmount(l.amount)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 py-3">
          <Sum label="Tổng cộng / Total" value={p.total} />
          {p.paid !== 0 && <Sum label="Đã trả / Paid" value={p.paid} />}
          <div className="flex justify-between gap-4 text-base font-semibold">
            <dt>{p.due < 0 ? "Hoàn lại khách / Refund" : "Còn phải trả / Amount due"}</dt>
            <dd className="tabular-nums">{formatVnd(Math.abs(p.due))}</dd>
          </div>
        </dl>
        {qr && (
          <div className="flex flex-wrap items-center gap-4 border-t pt-4">
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="size-44 shrink-0" role="img" aria-label={`Mã VietQR chuyển ${formatVnd(p.due)}, nội dung ${note}`} shapeRendering="crispEdges">
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.d} fill="#000" />
            </svg>
            <div className="min-w-0 flex-1 basis-44 space-y-1">
              <p className="font-semibold">Quét mã để chuyển khoản</p>
              <p className="text-xs text-neutral-600">Scan with a Vietnamese banking app</p>
              <p>{s.bankName}</p>
              <p className="font-semibold tabular-nums">{s.bankAccountNo}</p>
              <p>{s.bankAccountName}</p>
              <p>
                Nội dung / Note: <span className="font-semibold">{note}</span>
              </p>
            </div>
          </div>
        )}
      </article>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-neutral-600">{label}</dt>
      <dd className="font-medium break-words">{value}</dd>
    </>
  );
}

function Sum({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatVnd(value)}</dd>
    </div>
  );
}
