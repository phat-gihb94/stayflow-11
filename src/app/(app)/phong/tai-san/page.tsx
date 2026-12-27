import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { copyRoomAssetsAction, saveRoomAssetsAction } from "@/app/ops-actions";
import { ActionForm, CheckField, SubmitButton } from "@/components/action-form";
import { AssetRows, type AssetRow } from "@/components/asset-rows";
import { PageHeader } from "@/components/page-header";
import { RoomTabs } from "@/components/room-tabs";
import { Section } from "@/components/section";
import { Chips } from "@/components/tabs";
import { Warn } from "@/components/warn";
import { formatAmount } from "@/lib/money";
import { assetCounts, getRoomAssets } from "@/server/assets";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Tài sản trong phòng" };

export default async function AssetsPage({ searchParams }: { searchParams: Promise<{ phong?: string }> }) {
  const actor = await requirePage("operate");
  const { phong } = await searchParams;
  const rooms = await assetCounts(actor);
  const page = await getRoomAssets(actor, Number(phong ?? rooms[0]?.id));
  if (!page) notFound();
  const { room, assets } = page;
  const rows = assets.map(
    (a): AssetRow => ({
      id: a.id,
      name: a.name,
      nameEn: a.nameEn,
      quantity: String(a.quantity),
      condition: a.condition,
      price: a.price ? formatAmount(a.price) : "",
      note: a.note,
      status: [a.damaged > 0 && `${a.damaged} cái đang hỏng`, a.lost > 0 && `${a.lost} cái đang thiếu`].filter(Boolean).join(", ") || undefined,
    }),
  );
  const noPrice = assets.filter((a) => a.price === 0).length;
  const others = rooms.filter((r) => r.id !== room.id);
  return (
    <>
      <PageHeader title="Phòng và giá">Đồ đạc trong từng phòng. App lấy danh sách này để in biên bản bàn giao lúc khách nhận phòng và tính tiền đền lúc trả phòng.</PageHeader>
      <RoomTabs active="tai-san" />
      <Chips
        label="Chọn phòng"
        items={rooms.map((r) => ({ href: `/phong/tai-san?phong=${r.id}`, label: r.count ? `${r.roomNumber} · ${r.count} món` : `${r.roomNumber} · chưa có`, active: r.id === room.id }))}
      />
      <div className="space-y-5">
        <Section title={`Tài sản phòng ${room.roomNumber} (${assets.length})`} description="Khách đang ở giữ danh sách đã chốt lúc nhận phòng, sửa ở đây chỉ áp dụng cho lượt khách sau.">
          {noPrice > 0 && <Warn>{noPrice} món chưa đặt giá đền. Khi khách làm hỏng, bạn sẽ phải tự nhập số tiền.</Warn>}
          <ActionForm key={room.id} action={saveRoomAssetsAction}>
            <input type="hidden" name="roomId" value={room.id} />
            <input type="hidden" name="version" value={room.version} />
            <AssetRows key={room.version} initial={rows} />
            <SubmitButton>Lưu danh sách</SubmitButton>
          </ActionForm>
        </Section>
        {assets.length > 0 && others.length > 0 && (
          <Section title={`Chép danh sách ${room.roomNumber} sang phòng khác`} description="Chỉ thêm những món phòng đó chưa có, không xóa món nào. Ghi chú riêng của từng món không chép theo.">
            <ActionForm key={room.id} action={copyRoomAssetsAction} resetOnSuccess>
              <input type="hidden" name="fromId" value={room.id} />
              <div className="flex flex-wrap gap-x-6">
                {others.map((r) => (
                  <CheckField key={r.id} name="toIds" value={r.id} label={`${r.roomNumber}, ${r.count ? `đã có ${r.count} món` : "chưa có"}`} />
                ))}
              </div>
              <CheckField name="update" label="Món trùng tên thì lấy số lượng và giá đền của danh sách này" className="mt-1 mb-2 border-t pt-1" />
              <SubmitButton variant="outline">Chép sang các phòng đã chọn</SubmitButton>
            </ActionForm>
          </Section>
        )}
      </div>
    </>
  );
}
