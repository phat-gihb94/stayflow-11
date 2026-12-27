import { Tabs } from "@/components/tabs";
import { can, type Actor } from "@/lib/permissions";
import { pendingCounts } from "@/server/declarations";
import { careCounts } from "@/server/maintenance";

/** Các tab của từng mục lớn trong menu. Mỗi tab vẫn là một địa chỉ riêng nên đường dẫn cũ còn dùng được. */
type Props<K extends string> = { active: K };
type Tab = readonly [key: string, label: string, href: string, count?: number];
const show = (label: string, tabs: readonly Tab[], active: string) => (
  <Tabs label={label} items={tabs.map(([key, name, href, count]) => ({ href, label: name, active: key === active, count }))} />
);

export const GuestTabs = ({ active }: Props<"dang-o" | "tham" | "lich-su" | "du-lieu">) =>
  show(
    "Khách",
    [
      ["dang-o", "Khách đang ở", "/khach"],
      ["tham", "Người đến thăm", "/khach/tham"],
      ["lich-su", "Lịch sử khách", "/khach/lich-su"],
      ["du-lieu", "Yêu cầu dữ liệu", "/khach/du-lieu"],
    ],
    active,
  );

export async function DeclareTabs({ actor, active }: Props<"khai-bao" | "tam-tru"> & { actor: Actor }) {
  const { foreign, vietnamese } = await pendingCounts(actor);
  return show(
    "Khai báo và tạm trú",
    [
      ["khai-bao", "Khai báo", "/khai-bao", foreign + vietnamese],
      ["tam-tru", "Hạn tạm trú", "/khach/tam-tru"],
    ],
    active,
  );
}

export async function CareTabs({ actor, active }: Props<"don-phong" | "bao-tri" | "do-that-lac"> & { actor: Actor }) {
  const { dirty, jobs, lost } = await careCounts(actor);
  return show(
    "Dọn phòng và bảo trì",
    [
      ["don-phong", "Dọn phòng", "/don-phong", dirty],
      ["bao-tri", "Bảo trì", "/bao-tri", jobs],
      ["do-that-lac", "Đồ thất lạc", "/bao-tri?xem=do-that-lac", lost],
    ],
    active,
  );
}

export const MoneyTabs = ({ active }: Props<"thu-tien" | "chi-phi">) =>
  show(
    "Thu chi",
    [
      ["thu-tien", "Thu tiền", "/thu-tien"],
      ["chi-phi", "Chi phí", "/chi-phi"],
    ],
    active,
  );

export const ReportTabs = ({ actor, active, month, year }: Props<"thang" | "nam" | "thue"> & { actor: Actor; month: string; year: number }) =>
  show(
    "Báo cáo",
    [
      ["thang", "Theo tháng", `/bao-cao?thang=${month}`],
      ["nam", "Theo năm", `/bao-cao?nam=${year}`],
      ...(can(actor, "operate") ? ([["thue", "Tờ khai thuế", "/bao-cao/to-khai-thue"]] as const) : []),
    ],
    active,
  );

export function SettingsTabs({ actor, active }: Props<"cau-hinh" | "phieu" | "tai-khoan" | "sao-luu" | "nhat-ky"> & { actor: Actor }) {
  const tabs = [
    ["cau-hinh", "Cấu hình", "/cau-hinh", "settings"],
    ["phieu", "Phiếu và email", "/cau-hinh/phieu", "settings"],
    ["tai-khoan", "Tài khoản", "/tai-khoan", "users"],
    ["sao-luu", "Sao lưu", "/sao-luu", "backup"],
    ["nhat-ky", "Nhật ký", "/nhat-ky", "audit"],
  ] as const;
  return show("Cài đặt", tabs.filter((t) => can(actor, t[3])).map(([k, l, h]) => [k, l, h] as const), active);
}
