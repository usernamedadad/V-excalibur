import type { ExcalidrawArrowElement, ExcalidrawElement } from "@excalidraw/excalidraw/element/types";



export function flowArrow(element: ExcalidrawElement): element is ExcalidrawArrowElement {
  return element.type === "arrow" && !element.isDeleted && element.points.length > 1 && element.opacity > 0;
}

/** Rough rendering draws successive passes over the same subpath. Keep one stroke per segment. */
export function singlePassArrowPath(path: string) {
  const curves = path.match(/M[^M]+/g);
  if (!curves || curves.length < 2) return path;
  let previous = "";
  return curves.filter(curve => {
    const coordinates = curve.match(/-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi) ?? [];
    const endpoints = [...coordinates.slice(0, 2), ...coordinates.slice(-2)].join(" ");
    const duplicate = endpoints === previous;
    previous = endpoints;
    return !duplicate;
  }).join(" ");
}