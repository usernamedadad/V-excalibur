import type { SceneStyle } from "@/lib/scene/types";
import type { VisualDocument, VisualPart } from "./types";

const STYLE_KEYS = new Set(["backgroundColor", "strokeColor", "strokeWidth", "strokeStyle",
  "fillStyle", "roughness", "opacity", "roundness"]);

export function assertVisualDocument(document: VisualDocument): void {
  if (document.schemaVersion !== 1 || !document.id || !document.title.trim()) {
    throw new Error("Invalid VisualDocument identity");
  }
  if (!Number.isSafeInteger(document.revision) || document.revision < 0
    || !positive(document.width) || !positive(document.height)) {
    throw new Error("Invalid VisualDocument revision or bounds");
  }
  if (!["simplified", "balanced", "detailed"].includes(document.abstraction.level)) {
    throw new Error("Invalid visual abstraction level");
  }
  for (const budget of [document.abstraction.maxParts, document.abstraction.maxPathPoints]) {
    if (budget !== undefined && (!Number.isSafeInteger(budget) || budget < 1)) {
      throw new Error("Invalid visual abstraction budget");
    }
  }
  if (document.abstraction.maxParts !== undefined && document.parts.length > document.abstraction.maxParts) {
    throw new Error("VisualDocument part budget exceeded");
  }

  const features = new Map(document.features.map((feature) => [feature.id, feature]));
  if (features.size !== document.features.length || document.features.some((feature) => !feature.id
    || !feature.description.trim() || !["identity", "structure"].includes(feature.kind)
    || typeof feature.required !== "boolean" || !validFeatureGeometry(feature.geometry))) {
    throw new Error("Invalid or duplicate visual feature");
  }
  assertVisualEvidence(document);
  assertVisualAttachments(document, features);
  const parts = new Map(document.parts.map((part) => [part.id, part]));
  if (parts.size !== document.parts.length || parts.has("")) throw new Error("Invalid or duplicate visual part");
  const covered = new Set<string>();
  const instanceBindings = new Map<string, string>();
  for (const part of document.parts) {
    if (part.angle !== undefined && !Number.isFinite(part.angle)) throw new Error(`Invalid visual rotation: ${part.id}`);
    assertPart(part, document.abstraction.maxPathPoints);
    if (part.instanceId !== undefined) {
      if (typeof part.instanceId !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(part.instanceId)) {
        throw new Error(`Invalid visual instance ID: ${part.id}`);
      }
      const binding = `${part.role}:${[...part.featureIds].sort().join(",")}`;
      if (instanceBindings.has(part.instanceId) && instanceBindings.get(part.instanceId) !== binding) {
        throw new Error(`Inconsistent visual instance mapping: ${part.instanceId}`);
      }
      instanceBindings.set(part.instanceId, binding);
    }
    if (part.parentId && !parts.has(part.parentId)) throw new Error(`Missing visual parent: ${part.parentId}`);
    if (hasCycle(part, parts)) throw new Error(`Cyclic visual hierarchy: ${part.id}`);
    for (const id of part.featureIds) {
      const feature = features.get(id);
      if (!feature) throw new Error(`Unknown visual feature: ${id}`);
      if (feature.required && feature.kind !== part.role) {
        throw new Error(`Required visual feature has wrong part role: ${id}`);
      }
      covered.add(id);
    }
  }
  for (const feature of document.features) {
    if (feature.required && !covered.has(feature.id)) throw new Error(`Required visual feature omitted: ${feature.id}`);
  }
}

function assertVisualAttachments(
  document: VisualDocument, features: Map<string, VisualDocument["features"][number]>,
): void {
  const attachments = document.attachments || [];
  const observations = new Map(document.observations?.map((item) => [item.id, item]));
  if (attachments.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
    throw new Error("Invalid visual attachment");
  }
  if (new Set(attachments.map((item) => item.id)).size !== attachments.length) {
    throw new Error("Duplicate visual attachment");
  }
  for (const item of attachments) {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some((key) => !["id", "kind", "fromFeatureId", "toFeatureId", "observationId"].includes(key))
      || !item.id || item.kind !== "attached" || !features.has(item.fromFeatureId)
      || !features.has(item.toFeatureId) || item.fromFeatureId === item.toFeatureId
      || observations.get(item.observationId)?.basis !== "observed") {
      throw new Error(`Invalid visual attachment: ${item.id}`);
    }
  }
}

