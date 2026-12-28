import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import type { Field } from "@/components/fields";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useApi } from "@/features/useApi";
import { dateTime } from "@/lib/format";
import { api } from "@/services/api";
import type { InvoiceDetail, InvoiceEmail } from "@/types";

const names = new Intl.DisplayNames(["vi"], { type: "language" });
/** "ko" → "Tiếng Hàn" */
export const langName = (code: string) => names.of(code) ?? code;

interface Input { to: string; lang?: string; save?: boolean }

export function sendInvoice(id: number, input: Input) {
  toast.promise(api.post(`/invoices/${id}/email`, input), { loading: "Đang gửi hóa đơn…", success: "Đã gửi hóa đơn qua email.", error: (e: Error) => `${e.message} Khoản thu vẫn được ghi. Bấm Gửi email để thử lại.` });
}

/** Báo khi máy chủ đang ở chế độ thử, để không tưởng nhầm là khách đã nhận. */
export const EmailNote = ({ info }: { info?: InvoiceEmail }) => (info?.test_to ? <>Đang ở chế độ thử: thư chỉ tới {info.test_to}, khách chưa nhận được.</> : null);

interface Letter { url: string; title: string; done: string; description: ReactNode; /** Lời của ô chọn thứ tiếng khi thư không kèm PDF. */ lang?: [string, string] }

/** Form gửi chứng từ cho khách: địa chỉ, thứ tiếng, lưu email. Dùng chung cho hóa đơn và quyết toán. */
function useEmailForm(url: string | null) {
  const info = useApi<InvoiceEmail>(url).data;
  const openForm = useForm();
  const { can } = useAuth();
  const address: Field = { name: "to", label: "Email của khách", type: "email", required: !info?.masked, placeholder: info?.masked ? info.to : "ten@example.com", hint: info?.masked ? "Để trống thì gửi tới email trong hồ sơ khách." : undefined };
  const open = (x: Letter) => {
    if (!info) return;
    if (!info.enabled) return void toast.error(<>Máy chủ chưa cấu hình email. {can("settings:manage") ? <>Xem hướng dẫn ở <Link className="underline" to="/manage/settings">Cấu hình</Link>.</> : "Hãy nhờ quản lý cấu hình."}</>);
    openForm({
      title: x.title, action: "Gửi", done: x.done,
      description: <>{x.description}{info.emailed_at && ` Lần gửi gần nhất: ${dateTime(info.emailed_at)}.`}{info.test_to && <span className="mt-2 block rounded-md bg-[var(--st-dirty-bg)] p-3 text-foreground"><EmailNote info={info} /></span>}</>,
      initial: { to: info.masked ? "" : info.to, lang: info.lang, save: info.can_save && !info.to },
      fields: [address, { name: "lang", label: x.lang?.[0] ?? "Thư và file PDF viết bằng", type: "select", options: info.langs.map((l) => ({ value: l, label: langName(l) })), hint: x.lang?.[1] ?? "Đã chọn sẵn theo khách. File PDF viết cùng thứ tiếng." },
        ...(info.can_save ? [{ name: "save", label: "Lưu email này vào hồ sơ khách", type: "checkbox" as const, show: (v: { to?: string }) => Boolean(v.to) && v.to !== info.to }] : [])],
      submit: (v) => api.post(x.url, { ...v, to: String(v.to ?? "").trim() }),
    });
  };
  return { info, address, open };
}

/** Gửi hóa đơn qua email: nút riêng ở trang hóa đơn và ô chọn trong form thu tiền. */
export function useInvoiceEmail(id?: string) {
  const { info, address, open } = useEmailForm(id ? `/invoices/${id}/email` : null);
  /** Khách chưa có email thì địa chỉ vừa nhập được lưu luôn vào hồ sơ. */
  const input = ({ to }: Input): Input => ({ to: to.trim(), save: Boolean(info?.can_save && !info.to) });
  return {
    info, on: Boolean(info?.enabled), address, input,
    open: (i: InvoiceDetail) => open({ url: `/invoices/${i.id}/email`, title: `Gửi hóa đơn ${i.number}`, done: "Đã gửi hóa đơn qua email.",
      description: `Khách nhận thư ghi các khoản, số tiền ${i.total > i.paid ? (i.qr ? "còn phải trả kèm mã QR" : "còn phải trả và cách trả tiền") : "đã trả đủ"} và file PDF.` }),
  };
}

/** Gửi phiếu xác nhận đặt phòng. */
export function useConfirmEmail(id: number) {
  const url = `/bookings/${id}/confirmation/email`;
  const { open } = useEmailForm(url);
  return (code: string) => open({ url, title: `Gửi phiếu xác nhận ${code}`, done: "Đã gửi phiếu xác nhận qua email.", description: "Khách nhận thư có đủ nội dung của phiếu, kèm logo và ảnh bìa.", lang: ["Thư viết bằng", "Đã chọn sẵn theo khách. Thư tiếng Anh có thêm bản tiếng Việt bên dưới."] });
}

/** Gửi quyết toán trả phòng. id trống khi khách chưa trả phòng hoặc người dùng không có quyền. */
export function useSettlementEmail(id?: number) {
  const url = id ? `/bookings/${id}/settlement-email` : null;
  const { open } = useEmailForm(url);
  return (code: string) => url && open({ url, title: `Gửi quyết toán ${code}`, done: "Đã gửi quyết toán qua email.", description: "Khách nhận thư ghi toàn bộ các khoản, tiền đã trả, tiền cọc, số còn phải trả hoặc được hoàn, và file PDF." });
}
