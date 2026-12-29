const NOISE_KEYS = [
  'version', 'versionNonce', 'isDeleted', 'seed', 'updated', 'index', 'link', 'locked',
  'boundElements', 'containerId', 'originalText', 'autoResize', 'lineHeight', 'fontWeight',
  'elbowed', 'customData', 'baseline', 'startBinding', 'endBinding', 'borderRadius',
  'lastCommittedPoint', 'scale', 'status',
] as const;
const NULLABLE_KEYS = new Set([
  'frameId', 'roundness', 'motion', 'start', 'end', 'startArrowhead', 'endArrowhead',
]);
const LABEL_NOISE_KEYS = [
  'fontWeight', 'lineHeight', 'originalText', 'autoResize', 'version', 'seed',
  'isDeleted', 'id', 'x', 'y', 'width', 'height', 'containerId',
] as const;

function hasValidConnectionEndpoints(connection: unknown): boolean {
  if (!connection || typeof connection !== 'object' || Array.isArray(connection)) return false;
  const c = connection as { start?: { id?: unknown }; end?: { id?: unknown } };
  return typeof c.start?.id === 'string' && c.start.id.trim().length > 0
    && typeof c.end?.id === 'string' && c.end.id.trim().length > 0
    && c.start.id !== c.end.id;
}

/** Normalize harmless model style drift and translate unambiguous text/geometry aliases. */
export function normalizeSkeleton(value: unknown): unknown {
  return normalizeSkeletonImpl(value, false);
}

/** Tolerant variant used by live streaming and final-pass recovery. */
export function normalizeTolerantSkeleton(value: unknown): unknown {
  return normalizeSkeletonImpl(value, true);
}

