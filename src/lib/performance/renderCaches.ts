import { ResultCache } from "./resultCache";
import type { LayoutGraph } from "../diagram/layout/types";

export const thumbnailResults = new ResultCache<string>();
export const projectionLayouts = new ResultCache<LayoutGraph>(12, 8 * 1024 * 1024);
let sessionId: string | null | undefined;

export function setRenderCacheSession(id: string | null) {
  if (sessionId === id) return;
  sessionId = id;
  thumbnailResults.clear();
  projectionLayouts.clear();
}
