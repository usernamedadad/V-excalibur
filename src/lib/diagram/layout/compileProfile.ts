export type CompileStage = "semantic" | "composition" | "graph" | "candidates" | "layout" | "routing" | "quality" | "repair" | "score";
export interface CompileProfile {
  totalMs: number;
  stages: { stage: CompileStage; context: string; durationMs: number }[];
  routingCalls?: { context: string; functions: RoutingCallProfile[] }[];
}
export type RepairMeasurer = <T>(stage: "quality" | "repair" | "routing", run: () => T) => T;

export function createCompileProfiler(enabled: boolean) {
  const started = performance.now();
  const stages: CompileProfile["stages"] = [];
  const routingCalls: NonNullable<CompileProfile["routingCalls"]> = [];
  const record = (stage: CompileStage, context: string, start: number) => {
    if (enabled) stages.push({ stage, context, durationMs: performance.now() - start });
  };
  return {
    measure<T>(stage: CompileStage, run: () => T, context = "prepare"): T {
      if (!enabled) return run();
      const start = performance.now();
      try { return run(); } finally { record(stage, context, start); }
    },
    async measureAsync<T>(stage: CompileStage, run: () => T | Promise<T>, context: string): Promise<T> {
      if (!enabled) return run();
      const start = performance.now();
      try { return await run(); } finally { record(stage, context, start); }
    },
    routingSink(context: string) {
      return enabled ? (functions: RoutingCallProfile[]) => { routingCalls.push({ context, functions }); } : undefined;
    },
    result(): CompileProfile { return { totalMs: performance.now() - started, stages, routingCalls }; },
  };
}
import type { RoutingCallProfile } from "../routing/profile";