function normalizeSkeletonImpl(value: unknown, isTolerant: boolean): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const raw: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const key of NOISE_KEYS) delete raw[key];
  for (const [key, entry] of Object.entries(raw)) {
    if (entry === null && !NULLABLE_KEYS.has(key)) delete raw[key];
  }
  const element = normalizeStyle(raw);

  if (isTolerant && element.type === 'frame' && element.children === undefined) element.children = [];
  if (isTolerant && element.type === 'text') {
    if (typeof element.width === 'number' && element.width <= 0) delete element.width;
    if (typeof element.height === 'number' && element.height <= 0) delete element.height;
  }
  if (isTolerant && Object.hasOwn(element, 'cardContent') && element.cardContent && typeof element.cardContent === 'object') {
    if (Array.isArray(element.children) && element.children.length === 0) delete element.children;
    if (element.label) delete element.label;
  }

  // Normalize common fillStyle/backgroundColor/roundness aliases models emit.
  if (element.fillStyle === 'zigzag' || element.fillStyle === 'dots') element.fillStyle = 'hachure';
  if (element.fillStyle === 'none') {
    element.fillStyle = 'solid';
    if (element.backgroundColor === undefined) element.backgroundColor = 'transparent';
  }
  if (element.backgroundColor === '') element.backgroundColor = 'transparent';
  if (element.roundness === false) element.roundness = null;
  else if (element.roundness === true || element.roundness === 2 || element.roundness === 3) {
    element.roundness = { type: 3 };
  } else if (element.roundness && typeof element.roundness === 'object' && !Array.isArray(element.roundness)) {
    const roundness = element.roundness as Record<string, unknown>;
    if (roundness.type === '3' || roundness.type === '2') element.roundness = { ...roundness, type: Number(roundness.type) };
  }

  // An icon or a standalone rectangle has no icon/label composite to arrange.
  if (element.contentLayout === 'icon-left' || element.contentLayout === 'icon-top') {
    if (element.type === 'library'
      || (element.type === 'rectangle'
        && (!element.label || !Array.isArray(element.children) || element.children.length === 0))) {
      delete element.contentLayout;
    }
  }
  // Models also spell an absent arrowhead as "none" or "" or default as "open".
  if (element.type === 'arrow' || element.type === 'line') {
    for (const key of ['startArrowhead', 'endArrowhead']) {
      if (element[key] === 'none' || element[key] === '') element[key] = null;
      else if (element[key] === 'open' || element[key] === 'default') element[key] = 'arrow';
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
  // Declarative arrows with complete endpoints own no authored geometry:
  // in tolerant streaming mode, strip habitual redundant geometry/caption fields.
  if (isTolerant && element.type === 'arrow' && hasValidConnectionEndpoints(element.connection)) {
    if (!('label' in element) && typeof element.text === 'string' && element.text.trim()) {
      const label: Record<string, unknown> = {};
      for (const key of ['text', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign']) {
        if (key in element) { label[key] = element[key]; delete element[key]; }
      }
      element.label = label;
    }
    element.x = 0; element.y = 0;
    for (const key of ['points', 'width', 'height', 'start', 'end', 'angle', 'roundness']) delete element[key];
  } else if (element.type === 'arrow' && element.connection && !element.points && element.width === undefined
    && element.height === undefined && element.start === undefined && element.end === undefined) {
    element.x = 0; element.y = 0;
  }
  if (isTolerant && (element.type === 'arrow' || element.type === 'line') && !element.connection) {
    // Normalize explicit start/end bindings that include extra Excalidraw fields like side/focus/gap/elementId.
    for (const key of ['start', 'end'] as const) {
      const binding = element[key];
      if (binding && typeof binding === 'object' && !Array.isArray(binding)) {
        const rawBinding = binding as Record<string, unknown>;
        const targetId = typeof rawBinding.id === 'string' && rawBinding.id.trim()
          ? rawBinding.id.trim()
          : typeof rawBinding.elementId === 'string' && rawBinding.elementId.trim()
            ? rawBinding.elementId.trim()
            : undefined;
        element[key] = targetId ? { id: targetId } : null;
      }
    }
    // Downsample overly dense hand-drawn polylines (>40 vertices) while preserving endpoints.
    if (Array.isArray(element.points) && element.points.length > 40) {
      const pts = element.points;
      const sampled: unknown[] = [pts[0]];
      const step = (pts.length - 1) / 39;
      for (let i = 1; i < 39; i++) sampled.push(pts[Math.round(i * step)]);
      sampled.push(pts[pts.length - 1]);
      element.points = sampled;
    }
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
  if ((element.type === 'arrow' || element.type === 'line') && !element.connection
    && Array.isArray(element.points) && element.points.length === 1
    && Array.isArray(element.points[0]) && element.points[0].length === 2
    && typeof element.width === 'number' && typeof element.height === 'number'
    && Number.isFinite(element.width) && Number.isFinite(element.height)) {
    element.points = [[0, 0], [element.width, element.height]];
  }
  // Shapes frequently receive top-level `text` instead of `label:{text}`.
  if (['rectangle', 'ellipse', 'diamond'].includes(String(element.type)) && typeof element.text === 'string') {
    if (element.label === undefined && element.text.trim()) {
      const migrated: Record<string, unknown> = { text: element.text };
      for (const key of ['fontSize', 'fontFamily', 'textAlign', 'verticalAlign']) {
        if (element[key] !== undefined) { migrated[key] = element[key]; delete element[key]; }
      }
      element.label = migrated;
      delete element.text;
    } else if (element.label && typeof element.label === 'object' && !Array.isArray(element.label)) {
      const labelText = (element.label as { text?: unknown }).text;
      if (!element.text.trim() || (typeof labelText === 'string' && labelText.trim() === element.text.trim())) {
        delete element.text;
      }
    }
  }
  if (isTolerant && typeof element.strokeColorLabel === 'string' && element.label &&
    typeof element.label === 'object' && !Array.isArray(element.label) &&
    (!('strokeColor' in element.label) || element.label.strokeColor === element.strokeColorLabel)) {
    element.label = { ...element.label, strokeColor: element.strokeColorLabel };
    delete element.strokeColorLabel;
  }
  if (element.label && typeof element.label === "object" && !Array.isArray(element.label)) {
    const cleanLabel: Record<string, unknown> = { ...(element.label as Record<string, unknown>) };
    for (const key of LABEL_NOISE_KEYS) delete cleanLabel[key];
    for (const [key, entry] of Object.entries(cleanLabel)) {
      if (entry === null) delete cleanLabel[key];
    }
    element.label = normalizeStyle(cleanLabel);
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
