const PREFIX = "%% AutoFlow title: ";

export function normalizeDiagramTitle(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** Reserved, single-line JSON metadata; no diagram nodes or YAML parser needed. */
export function mermaidTitle(code: string): string | undefined {
  const first = code.trimStart().split(/\r?\n/, 1)[0];
  if (!first.startsWith(PREFIX) || first.length > 2000) return undefined;
  try {
    const value: unknown = JSON.parse(first.slice(PREFIX.length));
    return typeof value === "string" ? normalizeDiagramTitle(value) || undefined : undefined;
  } catch { return undefined; }
}

export function mermaidDiagramBody(code: string): string {
  const trimmed = code.trim();
  return trimmed.replace(/^(?:%% AutoFlow title: [^\n]*(?:\n|$))+/, "").trim();
}

export function withMermaidTitle(code: string, title?: string): string {
  const normalized = title ? normalizeDiagramTitle(title) : mermaidTitle(code);
  const body = mermaidDiagramBody(code);
  return normalized ? `${PREFIX}${JSON.stringify(normalized)}\n${body}` : body;
}
