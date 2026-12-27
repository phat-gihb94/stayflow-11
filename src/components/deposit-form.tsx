"use client";

import { useState } from "react";
import { receiveDepositAction } from "@/app/money-actions";
import { ActionForm, MoneyField, SubmitButton, TextField } from "@/components/action-form";
import { BillActions } from "@/components/bill-actions";
import { MethodField } from "@/components/money-forms";
import { type BankAccount, BillRow, BillSum, NoBankWarning, TransferQr } from "@/components/transfer-qr";
import { formatAmount, formatVnd, parseAmount } from "@/lib/money";
import { depositNote } from "@/lib/vietqr";

export type DepositSlipInfo = { code: string; guestName: string; roomNumber: string; period: string; propertyName: string; propertyAddress: string; bank: BankAccount | null };
type Props = { bookingId: number; required: number; held: number; day: string; slip: DepositSlipInfo };

/** Ô ghi nhận cọc. Chọn chuyển khoản thì hiện phiếu có mã QR đúng số tiền đang nhập. */
export function DepositForm({ bookingId, required, held, day, slip }: Props) {
  const missing = required - held;
  const [method, setMethod] = useState("TRANSFER");
  const [text, setText] = useState(formatAmount(missing));
  const amount = parseAmount(text);
  const valid = amount > 0 && amount <= missing;
  return (
    <>
      <ActionForm action={receiveDepositAction} className="space-y-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
          <MoneyField name="amount" label="Số tiền nhận (₫)" value={text} onChange={(e) => setText(e.target.value)} required />
          <MethodField value={method} onChange={(e) => setMethod(e.target.value)} />
          <TextField name="date" label="Ngày" type="date" max={day} defaultValue={day} required />
        </div>
        <SubmitButton>Ghi nhận cọc</SubmitButton>
      </ActionForm>
      {method === "TRANSFER" && (
        <div className="mt-4 border-t pt-4">
          <h3 className="text-sm font-semibold">Phiếu chuyển khoản tiền cọc</h3>
          <p className="mt-1 mb-3 max-w-prose text-sm text-muted-foreground">Cho khách quét mã hoặc gửi ảnh phiếu. Tiền vào tài khoản rồi mới bấm Ghi nhận cọc.</p>
          {valid ? <DepositSlip {...slip} required={required} held={held} amount={amount} /> : <p className="text-sm font-medium text-red-800">Nhập số tiền từ 1 ₫ đến {formatVnd(missing)} để tạo mã.</p>}
        </div>
      )}
    </>
  );
}

function DepositSlip({ code, guestName, roomNumber, period, propertyName, propertyAddress, bank, required, held, amount }: DepositSlipInfo & { required: number; held: number; amount: number }) {
  const note = depositNote(code);
  const left = required - held - amount;
  return (
    <>
      <BillActions targetId="phieu-coc" fileName={`${code}-coc`} printable={false} />
      {!bank && <NoBankWarning />}
      <article id="phieu-coc" className="max-w-lg rounded-xl border bg-white p-4 text-sm sm:p-5 text-neutral-900">
        <header className="border-b pb-3">
          <p className="text-base font-semibold">{propertyName}</p>
          {propertyAddress && <p className="text-xs text-neutral-600">{propertyAddress}</p>}
          <h4 className="mt-3 text-lg font-semibold">Phiếu báo tiền cọc</h4>
          <p className="text-neutral-600">Security deposit</p>
        </header>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b py-3">
          <BillRow label="Mã / Booking" value={code} />
          <BillRow label="Khách / Guest" value={guestName} />
          <BillRow label="Phòng / Room" value={roomNumber} />
          <BillRow label="Thuê / Lease" value={period} />
        </dl>
        <dl className="space-y-1 py-3">
          <BillSum label="Mức cọc / Deposit" value={required} />
          {held > 0 && <BillSum label="Đã nhận / Received" value={held} />}
          <div className="flex justify-between gap-4 text-base font-semibold">
            <dt>Chuyển lần này / Pay now</dt>
            <dd className="shrink-0 tabular-nums">{formatVnd(amount)}</dd>
          </div>
          {left > 0 && <BillSum label="Còn lại sau lần này / Left to pay" value={left} />}
        </dl>
        {bank && <TransferQr bank={bank} amount={amount} code={note} />}
        <p className="mt-4 text-xs text-neutral-600">
          Tiền cọc được giữ riêng, không phải tiền thuê trả trước.
          <br />
          The deposit is held separately and is not prepaid rent.
        </p>
      </article>
    </>
  );
}
