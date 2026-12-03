/** Normalize harmless model style drift and translate an unambiguous text label. */
export function normalizeSkeleton(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const element = normalizeStyle(value as Record<string, unknown>);
  // An icon or a standalone rectangle has no icon/label composite to arrange.
  // Leave its authored geometry and references intact. Valid composites and
  // unknown layout values still go through the strict schema.
  if (element.contentLayout === 'icon-left' || element.contentLayout === 'icon-top') {
    if (element.type === 'library' || (element.type === 'rectangle'
      && (!element.label || !Array.isArray(element.children) || element.children.length === 0))) {
      delete element.contentLayout;
    }
  }
  // Models also spell an absent arrowhead as "none". Preserve that explicit
  // absence as null (not undefined, which may select the converter's default).
  if (element.type === 'arrow' || element.type === 'line') {
    for (const key of ['startArrowhead', 'endArrowhead']) {
      if (element[key] === 'none') element[key] = null;
    }
  }
  // A channel on a declarative arrow has one possible owner. Preserve its
  // contents for strict connection validation; never choose between duplicates.
  if (element.type === 'arrow' && Object.hasOwn(element, 'channels') && element.connection
    && typeof element.connection === 'object' && !Array.isArray(element.connection)
    && !Object.hasOwn(element.connection, 'channels')) {
    element.connection = { ...element.connection, channels: element.channels };
    delete element.channels;
  }
  // Declarative connections own no authored geometry. Their measured origin is
  // computed later; a stray x/y is transport noise only when no path/vector or
  // explicit endpoint competes with that connection intent.
  if (element.type === 'arrow' && element.connection && !element.points && element.width === undefined
    && element.height === undefined && element.start === undefined && element.end === undefined) {
    element.x = 0; element.y = 0;
  }
  if (element.roundness && typeof element.roundness === 'object' && !Array.isArray(element.roundness)) {
    const roundness = element.roundness as Record<string, unknown>;
    if (roundness.type === '3') element.roundness = { ...roundness, type: 3 };
  }
  // An unbound two-point decorative line may repeat the transport's explicit
  // width/height vector. Use that declared vector only when every present
  // coordinate agrees; never infer a bound connector or a multi-vertex path.
  const points = element.points;
  if (element.type === 'line' && !element.start && !element.end && !element.angle
    && Array.isArray(points) && points.length === 2 && Array.isArray(points[0]) && Array.isArray(points[1])
    && points[0].length === 2 && points[1].length === 2 && points[0].every(value => value === 0)
    && typeof element.width === 'number' && typeof element.height === 'number'
    && Number.isFinite(element.width) && Number.isFinite(element.height)
    && points[1].some(value => value === null)
    && points[1].every((value, index) => value === null || value === (index === 0 ? element.width : element.height))) {
    element.points = [[0, 0], [element.width, element.height]];
  }
  if (element.label && typeof element.label === "object" && !Array.isArray(element.label)) {
    element.label = normalizeStyle(element.label as Record<string, unknown>);
  }
  // Closed shapes can express an absent outline without hiding their fill or label.
  // Text and connectors have different semantics, so keep validating those strictly.
  if (["rectangle", "ellipse", "diamond"].includes(String(element.type)) && element.strokeStyle === "none"
    && (element.strokeColor === undefined || typeof element.strokeColor === "string")) {
    const textColor = element.strokeColor ?? "#1e1e1e";
    element.strokeStyle = "solid";
    element.strokeColor = "transparent";
    if (element.label && typeof element.label === "object" && !Array.isArray(element.label)) {
      const caption = element.label as Record<string, unknown>;
      if (caption.strokeColor === undefined) element.label = { ...caption, strokeColor: textColor };
    }
  }
  if (element.text !== undefined && element.text !== null && typeof element.text !== 'string') return element;
  if (element.type !== "text" || (typeof element.text === "string" && element.text.trim())) return element;
  const label = element.label;
  if (!label || typeof label !== "object" || Array.isArray(label)) return element;
  const caption = label as Record<string, unknown>;
  if (typeof caption.text !== "string" || !caption.text.trim()) return element;
  const allowed = ["text", "fontSize", "fontFamily", "textAlign", "verticalAlign", "strokeColor"];
  if (Object.keys(caption).some(key => !allowed.includes(key))) return element;
  const { label: unused, ...result } = element;
  void unused;
  for (const key of allowed) if (result[key] === undefined && caption[key] !== undefined) result[key] = caption[key];
  result.text = caption.text;
  return result;
}

/** Apply the same hand-drawn font policy as the converter before strict validation. */
function normalizeStyle(source: Record<string, unknown>): Record<string, unknown> {
  const result = { ...source };
  const ranges = { strokeWidth: [0.5, 6], roughness: [0, 3], opacity: [0, 100] } as const;
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = result[key];
    if (typeof value === "number" && Number.isFinite(value)) result[key] = Math.min(max, Math.max(min, value));
  }
  if (typeof result.fontFamily === "number" && Number.isInteger(result.fontFamily) && result.fontFamily > 0) {
    result.fontFamily = result.fontFamily === 7 ? 7 : 5;
  }
  return result;
}
