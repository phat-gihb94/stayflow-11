import type { Worker } from "tesseract.js";
import coreUrl from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url";
import workerUrl from "tesseract.js/dist/worker.min.js?url";
import { today } from "@/lib/format";
import { certain, findMrz, fromPassport, type Merged, mergeReads, mrzScore, type PassportReading, type Read } from "@/lib/mrz";

/**
 * Đọc hai dòng mã ở cuối trang hộ chiếu ngay trên trình duyệt, ảnh không gửi đi đâu.
 * Bộ đọc nặng khoảng 5 MB nên file này chỉ được tải khi có ảnh cần đọc.
 */
const OPEN_MS = 60_000, READ_MS = 20_000, IDLE_MS = 120_000;

let opening: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Bộ đọc có lúc hỏng mà không báo. Không chặn thời gian thì mọi lần đọc sau cũng chờ mãi. */
function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Bộ đọc ảnh không trả lời.")), ms); });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

async function open(): Promise<Worker> {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  let fail: (e: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => { fail = reject; });
  failed.catch(() => {}); // khi mở hỏng, createWorker không tự báo lỗi mà chỉ gọi errorHandler
  // Bộ nhận chữ hộ chiếu nằm ở public/ocr/mrz.traineddata.gz. Không dùng blob: chính sách bảo mật của trang chỉ cho chạy file cùng tên miền.
  const worker = await Promise.race([createWorker("mrz", OEM.LSTM_ONLY, { langPath: "/ocr", workerPath: workerUrl, corePath: coreUrl, workerBlobURL: false, cacheMethod: "none", errorHandler: (e) => fail(e) }), failed]);
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<" });
  return worker;
}

function close() {
  clearTimeout(idle);
  const old = opening;
  opening = null;
  old?.then((w) => w.terminate()).catch(() => {});
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const draw = canvas.getContext("2d", { willReadFrequently: true });
  if (!draw) throw new Error("Trình duyệt không vẽ được ảnh.");
  draw.imageSmoothingQuality = "high";
  return { canvas, draw };
}

/** Ảnh xám, thu về tối đa 2200 điểm, kéo giãn sáng tối để chữ nổi lên. */
async function prepare(file: Blob) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(img.width, img.height));
  const { canvas, draw } = canvasOf(img.width * scale, img.height * scale);
  draw.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const pixels = draw.getImageData(0, 0, canvas.width, canvas.height), d = pixels.data;
  const seen = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) seen[(d[i] = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114))]++;
  const edge = (from: number, step: number) => { let left = d.length / 400, v = from; while (left > seen[v] && v + step >= 0 && v + step <= 255) { left -= seen[v]; v += step; } return v; };
  const dark = edge(0, 1), light = Math.max(edge(255, -1), dark + 1);
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = ((d[i] - dark) * 255) / (light - dark);
  draw.putImageData(pixels, 0, 0);
  return canvas;
}

/** Xoay ảnh rồi lấy phần dưới, từ `from` trở xuống, thu về bề rộng `width`. */
function lower(base: HTMLCanvasElement, angle: number, width: number, from: number) {
  const a = (angle * Math.PI) / 180, sin = Math.abs(Math.sin(a)), cos = Math.abs(Math.cos(a));
  const w = base.width * cos + base.height * sin, h = base.width * sin + base.height * cos, scale = width / w;
  const { canvas, draw } = canvasOf(width, h * (1 - from) * scale);
  draw.fillStyle = "#777";
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.scale(scale, scale);
  draw.translate(w / 2, h / 2 - h * from);
  draw.rotate(a);
  draw.drawImage(base, -base.width / 2, -base.height / 2);
  return canvas;
}

/** Bề rộng ảnh và phần đầu trang bỏ đi: đọc ở nhiều cỡ thì lỗi không lặp lại giống nhau. */
const VIEWS = [[1000, 0.72], [900, 0.72], [1200, 0.55], [1500, 0.72], [1300, 0.72]];
const TILTS = [0, -3, 3, -6, 6, -9, 9];

async function readLines(worker: Worker, base: HTMLCanvasElement, thorough: boolean): Promise<Merged | null> {
  const until = Date.now() + READ_MS;
  const reads: Read[] = [];
  const look = async (angle: number, width: number, from: number) => {
    const { text } = (await within(READ_MS, worker.recognize(lower(base, angle, width, from)))).data;
    const found = findMrz(text);
    if (found) reads.push(found);
    return { score: mrzScore(text), done: !!found && certain(mergeReads(reads)) };
  };
  // Tìm chiều của ảnh trước, rồi mới chỉnh nghiêng và đổi cỡ.
  let best = { score: 0, angle: 0 };
  for (const angle of [0, 90, 180, 270]) {
    const { score } = await look(angle, 1000, 0.55);
    if (score > best.score) best = { score, angle };
    if (score >= 40) break;
  }
  if (!best.score && !thorough) return null;
  for (const tilt of TILTS)
    for (const [width, from] of tilt ? VIEWS.slice(0, 3) : VIEWS) {
      if (Date.now() > until) return mergeReads(reads);
      const { score, done } = await look(best.angle + tilt, width, from);
      if (done) return mergeReads(reads);
      if (score < 30) break;
    }
  return mergeReads(reads);
}

/** Trả về null khi không thấy mã hộ chiếu. `thorough`: đã biết là hộ chiếu nên thử kỹ cả ảnh chụp nghiêng. */
export async function readPassport(file: Blob, thorough: boolean): Promise<PassportReading | null> {
  clearTimeout(idle);
  try {
    const base = await prepare(file);
    const worker = await within(OPEN_MS, (opening ??= open()));
    const found = await readLines(worker, base, thorough);
    return found && fromPassport(found, today());
  } catch (e) {
    close(); // lần sau mở lại từ đầu
    throw e;
  } finally {
    clearTimeout(idle);
    if (opening) idle = setTimeout(close, IDLE_MS);
  }
}
