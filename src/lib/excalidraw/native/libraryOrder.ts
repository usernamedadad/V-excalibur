import { libraryInstanceId } from "../library/catalog";
import type { SceneElement } from "./design";

/** A compound icon occupies its anchor's original position in the layer stack. */
export function insertLibraryParts(elements: SceneElement[], parts: SceneElement[]): SceneElement[] {
  if (!parts.length) return elements;
  const byInstance = new Map<string, SceneElement[]>();
  const remaining = new Set(parts);
  for (const part of parts) {
    const id = libraryInstanceId(part);
    if (id) byInstance.set(id, [...(byInstance.get(id) || []), part]);
  }
  const output: SceneElement[] = [];
  for (const element of elements) {
    output.push(element);
    for (const part of byInstance.get(element.id) || []) {
      if (remaining.delete(part)) output.push(part);
    }
  }
  return [...output, ...remaining];
}
