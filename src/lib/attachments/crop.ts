import { awaitAttachmentWork } from "./run";

/** Fractions of the decoded, orientation-corrected source image. */
export interface CropRegion { x: number; y: number; width: number; height: number }
export const fullCrop: CropRegion = { x: 0, y: 0, width: 1, height: 1 };
export function normalizeCrop(region: CropRegion): CropRegion {
  if (Object.values(region).some(value => !Number.isFinite(value))) throw new Error("Invalid crop region");
  const x = Math.max(0, Math.min(0.99, region.x));
  const y = Math.max(0, Math.min(0.99, region.y));
  return { x, y, width: Math.max(0.01, Math.min(1 - x, region.width)), height: Math.max(0.01, Math.min(1 - y, region.height)) };
}
export function cropPixels(region: CropRegion, width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error("Invalid image dimensions");
  const normalized = normalizeCrop(region);
  const x = Math.min(width - 1, Math.floor(normalized.x * width));
  const y = Math.min(height - 1, Math.floor(normalized.y * height));
  return { x, y, width: Math.max(1, Math.min(width - x, Math.round(normalized.width * width))),
    height: Math.max(1, Math.min(height - y, Math.round(normalized.height * height))) };
}

/** Lossless PNG crop only. No resize, tracing, upload, model or canvas mutation. */
export async function cropImage(file: File, region: CropRegion, signal: AbortSignal): Promise<File> {
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  let canvas: HTMLCanvasElement | undefined;
  try {
    signal.throwIfAborted();
    const rect = cropPixels(region, bitmap.width, bitmap.height);
    if (rect.width > 2048 || rect.height > 2048) throw new Error("裁剪范围不能超过 2048×2048 / Crop must be within 2048×2048");
    canvas = document.createElement("canvas");
    canvas.width = rect.width; canvas.height = rect.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法裁剪图片 / Image crop is unavailable");
    context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    const blob = await awaitAttachmentWork(() => new Promise<Blob>((resolve, reject) => {
      canvas!.toBlob(value => value ? resolve(value) : reject(new Error("裁剪图片失败 / Image crop failed")), "image/png");
    }), signal);
    signal.throwIfAborted();
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-crop.png`, { type: "image/png" });
  } finally {
    bitmap.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}
