import type { HomeAttachment } from "./homeDraft";
import type { ContextSource, UploadedImage } from "./shared/types";
import { attachmentJson, imageData } from "./attachments/run";

/** Reuse authenticated context ingestion and diagram-image recognition; no visual reconstruction claim. */
export async function resolveHomeAttachments(items: HomeAttachment[], signal = new AbortController().signal) {
  const contextSources: ContextSource[] = [];
  const referenceImages: UploadedImage[] = [];
  for (const item of items) {
    signal.throwIfAborted();
    const image = Boolean(item.file?.type.startsWith("image/"));
    const form = new FormData();
    if (item.file) form.append("file", item.file);
    const data = await attachmentJson<{ mermaid_code?: string; format?: string; content?: string } & Omit<ContextSource, "id">>(image ? "/api/recognize-image" : "/api/context", item.file
      ? { method: "POST", body: form }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: item.url }) }, signal);
    if (image && item.file) {
      if (data.format === "visual" || !data.mermaid_code) throw new Error(`这张图片未识别出清晰的图表结构，附件已保留：${item.name}。请换用清晰图表；需要直接插入原图时使用画布图片工具。 / No legible diagram found. Keep the attachment or insert it with the canvas image tool.`);
      contextSources.push({ id: item.id, type: "file", name: item.name, content: data.mermaid_code });
      // Keep the existing persistence limit; larger editor inputs remain available in the pending tray.
      if (item.file.size <= 1024 * 1024) referenceImages.push({ name: item.name, url: await imageData(item.file, signal) });
    } else {
      if (!data.content) throw new Error(`No context found in ${item.name}`);
      contextSources.push({ id: item.id, type: data.type, name: data.name, content: data.content, ...(data.url ? { url: data.url } : {}) });
    }
  }
  signal.throwIfAborted();
  return { contextSources, referenceImages };
}
