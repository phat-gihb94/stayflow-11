import Link from "next/link";
import { refreshHandoverAction, removeAssetIssueAction, checkAssetsAction } from "@/app/ops-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AssetChecklist } from "@/components/asset-checklist";
import { Fold } from "@/components/fold";
import { Section } from "@/components/section";
import { isFreshCheck, ISSUE_KIND } from "@/lib/assets";
import { formatDateTime, today } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import type { BookingAssets } from "@/server/assets";

type Props = { booking: { id: number; version: number; checkOutDate: string; room: { roomNumber: string } }; assets: BookingAssets };
const link = "font-medium text-primary underline underline-offset-4";

/** Đối chiếu đồ đã giao với đồ còn trong phòng: món hỏng, mất thành khoản bồi thường và việc bảo trì. */
export function AssetCheckCard({ booking, assets }: Props) {
  const { items, status, checkedAt } = assets;
  const inHouse = status === "CHECKED_IN";
  if (items.length === 0) {
    if (!inHouse) return null;
    return (
      <Section title="Kiểm tra tài sản" description={assets.roomCount ? "Khách nhận phòng trước khi có danh sách tài sản. Lấy danh sách để đối chiếu lúc trả phòng." : undefined}>
        {assets.roomCount ? (
          <ActionForm action={refreshHandoverAction}>
            <input type="hidden" name="bookingId" value={booking.id} />
            <input type="hidden" name="version" value={booking.version} />
            <SubmitButton variant="outline">Lấy danh sách của phòng ({assets.roomCount} món)</SubmitButton>
          </ActionForm>
        ) : (
          <p className="text-sm">
            Phòng {booking.room.roomNumber} chưa có danh sách tài sản nên chưa đối chiếu được.{" "}
            <Link href={`/phong/tai-san?phong=${assets.roomId}`} className={link}>
              Lập danh sách
            </Link>
          </p>
        )}
      </Section>
    );
  }
  const issues = items.flatMap((a) => a.issues.map((i) => ({ ...i, name: a.name, room: a.room.roomNumber })));
  const rooms = new Set(items.map((a) => a.roomId));
  const fresh = isFreshCheck(checkedAt);
  const left = items.map((a) => ({ id: a.id, name: rooms.size > 1 ? `${a.name} (${a.room.roomNumber})` : a.name, note: a.note, price: a.price, quantity: a.quantity - a.issues.reduce((n, i) => n + i.quantity, 0) })).filter((a) => a.quantity > 0);
  // Mở sẵn khi tới ngày trả, hoặc khách vừa chuyển phòng mà phòng cũ chưa kiểm tra.
  const due = inHouse && !fresh && (booking.checkOutDate <= today() || items.some((a) => a.roomId !== assets.roomId));
  const state = !checkedAt ? "Chưa kiểm tra lần nào." : `Kiểm tra gần nhất ${formatDateTime(checkedAt)}, bởi ${assets.checkedBy}.${inHouse && !fresh ? " Đã quá 2 ngày nên cần xem lại lúc trả phòng." : ""}`;
  return (
    <Section
      title="Kiểm tra tài sản"
      description={
        <>
          {state}{" "}
          <Link href={`/dat-phong/${booking.id}/ban-giao`} className={link}>
            Xem biên bản bàn giao
          </Link>
        </>
      }
    >
      {issues.length > 0 && (
        <ul className="mb-3 divide-y border-b text-sm">
          {issues.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <strong>
                  {ISSUE_KIND[i.kind].vi} {i.quantity}
                </strong>{" "}
                {i.name}
                {rooms.size > 1 && ` (${i.room})`}
                <span className="block text-xs text-muted-foreground">
                  {[i.note, i.maintenance && (i.maintenance.status === "DONE" ? "đã sửa hoặc thay xong" : "đang chờ ở Bảo trì"), i.extra?.invoiceId && "tiền đã vào phiếu"].filter(Boolean).join(", ")}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                {i.extra ? formatVnd(i.extra.amount) : "Không thu tiền"}
                {!i.extra?.invoiceId && (
                  <ActionForm action={removeAssetIssueAction} confirmText={`Bỏ ghi ${i.name}? Khoản bồi thường và việc bảo trì chưa làm cũng bị bỏ.`}>
                    <input type="hidden" name="id" value={i.id} />
                    <SubmitButton variant="outline" size="sm">
                      Bỏ
                    </SubmitButton>
                  </ActionForm>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* Ghi xong thì gập lại, để thấy ngay mục Trả phòng bên dưới. */}
      <Fold key={checkedAt?.getTime()} defaultOpen={due} summary={<span className="text-sm font-medium text-primary">{checkedAt ? "Kiểm tra lại, ghi thêm món hỏng hoặc mất" : `Đối chiếu ${items.length} món đã giao`}</span>}>
        <ActionForm action={checkAssetsAction}>
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="version" value={booking.version} />
          <AssetChecklist key={booking.version} items={left} />
        </ActionForm>
      </Fold>
    </Section>
  );
}
