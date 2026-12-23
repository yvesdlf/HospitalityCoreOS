// Turning a photo or PDF into something an AI can read (AI-003). The choice
// of text or pictures is engine/recipe-source.ts; this file only touches the
// browser: canvas for photos, pdf.js for PDFs, loaded only when used.
import { fitWithin, planPdf, type PdfPlan } from "@/engine/recipe-source";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That picture could not be opened."));
    img.src = src;
  });
}

/** A photo as a JPEG data URL, at most 1600 px on its long side. */
export async function photoForReading(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type PdfForReading = (PdfPlan & { kind: "text" }) | { kind: "pictures"; images: string[]; skipped: number };

export async function pdfForReading(file: File): Promise<PdfForReading> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const texts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      texts.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    }
    const plan = planPdf(texts);
    if (plan.kind === "text") return plan;
    const images: string[] = [];
    for (const n of plan.pages) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const { width } = fitWithin(base.width, base.height);
      const viewport = page.getViewport({ scale: width / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.85));
    }
    return { kind: "pictures", images, skipped: plan.skipped };
  } finally {
    await task.destroy();
  }
}
