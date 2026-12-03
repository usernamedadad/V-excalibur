import type { DiagramDiagnostic, DiagramKind, DiagramSemanticModel } from "../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../planning/semanticQuality";
import { validateRelationRoles } from "../planning/relationRoles";
import { validateCompositeRelations, validateReadResults } from "../planning/relationEvidence";
import { buildGenericLayoutGraph, genericSemanticSchema } from "./generic";
import type { LayoutGraphInput } from "./types";
import type { DiagramKindPlugin } from "./types";

export type StructuralValidator = (model: DiagramSemanticModel) => DiagramDiagnostic[];

export function createStructuralPlugin(
  kind: DiagramKind,
  validateStructure: StructuralValidator,
  buildLayoutGraph: (model: DiagramSemanticModel) => LayoutGraphInput = buildGenericLayoutGraph,
): DiagramKindPlugin {
  return {
    kind,
    supportLevel: "experimental",
    semanticSchema: genericSemanticSchema,
    normalize(input) {
      const parsed = genericSemanticSchema.safeParse(input);
      return parsed.success
        ? normalizeSemanticModel(parsed.data)
        : { nodes: [], containers: [], edges: [] };
    },
    validate(model) {
      return [...evaluateSemanticQuality(model), ...validateRelationRoles(model, kind),
        ...validateCompositeRelations(model, kind), ...validateReadResults(model, kind), ...validateStructure(model)];
    },
    buildLayoutGraph,
  };
}

export function diagnostic(
  code: string,
  severity: DiagramDiagnostic["severity"],
  message: string,
  elementIds?: string[],
): DiagramDiagnostic {
  return { code, severity, message, elementIds };
}
