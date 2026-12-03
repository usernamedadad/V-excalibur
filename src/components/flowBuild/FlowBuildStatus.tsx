"use client";

import { useSyncExternalStore } from "react";
import { LoaderCircle, Radio } from "lucide-react";
import type { FlowBuildController } from "@/lib/flowBuild/controller";

export default function FlowBuildStatus({ controller, en, inAssistant = false }: { controller: FlowBuildController; en: boolean; inAssistant?: boolean }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  if (state.status === "idle") return null;
  if (state.live) {
    if (inAssistant) return null;
    const waiting = state.status === "preparing" && !state.modelStarted;
    return <span role="status" data-flow-build="Live"
      className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 text-xs text-slate-600 shadow-sm dark:border-white/10 dark:bg-[#292b34] dark:text-slate-200">
      {waiting ? <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden="true"/> : <Radio className="size-3.5" aria-hidden="true"/>}
      {waiting ? (en ? "Waiting for model" : "等待模型") : (en ? "Generating diagram" : "正在生成图表")}
    </span>;
  }
  return <button type="button" onClick={controller.stop} aria-label={en ? "Skip build animation" : "跳过生成动效"}
    data-flow-build={state.phase || "Preparing"} className={inAssistant ? 'inline-flex items-center gap-1 text-[11px] text-white/70 hover:text-white' : 'editor-control h-8 px-2 text-[11px] text-slate-500 hover:text-blue-700'}>
    Flow Build <span className="ml-1 text-blue-700">{en ? "Skip" : "跳过"}</span>
  </button>;
}
