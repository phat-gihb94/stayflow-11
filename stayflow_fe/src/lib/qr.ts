/** Đọc mã QR trong ảnh ngay trên trình duyệt, ảnh không gửi đi đâu. Thử cả ảnh rồi từng góc, vì mã trên căn cước chỉ chiếm một phần nhỏ. */
export async function readQr(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const img = await createImageBitmap(file);
  const { width: w, height: h } = img;
  const areas = [[0, 0, 1, 1], [0.5, 0, 0.5, 0.5], [0, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.25, 0.25, 0.5, 0.5]];
  const canvas = document.createElement("canvas");
  const draw = canvas.getContext("2d", { willReadFrequently: true });
  try {
    for (const [x, y, aw, ah] of draw ? areas : []) {
      const scale = Math.min(1.5, 1100 / Math.max(aw * w, ah * h));
      canvas.width = Math.round(aw * w * scale);
      canvas.height = Math.round(ah * h * scale);
      draw!.drawImage(img, x * w, y * h, aw * w, ah * h, 0, 0, canvas.width, canvas.height);
      const found = jsQR(draw!.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      if (found?.data) return found.data;
    }
    return null;
  } finally { img.close(); }
}
