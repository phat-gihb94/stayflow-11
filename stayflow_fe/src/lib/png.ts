import { toPng } from "html-to-image";

/** Chụp ở đúng bề rộng khổ A4, để ảnh tải từ điện thoại cũng giống ảnh tải từ máy tính. */
export async function savePng(node: HTMLElement, name: string) {
  Object.assign(node.style, { width: "794px", border: "0", borderRadius: "0" });
  try {
    const a = document.createElement("a");
    a.href = await toPng(node, { pixelRatio: 2, backgroundColor: "#fff", style: { margin: "0" } });
    a.download = `${name}.png`;
    a.click();
  } finally {
    Object.assign(node.style, { width: "", border: "", borderRadius: "" });
  }
}
