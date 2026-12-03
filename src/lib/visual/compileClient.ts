"use client";

import { applySkeletonToExcalidraw } from "../converter/applyElements";
import { sceneToExcalidrawProjection } from "../scene/adapters/excalidraw";
import { sceneFromVisual } from "./toScene";
import type { VisualDocument } from "./types";
import { retainReferenceImages } from "@/lib/excalidraw/referenceLayer";

/** Produce editable native elements, keeping VisualDocument as the semantic source. */
export async function compileEditableVisual(document: VisualDocument, previous: readonly Record<string, unknown>[] = []): Promise<Record<string, unknown>[]> {
  const skeleton = sceneToExcalidrawProjection(sceneFromVisual(document));
  if (!skeleton.elements.length) return retainReferenceImages([], previous, document.id);
  const converted = await applySkeletonToExcalidraw(skeleton.elements);
  const styles = new Map(document.parts.map((part) => [`visual-${part.id}`, part.style]));
  // Native defaults must not turn explicitly borderless vector paths into outlined paths.
  return retainReferenceImages(converted.elements.map((element) => ({ ...element, ...styles.get(element.id) })), previous, document.id);
}
