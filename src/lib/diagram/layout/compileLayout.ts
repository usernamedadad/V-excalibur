import type { DiagramDocument } from "../ir/types";
import type { LayoutRepairResult } from "../quality/repair";
import type { CompileLayoutOptions } from "./compileTypes";
import { runCompileWorker } from "./compileWorkerClient";

export type { CompileLayoutOptions } from "./compileTypes";

export async function compileDiagramLayout(
  document: DiagramDocument,
  options: CompileLayoutOptions = {},
): Promise<LayoutRepairResult> {
  options.signal?.throwIfAborted();
  const threshold = options.workerThreshold ?? 0;
  const useWorker = typeof Worker !== "undefined" && options.preferWorker !== false
    && !options.measureWidth && document.semantic.nodes.length + document.semantic.containers.length >= threshold;
  if (useWorker) return runCompileWorker(document, options);
  // Server/test fallback or explicitly supplied non-transferable text measurer.
  const { compileDiagramLayoutCore } = await import("./compileLayoutCore");
  options.signal?.throwIfAborted();
  return compileDiagramLayoutCore(document, options);
}
