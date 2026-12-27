import { Tabs } from "@/components/tabs";

export const RoomTabs = ({ active }: { active: "phong" | "gia" | "dich-vu" }) => (
  <Tabs
    label="Phòng và giá"
    items={[
      { href: "/phong", label: "Các phòng", active: active === "phong" },
      { href: "/phong/gia", label: "Giá lễ, cao điểm", active: active === "gia" },
      { href: "/phong/dich-vu", label: "Dịch vụ", active: active === "dich-vu" },
    ]}
  />
);