function assertVisualEvidence(document: VisualDocument): void {
  const sources = document.sources || [];
  const observations = document.observations || [];
  const sourceIds = new Set(sources.map((source) => source.id));
  const sourceKinds = new Map(sources.map((source) => [source.id, source.kind]));
  const observationIds = new Set(observations.map((observation) => observation.id));
  if (sourceIds.size !== sources.length || observationIds.size !== observations.length) {
    throw new Error("Duplicate visual source or observation");
  }
  for (const source of sources) {
    if (!source.id || !source.name.trim() || !["text", "image", "document", "link"].includes(source.kind)
      || (source.assetId !== undefined && !source.assetId.trim())
      || (source.contentHash !== undefined && !/^[a-f0-9]{64}$/.test(source.contentHash))
      || (source.kind === "link" && !source.url)
      || (source.kind === "image" && !source.assetId && !source.url && !source.contentHash)) {
      throw new Error(`Invalid visual source: ${source.id}`);
    }
    if (source.url !== undefined) {
      try {
        const url = new URL(source.url);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
      } catch {
        throw new Error(`Invalid visual source URL: ${source.id}`);
      }
    }
  }
  for (const observation of observations) {
    if (!observation.id || !sourceIds.has(observation.sourceId) || !observation.description.trim()
      || !["observed", "inferred"].includes(observation.basis)
      || (observation.excerpt !== undefined && !observation.excerpt.trim())) {
      throw new Error(`Invalid visual observation: ${observation.id}`);
    }
    const region = observation.region;
    if (region && (sourceKinds.get(observation.sourceId) !== "image"
      || ![region.x, region.y, region.width, region.height].every(Number.isFinite)
      || region.x < 0 || region.y < 0 || region.width <= 0 || region.height <= 0
      || region.x + region.width > 1 || region.y + region.height > 1)) {
      throw new Error(`Invalid visual observation region: ${observation.id}`);
    }
  }
  for (const feature of document.features) {
    const evidenceIds = feature.evidenceIds || [];
    if (new Set(evidenceIds).size !== evidenceIds.length
      || evidenceIds.some((id) => !observationIds.has(id))
      || (sources.length > 0 && feature.required && evidenceIds.length === 0)
      || (feature.geometry && !observations.some((observation) => evidenceIds.includes(observation.id)
        && observation.basis === "observed"))) {
      throw new Error(`Missing or invalid visual feature evidence: ${feature.id}`);
    }
  }
}

function validFeatureGeometry(geometry: VisualDocument["features"][number]["geometry"]): boolean {
  if (geometry === undefined) return true;
  if (!geometry || typeof geometry !== "object" || Array.isArray(geometry)) return false;
  const keys = Object.keys(geometry);
  return keys.length > 0 && keys.every((key) => key === "axis" || key === "continuous")
    && (geometry.axis === undefined || ["horizontal", "vertical", "diagonal"].includes(geometry.axis))
    && (geometry.continuous === undefined || typeof geometry.continuous === "boolean");
}

function assertPart(part: VisualPart, maxPathPoints?: number): void {
  if (part.groupIds !== undefined && (!Array.isArray(part.groupIds)
    || part.groupIds.some((id) => typeof id !== "string" || !id || id.length > 120)
    || new Set(part.groupIds).size !== part.groupIds.length)) {
    throw new Error(`Invalid visual part groups: ${part.id}`);
  }
  if (!["identity", "structure", "decoration"].includes(part.role)) {
    throw new Error(`Invalid visual part role: ${part.id}`);
  }
  if (!Array.isArray(part.featureIds) || part.featureIds.some((id) => typeof id !== "string" || !id)) {
    throw new Error(`Invalid visual part features: ${part.id}`);
  }
  const primitive = part.primitive;
  assertStyle(part.style);
  if (!primitive || !["shape", "text", "path"].includes(primitive.kind)) {
    throw new Error(`Invalid visual primitive: ${part.id}`);
  }
  if (primitive.kind === "path") {
    if (primitive.points.length < 2 || (maxPathPoints !== undefined && primitive.points.length > maxPathPoints)
      || primitive.points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))
      || (primitive.closed !== undefined && typeof primitive.closed !== "boolean")) {
      throw new Error(`Invalid visual path: ${part.id}`);
    }
    const uniquePoints = new Set(primitive.points.map((point) => `${point.x},${point.y}`));
    if (primitive.closed && uniquePoints.size < 3) throw new Error(`Invalid closed visual path: ${part.id}`);
    if (part.style?.backgroundColor && part.style.backgroundColor !== "transparent" && !primitive.closed) {
      throw new Error(`Filled visual path must be closed: ${part.id}`);
    }
  } else if (![primitive.x, primitive.y].every(Number.isFinite)) {
    throw new Error(`Invalid visual position: ${part.id}`);
  } else if (primitive.kind === "shape" && (!["rectangle", "ellipse", "diamond"].includes(primitive.shape)
    || !positive(primitive.width) || !positive(primitive.height))) {
    throw new Error(`Invalid visual shape: ${part.id}`);
  } else if (primitive.kind === "text" && (!primitive.text.trim()
    || (primitive.fontSize !== undefined && !positive(primitive.fontSize)))) {
    throw new Error(`Invalid visual text: ${part.id}`);
  }
}

function assertStyle(style?: SceneStyle): void {
  if (style === undefined) return;
  if (!style || typeof style !== "object" || Array.isArray(style)
    || Object.keys(style).some((key) => !STYLE_KEYS.has(key))) throw new Error("Invalid visual part style");
  if ([style.backgroundColor, style.strokeColor].some((color) =>
    color !== undefined && (typeof color !== "string" || !color.trim() || color.length > 80))) {
    throw new Error("Invalid visual part color");
  }
  if ([style.strokeWidth, style.roughness, style.opacity].some((value) =>
    value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0))) {
    throw new Error("Invalid visual part style value");
  }
  if (style.strokeStyle !== undefined && !["solid", "dashed", "dotted"].includes(style.strokeStyle)) {
    throw new Error("Invalid visual stroke style");
  }
  if (style.fillStyle !== undefined && !["solid", "hachure", "cross-hatch"].includes(style.fillStyle)) {
    throw new Error("Invalid visual fill style");
  }
  if (style.roundness !== undefined && (!style.roundness || typeof style.roundness !== "object"
    || !Number.isFinite(style.roundness.type))) throw new Error("Invalid visual roundness");
}

function hasCycle(part: VisualPart, parts: Map<string, VisualPart>): boolean {
  const seen = new Set([part.id]);
  let parentId = part.parentId;
  while (parentId) {
    if (seen.has(parentId)) return true;
    seen.add(parentId);
    parentId = parts.get(parentId)?.parentId;
  }
  return false;
}

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}
