import { formatVnd } from "@/lib/money";
import { qrPath, transferNote, vietQrPayload } from "@/lib/vietqr";

export type BankAccount = { bin: string; name: string; accountNo: string; accountName: string };

/** Mã VietQR và thông tin tài khoản, dùng chung cho phiếu báo tiền và phiếu cọc. */
export function TransferQr({ bank, amount, code }: { bank: BankAccount; amount: number; code: string }) {
  const note = transferNote(code);
  const qr = qrPath(vietQrPayload({ bankBin: bank.bin, accountNo: bank.accountNo, amount, note }));
  return (
    <div className="flex flex-wrap items-center gap-4 border-t pt-4">
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="size-44 shrink-0" role="img" aria-label={`Mã VietQR chuyển ${formatVnd(amount)}, nội dung ${note}`} shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.d} fill="#000" />
      </svg>
      <div className="min-w-0 flex-1 basis-44 space-y-1">
        <p className="font-semibold">Quét mã để chuyển khoản</p>
        <p className="text-xs text-neutral-600">Scan with a Vietnamese banking app</p>
        <p>{bank.name}</p>
        <p className="font-semibold tabular-nums">{bank.accountNo}</p>
        <p>{bank.accountName}</p>
        <p>
          Nội dung / Note: <span className="font-semibold">{note}</span>
        </p>
      </div>
    </div>
  );
}

export function NoBankWarning() {
  return <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 print:hidden">Chưa có mã QR vì chưa nhập tài khoản ngân hàng. Quản lý nhập ở trang Cấu hình.</p>;
}

export function BillRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-neutral-600">{label}</dt>
      <dd className="font-medium break-words">{value}</dd>
    </>
  );
}

export function BillSum({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums">{formatVnd(value)}</dd>
    </div>
  );
}
