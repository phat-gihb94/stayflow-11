import sharp from "sharp";
import { afterAll, expect, it, vi } from "vitest";
import { closeReader, readPapers } from "@/server/read-papers";

const opened = vi.hoisted(() => ({ count: 0 }));
// Giống thư viện thật khi thiếu file: chỉ gọi errorHandler, còn createWorker thì không bao giờ xong.
vi.mock("tesseract.js", () => ({
  OEM: { LSTM_ONLY: 1 },
  PSM: { SINGLE_BLOCK: "6" },
  createWorker: (_lang: string, _oem: number, options: { errorHandler: (e: unknown) => void }) => {
    if (++opened.count === 1) {
      setTimeout(() => options.errorHandler("Cannot find module"), 10);
      return new Promise(() => {});
    }
    return Promise.resolve({ setParameters: async () => {}, recognize: async () => ({ data: { text: "" } }), terminate: async () => {} });
  },
}));
afterAll(closeReader);

it("bộ đọc hỏng thì báo lỗi ngay, và lần sau vẫn đọc lại được", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const photo = await sharp({ create: { width: 400, height: 300, channels: 3, background: "white" } }).jpeg().toBuffer();
  await expect(readPapers([photo])).rejects.toThrow("Bộ đọc ảnh gặp lỗi");
  expect(await readPapers([photo])).toBeNull();
  expect(opened.count).toBe(2);
  quiet.mockRestore();
}, 20_000);
