import { IconFileSpreadsheet } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/features/useApi";
import { api } from "@/services/api";

/** Nút tải file Excel. params là điều kiện đang lọc trên màn hình; quyền do máy chủ kiểm tra. */
export function ExportButton({ url, params }: { url: string; params?: Record<string, unknown> }) {
  const download = useAction();
  return <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate(() => api.download(url, params))}><IconFileSpreadsheet />Xuất Excel</Button>;
}
