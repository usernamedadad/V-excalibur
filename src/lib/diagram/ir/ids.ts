const VALID_PREFIX = /[^a-z0-9_-]/gi;

export function createSemanticId(prefix = "element"): string {
  const safePrefix = prefix.replace(VALID_PREFIX, "-").replace(/^-+|-+$/g, "").toLowerCase() || "element";
  const randomId = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replaceAll("-", "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${safePrefix}_${randomId.slice(0, 20)}`;
}

export function reserveSemanticId(preferred: string | undefined, usedIds: Set<string>, prefix = "element"): string {
  if (preferred && !usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  let id = createSemanticId(prefix);
  while (usedIds.has(id)) id = createSemanticId(prefix);
  usedIds.add(id);
  return id;
}
