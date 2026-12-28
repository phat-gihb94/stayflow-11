export interface Notice { name: string; phone: string; keep_months: number }

/** Lời thông báo về dữ liệu cá nhân, dùng cho tờ thông báo và phiếu nhận phòng. */
export const privacyVi = (p: Notice) => [
  `${p.name} lưu họ tên, ngày sinh, quốc tịch, số và ảnh giấy tờ, cách liên hệ của bạn để khai báo lưu trú với công an, lập hợp đồng và thu tiền.`,
  "Người đến thăm cũng được ghi tên, số giấy tờ, giờ vào và giờ ra để bảo đảm an ninh cho tòa nhà.",
  "Chúng tôi chỉ cung cấp dữ liệu này cho cơ quan nhà nước khi pháp luật yêu cầu. Không bán, không dùng để quảng cáo.",
  `Ảnh giấy tờ được xóa sau ${p.keep_months} tháng kể từ khi bạn trả phòng. Sổ lưu trú và chứng từ thu tiền giữ theo thời hạn luật định.`,
  `Bạn có quyền xem, sửa, ngừng cho dùng hoặc yêu cầu xóa dữ liệu của mình. Hãy báo với quản lý${p.phone && `, điện thoại ${p.phone}`}.`,
];
export const privacyEn = (p: Notice) => [
  `${p.name} keeps your name, date of birth, nationality, ID number, photos of your ID and contact details to register your stay with the police, prepare the contract and collect payment.`,
  "For the security of the building we also record the name, ID number, arrival and departure time of visitors.",
  "We share this data only with state authorities when the law requires it. We do not sell it or use it for advertising.",
  `ID photos are deleted ${p.keep_months} months after you check out. Residence and payment records are kept for the period set by law.`,
  `You may ask to see, correct, stop the use of or delete your data. Please tell the manager${p.phone && `, phone ${p.phone}`}.`,
];
