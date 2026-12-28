import { Loaded } from "@/components/page";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { date, shortDate, today, weekdayName } from "@/lib/format";
import { Blank, Heading, Letterhead, PrintPage, Table, Title } from "@/print/kit";
import type { Room } from "@/types";

const Tick = () => <span className="inline-block size-4 rounded-[2px] border-[1.5px] border-[#14201c] align-middle" />;
const tasks = ["Ga, gối", "Khăn", "Nhà tắm", "Bếp", "Sàn, rác", "Thêm đồ"];

export default function CleaningPrint() {
  const query = useApi<Room[]>("/rooms");
  const { roomTag } = useCatalog();
  const day = today();
  const info = (r: Room) => {
    const arriving = r.next_arrival?.check_in === day, leaving = r.stay && r.stay.check_out <= day;
    const rank = r.state === "MAINTENANCE" ? 9 : r.state === "DIRTY" ? (arriving ? 0 : 1) : leaving ? (arriving ? 2 : 3) : arriving ? 4 : r.state === "OCCUPIED" ? 5 : 6;
    const tag = roomTag({ ...r, reserved: false }); // người dọn cần biết phòng sạch hay chưa, khách sắp đến có dòng riêng
    const why = r.state === "MAINTENANCE" ? r.block_reason : tag.note;
    const text = [leaving && r.state === "OCCUPIED" ? "Khách trả hôm nay" : r.state === "OCCUPIED" ? `${tag.label}, trả ${shortDate(r.stay!.check_out)}` : `${tag.label}${why ? `: ${why}` : ""}`];
    if (tag.extra) text.push(`${tag.extra.label}${tag.note ? `: ${tag.note}` : ""}`);
    if (arriving) text.push("Khách mới đến hôm nay");
    return { r, rank, text };
  };
  return (
    <PrintPage title={`Danh sách dọn phòng ${date(day)}`} foot={`Dọn phòng ${date(day)}`} back="/manage/housekeeping">
      <Loaded query={query}>{(rooms) => {
        const list = rooms.map(info).sort((a, b) => a.rank - b.rank || a.r.room_number.localeCompare(b.r.room_number));
        const table = (items: typeof list, empty: string) => <Table lined minWidth="620px" empty={empty} cols={[{ vi: "Phòng", w: "9%" }, { vi: "Tình trạng" }, ...tasks.map((vi) => ({ vi, center: true, w: "8%" })), { vi: "Người, giờ xong", w: "15%" }]}
          rows={items.map(({ r, text }) => [<b className="text-[17px]">{r.room_number}</b>, <span className="block text-xs leading-snug"><b className="font-semibold">{text[0]}</b>{text.slice(1).map((t) => <span key={t} className="block font-bold text-[#17483a]">{t}</span>)}{r.notes && <span className="block text-[#55645e]">{r.notes}</span>}</span>, ...tasks.map((t) => <Tick key={t} />), ""])} />;
        const work = list.filter((x) => x.rank < 5), rest = list.filter((x) => x.rank >= 5);
        return <>
          <Letterhead meta={[["Ngày", `${weekdayName(day)} ${date(day)}`], ["Phòng cần làm", `${work.length} / ${rooms.length}`]]} />
          <Title vi="Danh sách dọn phòng" sub="Làm lần lượt từ trên xuống. Xong mục nào thì đánh dấu vào ô đó." />
          <Heading vi="Cần làm hôm nay" />{table(work, "Hôm nay không có phòng nào phải dọn.")}
          {rest.length > 0 && <><Heading vi="Các phòng còn lại, dọn khi khách yêu cầu" />{table(rest, "")}</>}
          <section className="keep"><Heading vi="Khu vực chung" /><ul className="grid grid-cols-2 gap-y-2 @lg:grid-cols-4">{["Sảnh, lối vào", "Cầu thang", "Hành lang", "Đổ rác"].map((x) => <li key={x} className="flex items-center gap-2"><Tick />{x}</li>)}</ul></section>
          <section className="keep"><Heading vi="Hư hỏng, đồ khách để quên, đồ cần mua" />{[0, 1].map((i) => <p key={i} className="mt-2"><Blank w="100%" /></p>)}</section>
          <p className="keep mt-5 flex flex-wrap justify-between gap-3"><span>Người dọn phòng: <Blank w="50mm" /></span><span>Người kiểm tra: <Blank w="50mm" /></span></p>
        </>;
      }}</Loaded>
    </PrintPage>
  );
}
