import type { SceneElement } from "./design";

export type NativeConversionStage = "measured" | "before-port-routing" | "postprocessed" | "final";
type Observer = (stage: NativeConversionStage, elements: SceneElement[]) => void;
const key = Symbol.for("autoflow.nativeConversionObserver");

/** Development-only, opt-in snapshots; no production collection or scene changes. */
export function observeNativeConversion(stage: NativeConversionStage, elements: SceneElement[], final: boolean) {
  if (!final || process.env.NODE_ENV === "production") return;
  const observer = (globalThis as unknown as Record<symbol, Observer | undefined>)[key];
  if (observer) observer(stage, structuredClone(elements));
}
