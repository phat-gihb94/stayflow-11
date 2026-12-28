import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/services/api";

/** Đọc dữ liệu. Khóa cache chính là đường dẫn và tham số. */
export function useApi<T>(url: string | null, params?: Record<string, unknown>) {
  return useQuery({ queryKey: [url, params], queryFn: () => api.get<T>(url!, params), enabled: url !== null, placeholderData: keepPreviousData });
}

/**
 * Thao tác một chạm (đã dọn, mở khóa, tải file...). Xong thì làm mới mọi dữ liệu:
 * một lần trả phòng thay đổi sơ đồ, hóa đơn, tổng quan cùng lúc nên không liệt kê từng khóa cache.
 */
export function useAction(done?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      if (done) toast.success(done);
      return client.invalidateQueries();
    },
    onError: (e) => toast.error(e.message),
  });
}
