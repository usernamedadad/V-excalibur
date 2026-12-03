interface OrderedMessage {
  id: string;
  kind: string;
  sourceId: string;
  targetId: string;
  data?: Record<string, unknown>;
}

export function messageOrder(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  if (typeof value === "string" && !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

// Stable sorting preserves input order when order is missing or tied.
export function orderMessages<T extends OrderedMessage>(edges: T[]): T[] {
  return [...edges].sort((left, right) =>
    (messageOrder(left.data?.order) ?? Infinity) - (messageOrder(right.data?.order) ?? Infinity));
}

// Each return consumes the most recent outstanding reverse-direction call.
export function matchMessageReturns<T extends OrderedMessage>(ordered: T[]): Map<string, T> {
  const pending = new Map<string, T[]>();
  const returns = new Map<string, T>();
  for (const edge of ordered) {
    const kind = edge.kind.toLowerCase();
    if (kind === "return") {
      const call = pending.get(JSON.stringify([edge.targetId, edge.sourceId]))?.pop();
      if (call) returns.set(call.id, edge);
      continue;
    }
    if (!/^(?:call|async|create)$/.test(kind)) continue;
    const key = JSON.stringify([edge.sourceId, edge.targetId]);
    const stack = pending.get(key) ?? [];
    stack.push(edge);
    pending.set(key, stack);
  }
  return returns;
}
