import type { DiagramDocument } from "../ir/types";
import type { LayoutRepairResult } from "../quality/repair";
import type { CompileLayoutOptions } from "./compileTypes";
import type { CompileWorkerRequest, CompileWorkerResponse } from "./compileWorkerProtocol";

export const DEFAULT_COMPILE_TIMEOUT_MS = 120_000;

export function runCompileWorker(document: DiagramDocument, options: CompileLayoutOptions): Promise<LayoutRepairResult> {
  const timeoutMs = options.compileTimeoutMs ?? DEFAULT_COMPILE_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return Promise.reject(new Error("Invalid compile timeout"));
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(options.signal.reason); return; }
    const worker = new Worker(new URL("../../../workers/diagramCompile.worker.ts", import.meta.url), { type: "module" });
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const abort = () => fail(options.signal?.reason ?? new DOMException("The operation was aborted", "AbortError"));
    const timer = setTimeout(() => fail(new DOMException("图表编译已超时，请重试。", "TimeoutError")), timeoutMs);
    options.signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = event => fail(new Error(event.message || "图表编译工作线程失败"));
    worker.onmessageerror = () => fail(new Error("图表编译工作线程返回了无效数据"));
    worker.onmessage = (event: MessageEvent<CompileWorkerResponse>) => {
      if (settled) return;
      if (options.signal?.aborted) { abort(); return; }
      const payload = event.data;
      if (!payload?.success) { fail(new Error(payload?.message || "图表编译失败")); return; }
      settled = true;
      cleanup();
      try {
        if (payload.profile) options.onProfile?.(payload.profile);
        resolve(payload.result);
      } catch (error) { reject(error); }
    };
    const request: CompileWorkerRequest = {
      document, options: {
        previous: options.previous, search: options.search, routing: options.routing, timeLaneLayout: options.timeLaneLayout,
        compositionLayout: options.compositionLayout,
        textMeasurements: options.textMeasurements, canvasPresentation: options.canvasPresentation,
        compileTimeoutMs: timeoutMs, preferWorker: false, profile: Boolean(options.onProfile),
      },
    };
    try {
      options.signal?.throwIfAborted();
      worker.postMessage(request);
    } catch (error) { fail(error); }
  });
}
