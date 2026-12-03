import type { DiagramDiagnostic, DiagramKind, DiagramSemanticModel, SemanticEdge } from "../ir/types";

export const RELATION_ROLES = ["control", "call", "return", "data", "deployment", "dependency", "hierarchy"] as const;
export type RelationRole = typeof RELATION_ROLES[number];
export interface RelationRoleEvidence {
  edgeId: string;
  role: RelationRole | "unknown";
  source: "metadata" | "kind" | "unknown";
  conflict: boolean;
  invalidMetadata: boolean;
}

const KIND_ROLES: Record<string, RelationRole> = {
  control: "control", data: "data",
  "control-flow": "control", "sequence-flow": "control", transition: "control", branch: "control",
  call: "call", request: "call", invoke: "call", rpc: "call",
  return: "return", response: "return", reply: "return",
  "data-flow": "data", dataflow: "data", "data-transfer": "data", context: "data",
  deployment: "deployment", "deployed-on": "deployment", "deployed-to": "deployment",
  dependency: "dependency", "depends-on": "dependency", hierarchy: "hierarchy",
};

/** Classification does not mutate kind/direction or guess a role from a business label. */
export function resolveRelationRole(edge: SemanticEdge, kind: DiagramKind): RelationRoleEvidence {
  const key = edge.kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  const fromKind = Object.hasOwn(KIND_ROLES, key) ? KIND_ROLES[key]
    : key === "flow" && kind === "flowchart" ? "control" : undefined;
  const declared = edge.data?.relationRole;
  const valid = typeof declared === "string" && RELATION_ROLES.includes(declared as RelationRole);
  const invalidMetadata = declared !== undefined && !valid;
  const conflict = valid && fromKind !== undefined && declared !== fromKind;
  const role = conflict || invalidMetadata ? "unknown" : valid ? declared as RelationRole : fromKind ?? "unknown";
  return { edgeId: edge.id, role, source: conflict || invalidMetadata ? "unknown" : valid ? "metadata" : fromKind ? "kind" : "unknown",
    conflict, invalidMetadata };
}

export function validateRelationRoles(model: DiagramSemanticModel, kind: DiagramKind): DiagramDiagnostic[] {
  if (!["flowchart", "architecture", "data-flow", "data-pipeline"].includes(kind)) return [];
  return model.edges.flatMap((edge): DiagramDiagnostic[] => {
    const evidence = resolveRelationRole(edge, kind);
    const base = { severity: "warning" as const, elementIds: [edge.id] };
    if (evidence.invalidMetadata) return [{ ...base, code: "semantic-invalid-relation-role",
      message: "连线 data.relationRole 必须是 control、call、return、data、deployment、dependency、hierarchy 之一；不能确定时省略，不得编造角色。" }];
    if (evidence.conflict) return [{ ...base, code: "semantic-conflicting-relation-role",
      message: `连线 ${edge.id} 的 kind 与 relationRole 表达不同关系，请根据真实语义统一，不要只为通过检查改标签。` }];
    if (evidence.role !== "unknown" && !["dependency", "hierarchy"].includes(evidence.role) && !edge.directed) {
      return [{ ...base, code: "semantic-relation-direction-unverified",
        message: `连线 ${edge.id} 的 ${evidence.role} 关系缺少明确方向；不能用无向关系推断请求或数据的去向。` }];
    }
    if (evidence.role === "unknown") return [{ ...base, code: "semantic-relation-role-unverified",
      message: `连线 ${edge.id} 的 kind=${edge.kind} 不能确定其关系角色，请用 data.relationRole 区分控制、调用、返回、数据、部署、依赖或层级。` }];
    return [];
  });
}
