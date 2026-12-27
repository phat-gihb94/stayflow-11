import { ASSET_CONDITION, countOf, ISSUE_KIND, type AssetState } from "@/lib/assets";
import type { Bi } from "@/lib/contract";
import { formatDay } from "@/lib/dates";
import { ID_LABEL } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import type { Handover } from "@/server/assets";

const DOTS = "……………";
const T = {
  title: { vi: "BIÊN BẢN BÀN GIAO PHÒNG VÀ TÀI SẢN", en: "ROOM AND INVENTORY HANDOVER RECORD" },
  start: { vi: "Khi nhận phòng", en: "At check-in" },
  end: { vi: "Khi trả phòng", en: "At check-out" },
  owner: { vi: "Bên giao", en: "Property representative" },
  guest: { vi: "Khách thuê", en: "Guest" },
} satisfies Record<string, Bi>;
const TERMS: Bi[] = [
  { vi: "Hai bên đã cùng kiểm tra phòng và các tài sản ghi trong bảng trên.", en: "Both parties have checked the room and the items listed above together." },
  { vi: "Khách báo ngay cho cơ sở nếu phát hiện món thiếu hoặc hỏng mà bảng chưa ghi.", en: "The guest shall promptly report any missing or damaged item not noted above." },
  { vi: "Khi trả phòng, món bị mất hoặc hỏng do khách được bồi thường theo giá trong bảng, có xét mức hao mòn. Món để trống giá thì tính theo giá thị trường. Hao mòn do dùng bình thường không phải đền.", en: "At check-out, items lost or damaged by the guest are compensated at the listed price, taking depreciation into account. Items without a listed price are charged at market value. Normal wear and tear is not charged." },
];

const En = ({ children }: { children: React.ReactNode }) => (
  <span lang="en" className="font-normal text-neutral-600 italic">
    {children}
  </span>
);
const Two = ({ t }: { t: Bi }) => (
  <>
    {t.vi} / <En>{t.en}</En>
  </>
);

function result(issues: AssetState[], checked: boolean) {
  const found = (["DAMAGED", "LOST"] as const).flatMap((k) => (countOf(issues, k) ? [`${ISSUE_KIND[k].vi} / ${ISSUE_KIND[k].en}: ${countOf(issues, k)}`] : []));
  return found.length ? found.join(", ") : checked ? "Đủ / OK" : "";
}

/** Một tờ dùng cho cả hai lần ký: lúc nhận và lúc trả phòng. Chưa kiểm tra thì chừa trống để ghi tay. */
export function HandoverPaper({ h, checked, id }: { h: Handover; checked: boolean; id: string }) {
  const facts: [Bi, string][] = [
    [{ vi: "Khách thuê", en: "Guest" }, h.guest.fullName],
    [ID_LABEL[h.guest.idType], h.guest.idNumber || DOTS],
    [{ vi: "Phòng", en: "Room" }, `${h.room.number}, ${h.room.type}`],
    [{ vi: "Mã đặt phòng", en: "Booking code" }, h.code],
    [{ vi: "Ngày nhận phòng", en: "Check-in date" }, formatDay(h.from)],
    [{ vi: "Ngày trả phòng", en: "Check-out date" }, formatDay(h.to)],
  ];
  const cell = "border border-neutral-400 px-2 py-1 align-top";
  const meters = (r: { electric: string; water: string } | null) => ({ electric: r?.electric ?? DOTS, water: r?.water ?? DOTS });
  return (
    <article id={id} className="max-w-3xl min-w-[42rem] rounded-xl border bg-white p-5 text-sm leading-relaxed text-neutral-900 sm:p-7 print:max-w-none print:min-w-0 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:leading-snug">
      <p className="text-base font-semibold">{h.property.name}</p>
      {(h.property.address || h.property.phone) && <p className="text-xs text-neutral-600">{[h.property.address, h.property.phone].filter(Boolean).join(" · ")}</p>}
      <h2 className="mt-4 text-center text-lg font-semibold">{T.title.vi}</h2>
      <p className="text-center">
        <En>{T.title.en}</En>
      </p>
      <dl className="mt-3 grid gap-x-6 border-y py-1 sm:grid-cols-2 print:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label.vi} className="min-w-0 py-0.5">
            <dt className="inline text-neutral-600">
              <Two t={label} />:{" "}
            </dt>
            <dd className="inline font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="bg-neutral-100 text-xs">
              {(
                [
                  ["TT", "No."],
                  ["Tài sản", "Item"],
                  ["SL", "Qty"],
                  ["Tình trạng khi giao", "Condition"],
                  ["Giá đền 1 cái (₫)", "Unit price (VND)"],
                  ["Khi trả phòng", "At check-out"],
                ] as const
              ).map(([vi, en]) => (
                <th key={vi} className={`${cell} font-semibold`}>
                  {vi}
                  <br />
                  <En>{en}</En>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {h.items.map((a, i) => (
              <tr key={a.id} className="break-inside-avoid">
                <td className={`${cell} tabular-nums`}>{i + 1}</td>
                <td className={cell}>
                  {a.name}
                  {a.nameEn && (
                    <>
                      {" "}
                      / <En>{a.nameEn}</En>
                    </>
                  )}
                </td>
                <td className={`${cell} text-right tabular-nums`}>{a.quantity}</td>
                <td className={cell}>
                  <Two t={ASSET_CONDITION[a.condition]} />
                  {a.note && <span className="block text-xs text-neutral-600">{a.note}</span>}
                </td>
                <td className={`${cell} text-right tabular-nums`}>{a.price ? formatAmount(a.price) : ""}</td>
                <td className={`${cell} w-40`}>{result(a.issues, checked)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      {h.long && (
        <p className="mt-3">
          {([[T.start, meters(h.readings.start)], [T.end, meters(h.readings.end)]] as const).map(([when, r]) => (
            <span key={when.vi} className="block">
              <Two t={when} />: Điện / <En>Electricity</En> <strong>{r.electric}</strong> kWh, Nước / <En>Water</En> <strong>{r.water}</strong> m³
            </span>
          ))}
        </p>
      )}
      <ol className="mt-3 list-decimal break-inside-avoid space-y-0.5 pl-5 text-xs">
        {TERMS.map((t) => (
          <li key={t.vi}>
            {t.vi} <En>{t.en}</En>
          </li>
        ))}
      </ol>
      {[T.start, T.end].map((when) => (
        <section key={when.vi} className="mt-4 break-inside-avoid border-t pt-2">
          <p className="font-semibold">
            <Two t={when} />
            <span className="font-normal">
              {" "}
              · Ngày / <En>Date</En>: ……/……/…………
            </span>
          </p>
          <div className="mt-1 grid grid-cols-2 gap-4 text-center">
            {[
              { who: T.owner, name: when === T.start ? h.staff : "" },
              { who: T.guest, name: h.guest.fullName },
            ].map(({ who, name }) => (
              <div key={who.vi}>
                <p>
                  <Two t={who} />
                </p>
                <p className="mt-14 min-h-5 font-medium">{name}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
