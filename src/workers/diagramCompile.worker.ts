/// <reference lib="webworker" />
import { compileDiagramLayoutCore } from "@/lib/diagram/layout/compileLayoutCore";
import type { CompileProfile } from "@/lib/diagram/layout/compileProfile";
import type { CompileWorkerRequest, CompileWorkerResponse } from "@/lib/diagram/layout/compileWorkerProtocol";

self.onmessage = async (event: MessageEvent<CompileWorkerRequest>) => {
  let response: CompileWorkerResponse;
  try {
    let profile: CompileProfile | undefined;
    const { document, options } = event.data;
    const result = await compileDiagramLayoutCore(document, {
      ...options, preferWorker: false,
      onProfile: options.profile ? value => { profile = value; } : undefined,
    });
    response = { success: true, result, profile };
  } catch (error) {
    response = { success: false, message: error instanceof Error ? error.message : "图表编译失败" };
  }
  self.postMessage(response);
};
export {};
