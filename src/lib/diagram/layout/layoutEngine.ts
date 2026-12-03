import { runElkLayout } from "./elkAdapter";
import type { LayoutEngineOptions, LayoutGraph } from "./types";

const DEFAULT_WORKER_THRESHOLD = 25;

export async function layoutDiagram(
  graph: LayoutGraph,
  options: LayoutEngineOptions = {},
): Promise<LayoutGraph> {
  throwIfAborted(options.signal);
  const shouldUseWorker = options.preferWorker !== false &&
    graph.nodes.length + graph.containers.length >= (options.workerThreshold || DEFAULT_WORKER_THRESHOLD) &&
    typeof Worker !== "undefined";
  if (!shouldUseWorker) return runElkLayout(graph);
  return runLayoutWorker(graph, options.signal);
}

function runLayoutWorker(graph: LayoutGraph, signal?: AbortSignal): Promise<LayoutGraph> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../../../workers/diagramLayout.worker.ts", import.meta.url), { type: "module" });
    const cleanup = () => {
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("The operation was aborted", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ success: boolean; graph?: LayoutGraph; message?: string }>) => {
      cleanup();
      if (event.data.success && event.data.graph) resolve(event.data.graph);
      else reject(new Error(event.data.message || "图表布局失败"));
    };
    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || "图表布局工作线程失败"));
    };
    worker.postMessage(graph);
  });
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("The operation was aborted", "AbortError");
}
