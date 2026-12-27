import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { today } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { findMrz, fromPassport, mergeReads, mrzScore, parseCccdQr, type PaperReading } from "@/lib/id-papers";

/**
 * Đọc CCCD và hộ chiếu ngay trên máy này. Ảnh giấy tờ không được gửi đi đâu.
 * Hai thư viện chạy bằng WebAssembly; bộ chữ hộ chiếu nằm sẵn trong assets/ocr.
 */
const ROOT = process.cwd();
const MODEL_DIR = path.join(/* turbopackIgnore: true */ ROOT, "assets", "ocr");
const QR_WASM = path.join(/* turbopackIgnore: true */ ROOT, "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm");
const TIME_LIMIT_MS = 15_000;
const OPEN_LIMIT_MS = 30_000;
const IDLE_MS = 120_000;

/** Thư viện đọc chữ có lúc hỏng mà không báo. Không chặn thời gian thì mọi lần đọc sau cũng chờ mãi. */
async function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Bộ đọc ảnh không trả lời sau ${ms / 1000} giây.`)), ms);
  });
  try {
    return await Promise.race([job, late]);
  } finally {
    clearTimeout(timer);
  }
}

// ───────────── Bộ đọc chữ: mở khi cần, không dùng 2 phút thì đóng để trả bộ nhớ ─────────────

type State = { worker: Promise<Worker> | null; queue: Promise<unknown>; idle: NodeJS.Timeout | null; qrReady: boolean };
const g = globalThis as unknown as { __stayflowReader?: State };
const state: State = (g.__stayflowReader ??= { worker: null, queue: Promise.resolve(), idle: null, qrReady: false });

async function openWorker() {
  let fail: (e: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  failed.catch(() => {});
  const opening = createWorker("mrz", OEM.LSTM_ONLY, {
    langPath: MODEL_DIR,
    cacheMethod: "none",
    gzip: true,
    // Không có hàm này thì một lỗi trong bộ đọc làm sập cả app. Khi mở hỏng, createWorker cũng không tự báo lỗi.
    errorHandler: (e: unknown) => {
      console.error("Bộ đọc ảnh:", e);
      fail(e);
    },
  });
  const worker = await within(OPEN_LIMIT_MS, Promise.race([opening, failed]));
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<" });
  return worker;
}

export async function closeReader() {
  if (state.idle) clearTimeout(state.idle);
  const worker = state.worker;
  state.worker = null;
  if (worker) await within(2_000, worker.then((w) => w.terminate())).catch(() => {});
}

/** Mỗi lần chỉ đọc một ảnh, để hai người bấm cùng lúc không làm máy chậm. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const result = state.queue.then(job, job);
  state.queue = result.catch(() => {});
  return result;
}

// ───────────── Mã QR ─────────────

async function readQr(photo: Buffer): Promise<PaperReading | null> {
  if (!state.qrReady) {
    prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(fs.readFileSync(QR_WASM)).buffer } });
    state.qrReady = true;
  }
  const codes = await readBarcodes(new Uint8Array(photo), { formats: ["QRCode"], tryHarder: true, textMode: "Plain", maxNumberOfSymbols: 4 });
  for (const c of codes) {
    const found = c.isValid && parseCccdQr(c.text);
    if (found) return found;
  }
  return null;
}

// ───────────── Hộ chiếu ─────────────

/** Bề rộng ảnh và phần đầu trang bỏ đi: đọc ở nhiều cỡ thì lỗi không lặp lại giống nhau. */
const VIEWS = [[1000, 0.72], [900, 0.72], [1200, 0.55], [1500, 0.72], [1300, 0.72]];
const TILTS = [0, -3, 3, -6, 6, -9, 9];

async function readMrz(worker: Worker, photo: Buffer, deadline: number): Promise<ReturnType<typeof mergeReads>> {
  const base = await sharp(photo).rotate().greyscale().resize(2200, 2200, { fit: "inside", withoutEnlargement: true }).normalise().toBuffer();
  const crop = async (angle: number, width: number, from: number) => {
    const turned = await sharp(base).rotate(angle, { background: "#777" }).toBuffer({ resolveWithObject: true });
    const top = Math.floor(turned.info.height * from);
    const part = await sharp(turned.data).extract({ left: 0, top, width: turned.info.width, height: turned.info.height - top }).resize({ width }).png().toBuffer();
    return (await worker.recognize(part)).data.text;
  };

  const reads: NonNullable<ReturnType<typeof findMrz>>[] = [];
  /** Trả về true khi mọi ô đã có hai lần đọc trùng nhau. */
  const collect = (text: string) => {
    const found = findMrz(text);
    if (!found) return false;
    reads.push(found);
    const merged = mergeReads(reads);
    return !!merged && merged.doubt.size === 0 && !merged.mrz.nameDoubt;
  };

  // Tìm chiều của ảnh trước, rồi mới chỉnh nghiêng và đổi cỡ.
  let best = { score: 0, angle: 0 };
  for (const angle of [0, 90, 180, 270]) {
    const text = await crop(angle, 1000, 0.55);
    const score = mrzScore(text);
    if (score > best.score) best = { score, angle };
    if (collect(text)) return mergeReads(reads);
    if (score >= 40) break;
  }
  for (const tilt of TILTS)
    for (const [width, from] of tilt === 0 ? VIEWS : VIEWS.slice(0, 3)) {
      if (Date.now() > deadline) return mergeReads(reads);
      const text = await crop(best.angle + tilt, width, from);
      if (collect(text)) return mergeReads(reads);
      if (mrzScore(text) < 30) break;
    }
  return mergeReads(reads);
}

// ───────────── Dùng chung ─────────────

/** Thử mã QR trên mọi ảnh trước vì vừa nhanh vừa chắc, rồi mới tới hộ chiếu. */
export async function readPapers(photos: Buffer[]): Promise<PaperReading | null> {
  for (const p of photos) {
    const cccd = await readQr(p);
    if (cccd) return cccd;
  }
  return inTurn(async () => {
    if (state.idle) clearTimeout(state.idle);
    try {
      const worker = await (state.worker ??= openWorker());
      const deadline = Date.now() + TIME_LIMIT_MS;
      for (const p of photos) {
        const found = await within(TIME_LIMIT_MS * 2, readMrz(worker, p, deadline));
        const reading = found && fromPassport(found, today());
        if (reading) return reading;
      }
      return null;
    } catch (e) {
      console.error(e);
      await closeReader();
      throw new AppError("Bộ đọc ảnh gặp lỗi. Hãy thử lại, hoặc nhập tay.");
    } finally {
      state.idle = setTimeout(() => void closeReader(), IDLE_MS);
      state.idle.unref();
    }
  });
}
