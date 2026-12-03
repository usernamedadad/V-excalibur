import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { visibleLibraryArtwork } from './visibleArtwork';

export type LibraryBounds = readonly [number, number, number, number];

/** Use the SDK's actual artwork bounds, including rotated shapes and negative path coordinates. */
export function measuredLibraryBounds(elements: readonly ExcalidrawElement[],
  measure: (elements: readonly ExcalidrawElement[]) => LibraryBounds): LibraryBounds {
  const visible = visibleLibraryArtwork(elements as unknown as Record<string, unknown>[]) as unknown as ExcalidrawElement[];
  if (!visible.length) throw new Error('素材没有可见图形');
  const bounds = measure(visible);
  const width = bounds[2] - bounds[0], height = bounds[3] - bounds[1];
  if (!elements.length || !bounds.every(Number.isFinite) || width <= 0 || height <= 0 || width > 60_000 || height > 60_000) {
    throw new Error("素材实际边界无效");
  }
  return bounds;
}
