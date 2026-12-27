"use client";

import { useState } from "react";
import { chargeServiceAction } from "@/app/money-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { SERVICE_UNIT, type ServiceUnit } from "@/lib/labels";
import { formatAmount, formatVnd, parseAmount } from "@/lib/money";

type Item = { id: number; name: string; unit: ServiceUnit; price: number };

/** Chọn dịch vụ, nhập số lượng, app nhân tiền. Đơn giá sửa được cho riêng lần này. */
export function ServiceForm({ bookingId, services, long }: { bookingId: number; services: Item[]; long: boolean }) {
  const first = services[0];
  const [id, setId] = useState(first.id);
  const [price, setPrice] = useState(formatAmount(first.price));
  const [quantity, setQuantity] = useState("1");
  const item = services.find((s) => s.id === id) ?? first;
  const count = /^\d{1,4}([.,]\d{1,2})?$/.test(quantity.trim()) ? Number(quantity.trim().replace(",", ".")) : NaN;
  const total = Math.round(count * parseAmount(price));
  return (
    <ActionForm
      action={async (state, data) => {
        const next = await chargeServiceAction(state, data);
        if (next?.ok) {
          setQuantity("1");
          setPrice(formatAmount(item.price));
        }
        return next;
      }}
      className="space-y-2 pb-3"
    >
      <input type="hidden" name="bookingId" value={bookingId} />
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        <SelectField
          name="serviceId"
          label="Dịch vụ"
          value={id}
          onChange={(e) => {
            const next = services.find((s) => s.id === Number(e.target.value)) ?? first;
            setId(next.id);
            setPrice(formatAmount(next.price));
          }}
        >
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <TextField name="quantity" label={`Số lượng (${SERVICE_UNIT[item.unit][0]})`} inputMode="decimal" autoComplete="off" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
        <MoneyField name="unitPrice" label={`Giá mỗi ${SERVICE_UNIT[item.unit][0]} (₫)`} value={price} onChange={(e) => setPrice(e.target.value)} required />
      </div>
      <p className="text-sm" aria-live="polite">
        Thành tiền: <strong className="tabular-nums">{total > 0 ? formatVnd(total) : "—"}</strong>
        <span className="text-muted-foreground">{long ? ". Vào phiếu kế tiếp." : ". Cộng vào tiền phòng."}</span>
      </p>
      <SubmitButton>Thêm dịch vụ</SubmitButton>
    </ActionForm>
  );
}
