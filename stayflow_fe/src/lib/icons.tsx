import {
  IconAirConditioning, IconArmchair, IconBarbell, IconBath, IconBed, IconBellRinging, IconBottle, IconBowlSpoon, IconBrandAirbnb, IconBrandBooking, IconBrandFacebook, IconBrandInstagram, IconBrandKakaoTalk, IconBrandLine, IconBrandMessenger, IconBrandTelegram, IconBrandWechat, IconMail, IconPhone,
  IconBrandTiktok, IconBrandWhatsapp, IconBrandX, IconBrandYoutube, IconBrush, IconBuildingArch, IconCalendar, IconCar, IconCheck, IconClipboardCheck, IconCoffee, IconDesk, IconDeviceCctv, IconDeviceTv,
  IconDoor, IconDroplet, IconElevator, IconEye, IconFence, IconFireExtinguisher, IconFirstAidKit, IconFridge, IconHanger, IconIroning, IconKey, IconLock, IconMessageCircle, IconMicrowave, IconMoon,
  IconMotorbike, IconMug, IconPaw, IconPlane, IconPlant2, IconPool, IconPropeller, IconRipple, IconSmoking, IconSpray, IconSun, IconTag, IconTool, IconToolsKitchen2, IconTrash, IconUser, IconUsers, IconWashMachine,
  IconWind, IconWindow, IconWifi, IconWorld, type Icon,
} from "@tabler/icons-react";

/** Tên icon lưu trong danh mục (cột icon) và hình tương ứng. Tên không có ở đây thì hiện hình thẻ. */
const icons: Record<string, { label: string; icon: Icon }> = {
  bed: { label: "Giường", icon: IconBed }, door: { label: "Cửa", icon: IconDoor }, bath: { label: "Bồn tắm", icon: IconBath }, shower: { label: "Vòi nước", icon: IconDroplet }, towel: { label: "Khăn", icon: IconRipple },
  kitchen: { label: "Bếp", icon: IconToolsKitchen2 }, view: { label: "Tầm nhìn", icon: IconEye }, window: { label: "Cửa sổ", icon: IconWindow }, balcony: { label: "Ban công", icon: IconFence }, calendar: { label: "Lịch", icon: IconCalendar },
  paw: { label: "Thú cưng", icon: IconPaw }, smoke: { label: "Hút thuốc", icon: IconSmoking }, wifi: { label: "Wi-Fi", icon: IconWifi }, ac: { label: "Máy lạnh", icon: IconAirConditioning }, fan: { label: "Quạt", icon: IconPropeller },
  wind: { label: "Gió, máy sấy", icon: IconWind }, bottle: { label: "Chai lọ", icon: IconBottle }, hanger: { label: "Móc áo", icon: IconHanger }, moon: { label: "Ban đêm", icon: IconMoon }, washer: { label: "Máy giặt", icon: IconWashMachine },
  iron: { label: "Bàn ủi", icon: IconIroning }, fridge: { label: "Tủ lạnh", icon: IconFridge }, microwave: { label: "Lò vi sóng", icon: IconMicrowave }, cup: { label: "Cốc", icon: IconMug }, bowl: { label: "Bát", icon: IconBowlSpoon },
  tv: { label: "Tivi", icon: IconDeviceTv }, desk: { label: "Bàn làm việc", icon: IconDesk }, alarm: { label: "Chuông báo", icon: IconBellRinging }, fire: { label: "Chữa cháy", icon: IconFireExtinguisher }, aid: { label: "Sơ cứu", icon: IconFirstAidKit },
  elevator: { label: "Thang máy", icon: IconElevator }, motorbike: { label: "Xe máy", icon: IconMotorbike }, car: { label: "Ô tô", icon: IconCar }, key: { label: "Chìa khóa", icon: IconKey }, plant: { label: "Cây xanh", icon: IconPlant2 },
  camera: { label: "Camera", icon: IconDeviceCctv }, sofa: { label: "Ghế ngồi", icon: IconArmchair }, sun: { label: "Nắng", icon: IconSun }, pool: { label: "Hồ bơi", icon: IconPool }, gym: { label: "Phòng tập", icon: IconBarbell },
  coffee: { label: "Cà phê", icon: IconCoffee }, building: { label: "Tòa nhà", icon: IconBuildingArch }, users: { label: "Nhiều người", icon: IconUsers }, check: { label: "Dấu đúng", icon: IconCheck }, user: { label: "Người", icon: IconUser },
  brush: { label: "Chổi", icon: IconBrush }, lock: { label: "Ổ khóa", icon: IconLock }, tool: { label: "Dụng cụ", icon: IconTool }, spray: { label: "Bình xịt", icon: IconSpray }, inspect: { label: "Kiểm tra", icon: IconClipboardCheck },
  plane: { label: "Máy bay", icon: IconPlane }, trash: { label: "Thùng rác", icon: IconTrash },
  booking: { label: "Booking.com", icon: IconBrandBooking }, airbnb: { label: "Airbnb", icon: IconBrandAirbnb }, agoda: { label: "Agoda", icon: IconWorld }, facebook: { label: "Facebook", icon: IconBrandFacebook },
  instagram: { label: "Instagram", icon: IconBrandInstagram }, tiktok: { label: "TikTok", icon: IconBrandTiktok }, zalo: { label: "Zalo", icon: IconMessageCircle }, youtube: { label: "YouTube", icon: IconBrandYoutube },
  whatsapp: { label: "WhatsApp", icon: IconBrandWhatsapp }, x: { label: "X", icon: IconBrandX }, web: { label: "Trang web", icon: IconWorld },
  phone: { label: "Điện thoại", icon: IconPhone }, mail: { label: "Email", icon: IconMail }, kakaotalk: { label: "KakaoTalk", icon: IconBrandKakaoTalk }, wechat: { label: "WeChat", icon: IconBrandWechat },
  line: { label: "LINE", icon: IconBrandLine }, telegram: { label: "Telegram", icon: IconBrandTelegram }, messenger: { label: "Messenger", icon: IconBrandMessenger },
};

export const brandIcons = ["booking", "airbnb", "agoda", "facebook", "instagram", "tiktok", "zalo", "youtube", "whatsapp", "x", "web", "phone", "mail", "kakaotalk", "wechat", "line", "telegram", "messenger"];
export const iconChoices = Object.entries(icons).map(([name, x]) => ({ name, label: x.label }));

export function LookupIcon({ name, className }: { name?: string; className?: string }) {
  const Shape = icons[name ?? ""]?.icon ?? IconTag;
  return <Shape aria-hidden className={className} />;
}
