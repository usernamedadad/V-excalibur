import type { DiagramDetailLevel, DiagramSemanticModel } from "../ir/types";

export function projectSemanticDetail(
  semantic: DiagramSemanticModel,
  level: DiagramDetailLevel,
): DiagramSemanticModel {
  if (level !== "overview") return semantic;
  // Importance alone cannot prove that removing a node preserves meaning.
  // Until semantic folding is supported, simplify prose, never topology or
  // structured members (ER keys, class methods, sequence order, etc.).
  return {
    ...semantic,
    nodes: semantic.nodes.map(node => ({ ...node, description: undefined })),
  };
}
