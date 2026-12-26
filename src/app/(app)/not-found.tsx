import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-lg font-semibold">Không tìm thấy mục này</h1>
      <p className="mt-1 text-sm text-muted-foreground">Mục có thể đã bị xóa hoặc đường dẫn bị sai.</p>
      <Link href="/" className="mt-4 inline-block text-sm font-medium text-primary underline underline-offset-4">
        Về Tổng quan
      </Link>
    </div>
  );
}
