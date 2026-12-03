interface Relation {
  id: string;
  kind: string;
  sourceId: string;
  targetId: string;
  directed: boolean;
  data?: Record<string, unknown>;
}

/** An explicitly paired response is not a new precedence constraint.
 * Require a real, reversed request; never infer pairing from text or names. */
export function pairedReturnIds(edges: Relation[]): Set<string> {
  const byId = new Map(edges.map(edge => [edge.id, edge]));
  const ids = new Set<string>();
  for (const edge of edges) {
    if (!edge.directed || (edge.data?.relationRole ?? edge.kind) !== "return") continue;
    if (edge.kind.toLowerCase() === "feedback" || edge.data?.channelIntent === "feedback") continue;
    const requestId = edge.data?.responseTo;
    const request = typeof requestId === "string" ? byId.get(requestId) : undefined;
    if (!request?.directed || request.id === edge.id || (request.data?.relationRole ?? request.kind) === "return") continue;
    if (request.kind.toLowerCase() === "feedback" || request.data?.channelIntent === "feedback") continue;
    if (request.sourceId === edge.targetId && request.targetId === edge.sourceId) ids.add(edge.id);
  }
  return ids;
}
