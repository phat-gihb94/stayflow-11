"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { markManyDeclaredAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { PORTAL_URL } from "@/lib/portal";

export const EXPORT_FORM = "xuat-cong";
const MENU = {
  "viet-nam": "QL TBLT cho công dân Việt Nam, Quản lý người VN đang lưu trú",
  "nuoc-ngoai": "QLTT KBTT cho NNN, Quản lý NNN đang tạm trú",
};

/** Ba bước khai báo bằng file. Ô chọn khách và lý do cư trú nằm trong từng thẻ khách bên dưới. */
export function PortalExport({ kind }: { kind: "nuoc-ngoai" | "viet-nam" }) {
  const [error, setError] = useState("");
  const download = (form: HTMLFormElement) => {
    const query = new URLSearchParams({ loai: kind, mau: "cong" });
    const data = new FormData(form);
    const ids = data.getAll("id").map(String);
    if (ids.length === 0) return setError("Chưa chọn khách nào. Hãy tick vào khách cần khai báo ở bên dưới.");
    for (const id of ids) {
      query.append("id", id);
      if (kind !== "viet-nam") continue;
      const reason = String(data.get(`ly-do-${id}`) ?? "");
      if (!reason) {
        (form.elements.namedItem(`ly-do-${id}`) as HTMLSelectElement | null)?.focus();
        return setError("Còn khách chưa chọn lý do cư trú.");
      }
      query.set(`ly-do-${id}`, reason);
    }
    setError("");
    window.location.assign(`/api/khai-bao?${query}`);
  };
  return (
    <section aria-labelledby="xuat-cong-ten" onSubmitCapture={() => setError("")} className="mb-5 rounded-xl border bg-card p-4">
      <h2 id="xuat-cong-ten" className="font-semibold">
        Khai báo nhanh bằng file
      </h2>
      <ActionForm id={EXPORT_FORM} action={markManyDeclaredAction} confirmText="Cổng đã báo tải file lên thành công? Các khách đang chọn sẽ được đánh dấu là đã khai báo.">
        <ol className="mt-3 grid gap-4 text-sm lg:grid-cols-3">
          <li>
            <p className="mb-2">1. Chọn khách ở danh sách bên dưới rồi tải file đúng mẫu của Bộ Công an.</p>
            <Button type="button" onClick={(e) => download(e.currentTarget.form!)}>
              <Download className="size-4" aria-hidden />
              Tải file cho cổng
            </Button>
          </li>
          <li>
            <p>
              2. Đăng nhập{" "}
              <a href={PORTAL_URL} target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-4">
                cổng của Bộ Công an
              </a>
              , mở {MENU[kind]}, bấm Tải file lên và chọn file vừa tải.
            </p>
          </li>
          <li>
            <p className="mb-2">3. Cổng báo thành công thì đánh dấu ở đây.</p>
            <SubmitButton variant="outline">Đánh dấu đã khai báo</SubmitButton>
          </li>
        </ol>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
            {error}
          </p>
        )}
      </ActionForm>
    </section>
  );
}
