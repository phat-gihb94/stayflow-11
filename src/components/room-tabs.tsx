import { Tabs } from "@/components/tabs";

export const RoomTabs = ({ active }: { active: "phong" | "tai-san" | "gia" | "dich-vu" }) => (
  <Tabs
    label="Phòng và giá"
    items={[
      { href: "/phong", label: "Các phòng", active: active === "phong" },
      { href: "/phong/tai-san", label: "Tài sản", active: active === "tai-san" },
      { href: "/phong/gia", label: "Giá lễ, cao điểm", active: active === "gia" },
      { href: "/phong/dich-vu", label: "Dịch vụ", active: active === "dich-vu" },
    ]}
  />
);
