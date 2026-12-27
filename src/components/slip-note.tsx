import Link from "next/link";
import { Warn } from "@/components/warn";

/** Nhắc phần chưa soạn nên không có trên phiếu. */
export function MissingNote({ missing, settings }: { missing: string[]; settings: boolean }) {
  if (!missing.length) return null;
  return (
    <div className="max-w-2xl print:hidden">
      <Warn>
        Phiếu chưa có {missing.join(", ")} vì trong Cài đặt đang để trống.{" "}
        {settings && (
          <Link href={missing.some((m) => m === "chính sách hủy" || m === "nội quy") ? "/cau-hinh/phieu" : "/cau-hinh"} className="font-semibold underline underline-offset-4">
            Bổ sung
          </Link>
        )}
      </Warn>
    </div>
  );
}
