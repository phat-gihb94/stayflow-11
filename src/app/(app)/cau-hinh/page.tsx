import type { Metadata } from "next";
import { saveSettingsAction } from "@/app/actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { CodePrefixFields } from "@/components/code-prefix-fields";
import { IssuePlaces } from "@/components/issue-places";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { BANKS } from "@/lib/banks";
import { today } from "@/lib/dates";
import { requirePage } from "@/server/session";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Cấu hình" };

const NIGHTS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const price = (n: number | null) => n?.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") ?? "";

export default async function SettingsPage() {
  const actor = await requirePage("settings");
  const s = await getSettings(actor);
  const t = today();
  return (
    <>
      <PageHeader title="Cài đặt">Áp dụng cho phần tạo mới từ bây giờ. Hóa đơn đã lập không đổi.</PageHeader>
      <SettingsTabs actor={actor} active="cau-hinh" />
      {/* key: sau khi lưu, các ô hiển thị lại đúng giá trị đã lưu. */}
      <ActionForm key={s.version} action={saveSettingsAction} className="space-y-5">
        <input type="hidden" name="version" value={s.version} />
        <Section title="Cơ sở">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextField name="propertyName" label="Tên cơ sở" defaultValue={s.propertyName} required />
            <TextField name="propertyAddress" label="Địa chỉ" hint="In trên phiếu báo tiền." defaultValue={s.propertyAddress} />
            <TextField name="checkInTime" label="Giờ nhận phòng" hint="Kiểu 24 giờ, VD: 14:00." maxLength={5} defaultValue={s.checkInTime} required />
            <TextField name="checkOutTime" label="Giờ trả phòng" hint="Kiểu 24 giờ, VD: 12:00." maxLength={5} defaultValue={s.checkOutTime} required />
          </div>
        </Section>

        <Section title="Bên cho thuê" description="In trên hợp đồng, sổ doanh thu và cuối tin nhắn gửi khách. Ô nào để trống thì hợp đồng chừa dòng chấm để viết tay.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextField name="ownerName" label="Họ tên chủ cơ sở" autoComplete="off" defaultValue={s.ownerName} />
            <TextField name="contactPhone" label="Số điện thoại liên hệ" hint="Khách thấy số này trong tin nhắn." inputMode="tel" autoComplete="off" defaultValue={s.contactPhone} />
            <TextField name="ownerIdNumber" label="Số CCCD" hint="Chỉ in trên hợp đồng." autoComplete="off" defaultValue={s.ownerIdNumber} />
            <TextField name="ownerIdIssueDate" label="Ngày cấp CCCD" type="date" max={t} defaultValue={s.ownerIdIssueDate} />
            <TextField name="ownerIdIssuePlace" label="Nơi cấp CCCD" list="noi-cap" maxLength={150} autoComplete="off" defaultValue={s.ownerIdIssuePlace} />
            <IssuePlaces />
            <TextField name="taxCode" label="Mã số thuế" hint="In trên sổ doanh thu và tờ khai thuế." autoComplete="off" defaultValue={s.taxCode} />
            <TextField name="ownerAddress" label="Địa chỉ của chủ cơ sở" autoComplete="off" defaultValue={s.ownerAddress} className="sm:col-span-2" />
          </div>
        </Section>

        <Section title="Hướng dẫn đến nhà" description="Thêm vào tin nhắn hướng dẫn nhận phòng: đường đi, chỗ gửi xe, Wi-Fi. Khách Việt nhận bản tiếng Việt, khách nước ngoài nhận cả hai. Đừng ghi mã cửa ở đây.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextareaField name="arrivalGuideVi" label="Tiếng Việt" defaultValue={s.arrivalGuideVi} />
            <TextareaField name="arrivalGuideEn" label="Tiếng Anh" defaultValue={s.arrivalGuideEn} />
          </div>
        </Section>

        <Section title="Điều khoản riêng trong hợp đồng thuê" description="Thêm vào cuối phần điều khoản có sẵn, ví dụ giờ yên tĩnh, thú cưng, hút thuốc. Mỗi dòng một ý, hai bản nên có cùng số dòng.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextareaField name="contractTermsVi" label="Tiếng Việt" rows={5} defaultValue={s.contractTermsVi} />
            <TextareaField name="contractTermsEn" label="Tiếng Anh" rows={5} defaultValue={s.contractTermsEn} />
          </div>
        </Section>

        <Section title="Ký tự đầu của mã đặt phòng" description="Từ 2 đến 4 chữ cái không dấu cho mỗi nguồn khách, nhiều nguồn dùng chung một mã cũng được. Chỉ áp dụng cho booking tạo từ bây giờ, mã cũ giữ nguyên.">
          <CodePrefixFields values={s.codePrefixes} stamp={`${t.slice(2, 4)}${t.slice(5, 7)}`} />
        </Section>

        <Section title="Giá cuối tuần" description="Những đêm tính theo giá cuối tuần của phòng.">
          <fieldset>
            <legend className="sr-only">Các đêm cuối tuần</legend>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary/10">
                  <input type="checkbox" name="weekendDays" value={d} defaultChecked={s.weekendDays.includes(d)} className="accent-primary" />
                  {NIGHTS[d]}
                </label>
              ))}
            </div>
          </fieldset>
        </Section>

        <Section
          title="Tiền phòng tháng lẻ"
          description="Dùng cho tháng khách dài hạn nhận hoặc trả phòng. Ở nhiều đêm hơn bậc cuối thì tính đủ 100%."
        >
          <div className="space-y-2">
            {s.oddMonthTiers.map((t, i) => (
              <div key={i} className="grid max-w-md grid-cols-2 gap-4">
                <TextField name={`oddMonthTiers.${i}.maxNights`} label={`Bậc ${i + 1}: đến hết đêm thứ`} type="number" inputMode="numeric" defaultValue={t.maxNights} required />
                <TextField name={`oddMonthTiers.${i}.percent`} label="Tính (%)" type="number" inputMode="numeric" defaultValue={t.percent} required />
              </div>
            ))}
          </div>
        </Section>

        <Section title="Điện nước" description="Chỉ tính cho khách dài hạn. Giá điện thu của khách không được cao hơn giá trên hóa đơn điện.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextField name="electricUnitPrice" label="Giá điện (₫/kWh)" inputMode="numeric" defaultValue={price(s.electricUnitPrice)} hint="Để trống nếu chưa có. Cần nhập trước lần chốt đầu tiên." />
            <TextField name="waterUnitPrice" label="Giá nước (₫/m³)" inputMode="numeric" defaultValue={price(s.waterUnitPrice)} hint="Để trống nếu chưa có." />
          </div>
        </Section>

        <Section title="Tài khoản nhận tiền" description="Dùng để tạo mã VietQR trên phiếu báo tiền. Kiểm tra kỹ trước khi lưu.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
            <SelectField name="bankBin" label="Ngân hàng" defaultValue={s.bankBin}>
              <option value="">Chưa chọn</option>
              {Object.entries(BANKS).map(([bin, name]) => (
                <option key={bin} value={bin}>
                  {name}
                </option>
              ))}
            </SelectField>
            <TextField name="bankAccountNo" label="Số tài khoản" inputMode="numeric" autoComplete="off" defaultValue={s.bankAccountNo} />
            <TextField name="bankAccountName" label="Tên chủ tài khoản" autoComplete="off" defaultValue={s.bankAccountName} />
          </div>
        </Section>

        <Section title="Cảnh báo ngưỡng thuế" description="Doanh thu cả năm từ mức này trở xuống thì không phải nộp thuế GTGT và TNCN. App cảnh báo khi gần tới, và dùng mức này ở Báo cáo, mục Tờ khai thuế. Chỉ đổi khi luật đổi.">
          <MoneyField name="taxThreshold" label="Ngưỡng doanh thu cả năm (₫)" defaultValue={price(s.taxThreshold)} className="max-w-xs" required />
        </Section>

        <Section title="Nhắc khách gia hạn tạm trú" description="Số ngày trước khi hết hạn. Khách nước ngoài gia hạn thường mất khoảng 5 ngày làm việc. Quá hạn thì app nhắc mỗi ngày.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
            {["Lần 1: đưa vào việc cần làm", "Lần 2: màu cam, lên cao hơn", "Lần 3: màu đỏ, lên đầu"].map((label, i) => (
              <TextField key={i} name={`permitRemindDays.${i}`} label={label} type="number" min={1} max={90} inputMode="numeric" defaultValue={s.permitRemindDays[i]} required />
            ))}
          </div>
        </Section>

        <Section title="Ảnh giấy tờ của khách và người đến thăm" description="Thông tin khách lưu trú phải giữ ít nhất 36 tháng. Hỏi công an phường trước khi đặt thấp hơn.">
          <TextField
            name="idPhotoRetentionMonths"
            label="Nhắc xóa sau khi khách đi (tháng)"
            type="number"
            inputMode="numeric"
            defaultValue={s.idPhotoRetentionMonths}
            className="max-w-xs"
            required
          />
        </Section>
        <SubmitButton className="w-full sm:w-auto">Lưu cấu hình</SubmitButton>
      </ActionForm>
    </>
  );
}
