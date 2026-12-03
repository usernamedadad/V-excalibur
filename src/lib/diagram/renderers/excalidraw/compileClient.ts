"use client";

import { applySkeletonToExcalidraw } from "@/lib/converter/applyElements";
import { compileDiagramLayout } from "../../layout/compileLayout";
import type { DiagramDocument } from "../../ir/types";
import { withUnaffectedDiagramLocks } from "../../canvas/operations";
import { ensureExcalidrawProjectionMetadata } from "./metadata";
import { layoutGraphFromExcalidrawProjection } from "./projectionLayout";
import { renderExcalidrawProjection } from "./render";
import { latestProjectionLayout } from "../projectionLayout";
import { stabilizeOrthogonalArrows } from "./stabilizeOrthogonalArrows";
import { retainReferenceImages } from "@/lib/excalidraw/referenceLayer";
import { measureExcalidrawText } from "./textMeasurements";

interface IncrementalCompileOptions {
  affectedIds?: string[];
  previousElements?: Record<string, unknown>[];
}

export async function compileEditableExcalidraw(
  source: DiagramDocument,
  signal?: AbortSignal,
  options: IncrementalCompileOptions = {},
): Promise<{ document: DiagramDocument; elements: Record<string, unknown>[] }> {
  signal?.throwIfAborted();
  const previous = options.previousElements?.length
    ? layoutGraphFromExcalidrawProjection(source, options.previousElements)
    : await latestProjectionLayout(source);
  const compileSource = previous && options.affectedIds?.length
    ? withUnaffectedDiagramLocks(source, options.affectedIds)
    : source;
  const canvasEnabled = process.env.NEXT_PUBLIC_EXCALIDRAW_CANVAS !== "false";
  const textMeasurements = canvasEnabled ? await measureExcalidrawText(compileSource) : undefined;
  signal?.throwIfAborted();
  const compiled = await compileDiagramLayout(compileSource, { signal, previous, textMeasurements, canvasPresentation: canvasEnabled });
  const skeleton = renderExcalidrawProjection(source, compiled.graph);
  const previousFonts = new Map((options.previousElements ?? source.projections.excalidraw?.elements ?? [])
    .filter(element => element.type === "text" && element.fontFamily !== 5)
    .map(element => [element.id, element.fontFamily]));
  for (const element of skeleton.elements) {
    if (element.type === "text" && previousFonts.has(element.id)) element.fontFamily = previousFonts.get(element.id);
  }
  const converted = (await applySkeletonToExcalidraw(skeleton.elements)).elements;
  signal?.throwIfAborted();
  const elements = retainReferenceImages(ensureExcalidrawProjectionMetadata(stabilizeOrthogonalArrows(converted), source.revision),
    options.previousElements ?? source.projections.excalidraw?.elements ?? [], source.id);
  const document: DiagramDocument = {
    ...source,
    diagnostics: [...source.diagnostics, ...compiled.report.diagnostics],
    projections: {
      ...source.projections,
      // Excalidraw may mutate the supplied scene objects while dragging. Keep the
      // projection as an independent before-image for edit detection and locks.
      excalidraw: { ...skeleton, files: source.projections.excalidraw?.files, elements: structuredClone(elements) },
    },
  };
  return { document, elements };
}
