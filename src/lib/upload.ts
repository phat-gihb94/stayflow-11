import { AppError } from "./errors";
import { MAX_UPLOAD_MB } from "./files";

/** Lấy file từ form; ô để trống thì trả về undefined. */
export async function upload(data: FormData, name: string) {
  const file = data.get(name);
  if (!(file instanceof File) || file.size === 0) return undefined;
  if (file.size > MAX_UPLOAD_MB * 1_048_576) throw new AppError("File quá lớn.", { [name]: `Tối đa ${MAX_UPLOAD_MB} MB.` });
  return Buffer.from(await file.arrayBuffer());
}

export const uploadPapers = async (data: FormData) => ({ front: await upload(data, "front"), back: await upload(data, "back") });
