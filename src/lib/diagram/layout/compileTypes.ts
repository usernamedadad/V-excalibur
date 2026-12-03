import type { RoutingOptions } from "../routing/types";
import type { LayoutSearchPolicy } from "./candidateSearch";
import type { CompileProfile } from "./compileProfile";
import type { TextWidthMeasurer } from "./textMetrics";
import type { LayoutEngineOptions, LayoutGraph } from "./types";

export interface CompileLayoutOptions extends LayoutEngineOptions {
  textMeasurements?: import("./textMetrics").ExcalidrawTextMeasurements;
  canvasPresentation?: boolean;
  previous?: LayoutGraph;
  measureWidth?: TextWidthMeasurer;
  routing?: RoutingOptions;
  search?: Partial<LayoutSearchPolicy> | false;
  /** Internal candidate; enable only in controlled evidence until routing closes. */
  timeLaneLayout?: boolean;
  /** Controlled evidence only; do not change default layouts until cross-input validation. */
  compositionLayout?: boolean;
  /** Runtime budget, independent of quality/search policy. */
  compileTimeoutMs?: number;
  onProfile?: (profile: CompileProfile) => void;
}
export type SerializableCompileOptions = Omit<CompileLayoutOptions, "signal" | "measureWidth" | "onProfile"> & { profile?: boolean };
