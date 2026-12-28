import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export const PAGE_SIZES = [10, 20, 50, 100];

/**
 * Bộ lọc của một danh sách, lưu trên đường dẫn để tải lại trang hay gửi link vẫn còn. Đổi bộ lọc thì quay về trang 1.
 * Màn có nhiều danh sách thì mỗi danh sách một prefix. Đừng gọi set hai lần liền nhau: gộp vào một lần.
 */
export function useFilters(prefix = "") {
  const [params, setParams] = useSearchParams();
  const set = useCallback((patch: Record<string, string>) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (!("page" in patch)) next.delete(prefix + "page");
    for (const [k, v] of Object.entries(patch)) if (v) next.set(prefix + k, v); else next.delete(prefix + k);
    return next;
  }, { replace: true }), [setParams, prefix]);
  const search = useCallback((v: string) => set({ search: v }), [set]);
  const get = (k: string) => params.get(prefix + k) ?? "";
  const page = Math.max(1, Math.floor(Number(get("page"))) || 1);
  const limit = PAGE_SIZES.includes(Number(get("limit"))) ? Number(get("limit")) : PAGE_SIZES[0];
  /** Gửi thẳng cho API: useApi(url, { ...f.list, status }). */
  return { get, set, search, page, limit, list: { search: get("search"), page, limit } };
}
export type Filters = ReturnType<typeof useFilters>;
