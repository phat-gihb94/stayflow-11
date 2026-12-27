import { addDays, eachDay, weekdayOf } from "./dates";

export type NightPrice = { date: string; price: number; kind: "SPECIAL" | "WEEKEND" | "BASE"; label: string };

/** Giá từng đêm trong [from, to): giá đặc biệt → giá cuối tuần → giá thường (SPEC 4.2). */
export function nightlyPrices(input: {
  from: string;
  to: string;
  room: { dailyPrice: number; weekendPrice: number };
  rates: { date: string; price: number; label: string }[];
  weekendDays: number[];
}): NightPrice[] {
  const special = new Map(input.rates.map((r) => [r.date, r]));
  return eachDay(input.from, input.to).map((date) => {
    const rate = special.get(date);
    if (rate) return { date, price: rate.price, kind: "SPECIAL", label: rate.label || "Giá đặc biệt" };
    if (input.weekendDays.includes(weekdayOf(date)))
      return { date, price: input.room.weekendPrice, kind: "WEEKEND", label: "Cuối tuần" };
    return { date, price: input.room.dailyPrice, kind: "BASE", label: "" };
  });
}

/** Gộp các đêm liền nhau cùng giá thành một dòng trên phiếu. */
export function groupNights(nights: { date: string; price: number }[]) {
  const groups: { from: string; to: string; price: number; nights: number }[] = [];
  for (const n of nights) {
    const last = groups.at(-1);
    if (last && last.to === n.date && last.price === n.price) {
      last.to = addDays(n.date, 1);
      last.nights++;
    } else groups.push({ from: n.date, to: addDays(n.date, 1), price: n.price, nights: 1 });
  }
  return groups;
}

type Rate = { id: number; date: string; price: number; label: string; roomNumber: string };
export type RateGroup = { from: string; to: string; price: number; label: string; rooms: string[]; ids: number[] };

/** Gộp các đêm liền nhau cùng giá, rồi gộp các phòng giống nhau, để danh sách dễ đọc. */
export function groupRates(rates: Rate[]): RateGroup[] {
  const runs: RateGroup[] = [];
  const sorted = [...rates].sort((a, b) => a.roomNumber.localeCompare(b.roomNumber) || a.date.localeCompare(b.date));
  for (const r of sorted) {
    const last = runs.at(-1);
    if (
      last &&
      last.rooms[0] === r.roomNumber &&
      last.price === r.price &&
      last.label === r.label &&
      eachDay(last.to, r.date).length === 1
    ) {
      last.to = r.date;
      last.ids.push(r.id);
    } else runs.push({ from: r.date, to: r.date, price: r.price, label: r.label, rooms: [r.roomNumber], ids: [r.id] });
  }
  const merged = new Map<string, RateGroup>();
  for (const run of runs) {
    const key = [run.from, run.to, run.price, run.label].join("|");
    const same = merged.get(key);
    if (same) {
      same.rooms.push(...run.rooms);
      same.ids.push(...run.ids);
    } else merged.set(key, run);
  }
  return [...merged.values()].sort((a, b) => a.from.localeCompare(b.from) || a.rooms[0].localeCompare(b.rooms[0]));
}
