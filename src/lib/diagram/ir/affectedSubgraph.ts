import type { DiagramDocument } from "./types";
import type { DiagramSemanticOperation } from "./diff";

export function findAffectedSubgraph(
  before: DiagramDocument,
  after: DiagramDocument,
  operations: DiagramSemanticOperation[],
): string[] {
  const affected = new Set<string>();
  for (const operation of operations) addOperationSeeds(operation, affected);
  expandRelations(before, affected);
  expandRelations(after, affected);
  expandContainers(before, affected);
  expandContainers(after, affected);
  return [...affected].sort();
}

function addOperationSeeds(operation: DiagramSemanticOperation, affected: Set<string>) {
  if ("id" in operation) affected.add(operation.id);
  if (operation.op === "add-node") affected.add(operation.node.id);
  if (operation.op === "add-container") affected.add(operation.container.id);
  if (operation.op === "add-edge") addEdge(operation.edge, affected);
  if (operation.op === "update-edge" && operation.changes.sourceId) affected.add(operation.changes.sourceId);
  if (operation.op === "update-edge" && operation.changes.targetId) affected.add(operation.changes.targetId);
  if (operation.op === "set-order") operation.ids.forEach((id) => affected.add(id));
}

function addEdge(edge: { id: string; sourceId: string; targetId: string }, affected: Set<string>) {
  affected.add(edge.id);
  affected.add(edge.sourceId);
  affected.add(edge.targetId);
}

function expandRelations(document: DiagramDocument, affected: Set<string>) {
  for (const edge of document.semantic.edges) {
    if (!affected.has(edge.id) && !affected.has(edge.sourceId) && !affected.has(edge.targetId)) continue;
    addEdge(edge, affected);
  }
}

function expandContainers(document: DiagramDocument, affected: Set<string>) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const element of [...document.semantic.containers, ...document.semantic.nodes]) {
      if (!element.parentId) continue;
      if (affected.has(element.id) && !affected.has(element.parentId)) {
        affected.add(element.parentId);
        changed = true;
      }
      if (affected.has(element.parentId) && !affected.has(element.id)) {
        affected.add(element.id);
        changed = true;
      }
    }
  }
}
