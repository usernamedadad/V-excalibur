import { createGenerationDeadline } from "@/lib/diagram/planning/generationDeadline";
import { modelFetch } from "../modelConfig";
import { imageStreamResult } from './responseStream';
import type { ImageProgress } from '../shared/imageWorkflow';

/** One cancellable lifetime through fetch, body reading, local work and submission. */
export function createAttachmentRun(timeoutMs = 180_000) {
  const controller = new AbortController();
  const deadline = createGenerationDeadline(controller, timeoutMs);
  return {
    signal: controller.signal,
    check: () => controller.signal.throwIfAborted(),
    cancel: () => controller.abort(),
    dispose: () => deadline.dispose(),
    get timedOut() { return deadline.timedOut; },
  };
}
export type AttachmentRun = ReturnType<typeof createAttachmentRun>;

/** A structured server rejection is known not to have committed. Transport loss is not. */
export class AttachmentRequestError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

/** Leave a queued/local wait immediately on abort, even if earlier unrelated work does not settle. */
export function awaitAttachmentWork<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const dispose = () => signal.removeEventListener("abort", abort);
    const abort = () => { dispose(); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    try {
      work().then(value => { dispose(); resolve(value); }, error => { dispose(); reject(error); });
    } catch (error) { dispose(); reject(error); }
  });
}

export async function attachmentJson<T>(url: string, init: RequestInit, signal: AbortSignal, progress?: (value: ImageProgress) => void): Promise<T> {
  signal.throwIfAborted();
  const authenticated = url === '/api/recognize-image' || url === '/api/visual/prepare';
  const response = await (authenticated ? modelFetch : fetch)(url, { ...init, signal });
  if (response.ok && response.body && response.headers?.get('content-type')?.includes('text/event-stream'))
    return imageStreamResult<T>(response.body, signal, progress);
  const result = await response.json();
  signal.throwIfAborted();
  if (!response.ok || !result.success || !result.data) throw new AttachmentRequestError(result.message || "附件处理失败 / Attachment failed", response.status);
  return result.data as T;
}

export function imageData(file: File, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const dispose = () => signal?.removeEventListener("abort", abort);
    const abort = () => { reader.abort(); dispose(); reject(signal?.reason); };
    reader.onload = () => { dispose(); resolve(String(reader.result)); };
    reader.onerror = () => { dispose(); reject(new Error("Image could not be read")); };
    signal?.addEventListener("abort", abort, { once: true });
    try { reader.readAsDataURL(file); }
    catch (error) { dispose(); reject(error); }
  });
}
