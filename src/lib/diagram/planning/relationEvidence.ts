import type { DiagramDiagnostic, DiagramKind, DiagramSemanticModel, SemanticEdge } from "../ir/types";
import { resolveRelationRole, type RelationRole } from "./relationRoles";

/** Payload and response correlation supplement the primary role without rewriting it. */
export function edgeRoleEvidence(model: DiagramSemanticModel, kind: DiagramKind, edge: SemanticEdge) {
  const primary = resolveRelationRole(edge, kind);
  const roles: RelationRole[] = primary.role === "unknown" ? [] : [primary.role];
  const errors: string[] = [];
  const payload = edge.data?.carriesData;
  const responseTo = edge.data?.responseTo;
  if (payload !== undefined && typeof payload !== "boolean") errors.push("carriesData 必须是布尔值");
  if (payload === true && !["call", "return", "data"].includes(primary.role)) {
    errors.push("carriesData 只能用于调用、返回或数据关系");
  }
  if (payload === true && ["call", "return"].includes(primary.role)) roles.push("data");
  if (responseTo !== undefined) {
    const requests = model.edges.filter((candidate) => candidate.id === responseTo);
    const request = requests[0];
    const valid = typeof responseTo === "string" && requests.length === 1 && request.id !== edge.id
      && edge.directed && request.directed && ["data", "return"].includes(primary.role)
      && resolveRelationRole(request, kind).role === "call"
      && request.sourceId === edge.targetId && request.targetId === edge.sourceId;
    if (!valid) errors.push("responseTo 必须指向端点相反且有向的唯一 call 关系");
    else if (!roles.includes("return")) roles.push("return");
  }
  return { edgeId: edge.id, roles: errors.length ? [] : roles, errors };
}

/** Only direct membership in an explicitly typed execution host proves deployment. */
export function deploymentMembership(model: DiagramSemanticModel, sources: string[], targets: string[]) {
  const hosts = model.containers.filter((container) => targets.includes(container.id)
    && ["host", "compute-host", "deployment-host"].includes(container.kind));
  return model.nodes.filter((node) => sources.includes(node.id) && node.id !== node.parentId)
    .flatMap((node) => hosts.filter((host) => host.id === node.parentId)
      .map((host) => ({ nodeId: node.id, hostId: host.id, source: "parentId" as const })));
}

export function validateCompositeRelations(model: DiagramSemanticModel, kind: DiagramKind): DiagramDiagnostic[] {
  if (!["architecture", "flowchart", "data-flow", "data-pipeline"].includes(kind)) return [];
  return model.edges.flatMap((edge) => edgeRoleEvidence(model, kind, edge).errors.map((message) => ({
    code: "semantic-invalid-relation-evidence", severity: "warning" as const, elementIds: [edge.id], message,
  })));
}

const READ_ACTION = /(?:检索|查询|读取|查找|搜索|取数|获取|search|query|read|fetch|retrieve|lookup)/i;
const DATA_STORE_KIND = /^(?:database|datastore|storage|vector-db|vector-database|index|repository|archive|data-store|document-store|knowledge-base)$/i;

/** A read request is not proof that data flowed back from the store. */
export function validateReadResults(model: DiagramSemanticModel, kind: DiagramKind): DiagramDiagnostic[] {
  if (!["architecture", "data-flow", "data-pipeline"].includes(kind)) return [];
  const stores = new Set(model.nodes.filter((node) => DATA_STORE_KIND.test(node.kind)).map((node) => node.id));
  return model.edges.filter((request) => request.directed && stores.has(request.targetId)
    && resolveRelationRole(request, kind).role === "call" && READ_ACTION.test(request.label || ""))
    .filter((request) => !model.edges.some((response) => response.directed
      && response.sourceId === request.targetId && response.targetId === request.sourceId
      && edgeRoleEvidence(model, kind, response).roles.includes("return")))
    .map((request): DiagramDiagnostic => ({
      code: "semantic-read-result-unverified", severity: "warning", elementIds: [request.id],
      message: `读取关系 ${request.id} 指向数据存储，但没有可核对的结果返回。若后续处理确实依赖读取结果，补充存储到请求方的有向 return，或 data 加 responseTo=${request.id}；不得仅用请求边或下游数据边冒充返回。若该操作无需返回，保留原结构和不确定性。`,
    }));
}
