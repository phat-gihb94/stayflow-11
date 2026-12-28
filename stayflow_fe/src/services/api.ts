import axios, { type AxiosRequestConfig } from "axios";

// X-StayFlow bắt buộc với mọi thao tác ghi: trang web khác không gửi được header này (chống CSRF).
const http = axios.create({ baseURL: "/api/v1", withCredentials: true, headers: { "X-StayFlow": "1" } });

export class ApiError extends Error {
  code: string;
  status: number;
  fields: Record<string, string>;
  constructor(message: string, code = "NETWORK", status = 0, fields: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

let onSessionEnd = () => {};
export const setSessionEndHandler = (fn: () => void) => { onSessionEnd = fn; };

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    return (await http.request<{ data: T }>(config)).data.data;
  } catch (e) {
    if (!axios.isAxiosError(e) || !e.response) throw new ApiError("Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
    const body = (e.response.data ?? {}) as { code?: string; message?: string; fields?: Record<string, string> };
    if (body.code === "UNAUTHORIZED") onSessionEnd();
    throw new ApiError(body.message ?? "Máy chủ đang bận. Hãy thử lại.", body.code ?? "INTERNAL", e.response.status, body.fields);
  }
}

export const api = {
  get: <T>(url: string, params?: Record<string, unknown>) => request<T>({ url, params }),
  post: <T = unknown>(url: string, data: unknown = {}) => request<T>({ url, method: "POST", data }),
  put: <T = unknown>(url: string, data: unknown = {}) => request<T>({ url, method: "PUT", data }),
  del: (url: string) => request<unknown>({ url, method: "DELETE" }),
  upload: (url: string, file: File, kind = "", onProgress?: (percent: number) => void) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return request<unknown>({ url, method: "POST", data: form, onUploadProgress: (e) => onProgress?.(Math.round((e.progress ?? 0) * 100)) });
  },
  // Tải file qua XHR (không mở thẳng link) để lỗi hiện được bằng tiếng Việt.
  async download(url: string, params?: Record<string, unknown>) {
    let res;
    try {
      res = await http.get<Blob>(url, { params, responseType: "blob" });
    } catch (e) {
      if (axios.isAxiosError(e) && e.response) {
        const body = JSON.parse(await (e.response.data as Blob).text()) as { message: string; code: string };
        throw new ApiError(body.message, body.code, e.response.status);
      }
      throw new ApiError("Không tải được file. Hãy kiểm tra mạng rồi thử lại.");
    }
    const name = /filename="?([^";]+)/.exec(String(res.headers["content-disposition"]))?.[1] ?? "stayflow";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(res.data);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  },
};
