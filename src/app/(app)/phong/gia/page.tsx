import type { Metadata } from "next";
import { deleteRatesAction, setRatesAction } from "@/app/stay-actions";
import { ActionForm, MoneyField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { Tabs } from "@/components/tabs";
import { formatDay, today } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import { listRates, listRooms } from "@/server/rooms";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Giá lễ, cao điểm" };

export default async function RatesPage() {
  const actor = await requirePage("operate");
  const [rooms, groups] = await Promise.all([listRooms(actor), listRates(actor)]);
  return (
    <>
      <PageHeader title="Phòng và giá">Giá đặt riêng cho ngày lễ, Tết, cao điểm. Được ưu tiên hơn giá cuối tuần. Booking đã tạo giữ nguyên giá.</PageHeader>
      <Tabs
        items={[
          { href: "/phong", label: "Các phòng", active: false },
          { href: "/phong/gia", label: "Giá lễ, cao điểm", active: true },
        ]}
      />
      <div className="space-y-5">
        <Section title="Đặt giá">
          <ActionForm action={setRatesAction} className="space-y-3">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Áp dụng cho</legend>
              <div className="flex flex-wrap gap-2">
                {rooms.map((r) => (
                  <label
                    key={r.id}
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary/10"
                  >
                    <input type="checkbox" name="roomIds" value={r.id} defaultChecked className="accent-primary" />
                    {r.roomNumber}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-4">
              <TextField name="from" label="Từ đêm" type="date" min={today()} required />
              <TextField name="to" label="Đến hết đêm" type="date" min={today()} required />
              <MoneyField name="price" label="Giá mỗi đêm (₫)" required />
              <TextField name="label" label="Tên dịp" hint="VD: Tết 2027." maxLength={50} autoComplete="off" />
            </div>
            <SubmitButton>Đặt giá</SubmitButton>
          </ActionForm>
        </Section>
        <Section title="Giá đang đặt">
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa đặt giá riêng cho ngày nào.</p>
          ) : (
            <ul className="divide-y">
              {groups.map((g) => (
                <li key={g.ids[0]} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {g.from === g.to ? `Đêm ${formatDay(g.from)}` : `${formatDay(g.from)} đến hết đêm ${formatDay(g.to)}`}
                      {g.label && ` · ${g.label}`}
                    </p>
                    <p>
                      {formatVnd(g.price)}/đêm · {g.rooms.length === rooms.length ? "Tất cả phòng" : g.rooms.join(", ")}
                    </p>
                  </div>
                  <ActionForm action={deleteRatesAction} confirmText="Xóa giá này?">
                    <input type="hidden" name="ids" value={g.ids.join(",")} />
                    <SubmitButton variant="outline" size="sm">
                      Xóa
                    </SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
