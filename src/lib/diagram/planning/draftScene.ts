/** Excalidraw increments an element version when its editable content changes. */
export function sceneEditSignature(elements: readonly Record<string, unknown>[]): string {
  return elements.map((element) => [
    element.id, element.version, element.versionNonce, element.isDeleted === true ? 1 : 0,
  ].join(":")).join("|");
}
