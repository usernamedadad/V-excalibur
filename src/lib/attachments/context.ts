import { z } from "zod";
import type { ContextSource, UploadedImage } from "@/lib/shared/types";

export interface AttachmentContext { contextSources: ContextSource[]; referenceImages: UploadedImage[] }
export interface AttachmentContextTarget {
  capture: (signal: AbortSignal) => Promise<{ commit: (context: AttachmentContext, signal: AbortSignal) => Promise<void> }>;
}

/** Match existing project persistence limits; never silently evict older references. */
export const attachmentContextSchema = z.object({
  contextSources: z.array(z.object({ id: z.string().min(1).max(120), type: z.enum(["file", "link"]),
    name: z.string().max(160), content: z.string().min(1).max(50_000), url: z.string().url().max(2_000).optional() }).strict()).max(6),
  referenceImages: z.array(z.object({ name: z.string().max(160),
    url: z.string().max(1_500_000).regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/) }).strict()).max(6),
}).strict();

export function serializeAttachmentContext(context: Partial<AttachmentContext> & {draftId?:string;draftSessionId?:string}): string {
  return JSON.stringify([context.draftId || null,context.draftSessionId || null,context.contextSources || [], context.referenceImages || []]);
}

export async function attachmentContextRevision(context: Partial<AttachmentContext>): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serializeAttachmentContext(context)));
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
}

export function mergeAttachmentContext(previous: AttachmentContext, incoming: AttachmentContext): AttachmentContext {
  const combined = { contextSources: [...previous.contextSources, ...incoming.contextSources],
    referenceImages: [...previous.referenceImages, ...incoming.referenceImages] };
  if (combined.contextSources.length > 6 || combined.referenceImages.length > 6) {
    throw new Error("当前项目最多保留6份参考资料和6张参考图片，请先移除不需要的资料。 / Remove unused references before adding more.");
  }
  if (new Set(combined.contextSources.map(source => source.id)).size !== combined.contextSources.length) {
    throw new Error("参考资料ID冲突，未替换已有内容。 / Reference ID conflict.");
  }
  return attachmentContextSchema.parse(combined);
}
