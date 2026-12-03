import type { DiagramKind, DiagramSemanticModel } from "../ir/types";
import type { RelationRole } from "./relationRoles";
import { edgeRoleEvidence } from "./relationEvidence";

export interface RelationPathContract {
  roles: RelationRole[];
  maxHops: number;
  allowUndirected?: boolean;
}

/** Every hop must have an explicit compatible role. Neither containment nor zero hops counts. */
export function findRolePath(
  model: DiagramSemanticModel, kind: DiagramKind, sources: string[], targets: string[], contract: RelationPathContract,
): string[] | undefined {
  if (!Number.isInteger(contract.maxHops) || contract.maxHops < 1 || !sources.length || !targets.length) return undefined;
  const connectable = new Set([...model.nodes, ...model.containers].map((node) => node.id));
  const targetIds = new Set(targets.filter((id) => connectable.has(id)));
  const outgoing = new Map<string, { target: string; edgeId: string }[]>();
  const add = (source: string, target: string, edgeId: string) => {
    outgoing.set(source, [...(outgoing.get(source) || []), { target, edgeId }]);
  };
  for (const edge of model.edges) {
    const evidence = edgeRoleEvidence(model, kind, edge);
    if (!connectable.has(edge.sourceId) || !connectable.has(edge.targetId)
      || !evidence.roles.some((role) => contract.roles.includes(role)) || (!edge.directed && !contract.allowUndirected)) continue;
    add(edge.sourceId, edge.targetId, edge.id);
    if (!edge.directed) add(edge.targetId, edge.sourceId, edge.id);
  }
  const queue = sources.filter((id) => connectable.has(id)).map((id) => ({ id, path: [] as string[] }));
  const visited = new Set(queue.map((item) => item.id));
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    if (current.path.length >= contract.maxHops) continue;
    for (const next of outgoing.get(current.id) || []) {
      const path = [...current.path, next.edgeId];
      if (targetIds.has(next.target)) return path;
      if (visited.has(next.target)) continue;
      visited.add(next.target);
      queue.push({ id: next.target, path });
    }
  }
  return undefined;
}
