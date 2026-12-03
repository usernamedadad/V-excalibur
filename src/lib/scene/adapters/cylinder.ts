import type { ExcalidrawSkeletonElement } from "../../diagram/renderers/excalidraw/types";
import type { SceneShape } from "../types";

/** A database symbol made of native editable primitives, not an embedded image.
 * The transparent rectangle retains the full semantic bounds and bindings.
 * Body, cap and title share the existing node group for normal native editing.
 */
export function cylinderElements(shape: SceneShape, base: ExcalidrawSkeletonElement): ExcalidrawSkeletonElement[] {
  const { width, height } = shape;
  const radius = Math.min(12, height / 6);
  const points = [[0, radius], [0, height - radius]];
  for (let step = 1; step <= 16; step++) {
    const angle = Math.PI * (1 - step / 16);
    points.push([width / 2 + Math.cos(angle) * width / 2, height - radius + Math.sin(angle) * radius]);
  }
  points.push([width, radius], [0, radius]);
  const decoration = { ...base.customData, autoflow: { ...base.customData.autoflow, role: "decoration" as const } };
  return [
    { ...base, type: "rectangle", backgroundColor: "transparent", strokeColor: "transparent", strokeWidth: 0, roundness: null },
    { ...base, id: `${shape.id}-body`, type: "line", points, width, height,
      roundness: null, customData: decoration },
    { ...base, id: `${shape.id}-cap`, type: "ellipse", width, height: radius * 2,
      roundness: null, customData: decoration },
  ];
}
