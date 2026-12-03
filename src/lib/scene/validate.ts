import type { SceneDocument, SceneElement } from "./types";

export function assertSceneDocument(scene: SceneDocument): void {
  if (scene.schemaVersion !== 1) throw new Error("Unsupported Scene IR version");
  if (!scene.id || !scene.sourceDocumentId) throw new Error("Scene IR requires stable document IDs");
  if (!Number.isFinite(scene.width) || !Number.isFinite(scene.height)) throw new Error("Scene IR has invalid bounds");

  const ids = new Set<string>();
  for (const element of scene.elements) {
    assertElement(element);
    if (ids.has(element.id)) throw new Error(`Duplicate Scene IR element ID: ${element.id}`);
    ids.add(element.id);
  }
  for (const element of scene.elements) {
    if (element.type !== "connector") continue;
    for (const binding of [element.sourceBinding, element.targetBinding]) {
      if (binding && !ids.has(binding.elementId)) {
        throw new Error(`Scene IR connector ${element.id} references missing element ${binding.elementId}`);
      }
    }
  }
}

function assertElement(element: SceneElement): void {
  if (!element.id || !element.sourceRef.semanticId) throw new Error("Scene IR elements require stable source mapping");
  if (![element.x, element.y, element.order].every(Number.isFinite)) throw new Error(`Invalid geometry: ${element.id}`);
  if (element.angle !== undefined && !Number.isFinite(element.angle)) throw new Error(`Invalid rotation: ${element.id}`);
  if (element.type === "shape" && (![element.width, element.height].every(Number.isFinite) || element.width <= 0 || element.height <= 0)) {
    throw new Error(`Invalid shape bounds: ${element.id}`);
  }
  if (element.type === "connector" && (element.points.length < 2 || element.points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y)))) {
    throw new Error(`Invalid connector path: ${element.id}`);
  }
}
