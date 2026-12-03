import type { SceneElement } from "./design";
import { pathHits, pathPoints } from './pathGeometry';
import { sceneObstacles, unrelatedObstacles } from './pathObstacles';
import { libraryInstanceId } from '../library/catalog';

export interface NativeReadabilityIssue {
  kind: "text-overlap" | "line-over-text" | "line-over-node";
  elementIds: [string, string];
}
type Point = [number, number];
type Box = { x: number; y: number; right: number; bottom: number };
const MAX_ISSUES = 50; // Bound diagnostic storage even for large imported scenes.

function textBox(element: SceneElement): Box | undefined {
  if (element.type !== "text" || !String(element.text ?? "").trim() || Number(element.angle || 0)) return;
  const x = Number(element.x), y = Number(element.y);
  const width = Number(element.width), height = Number(element.height);
  if (![x, y, width, height].every(Number.isFinite) || width <= 4 || height <= 4) return;
  // Ignore border touches; these are measured text bounds, not exact glyph ink.
  return { x: x + 2, y: y + 2, right: x + width - 2, bottom: y + height - 2 };
}

function crossesBox(a: Point, b: Point, box: Box): boolean {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) return false;
  let enter = 0, leave = 1;
  for (const [start, end, min, max] of [[a[0], b[0], box.x, box.right], [a[1], b[1], box.y, box.bottom]]) {
    const delta = end - start;
    if (Math.abs(delta) < 1e-9) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const first = (min - start) / delta, last = (max - start) / delta;
    enter = Math.max(enter, Math.min(first, last));
    leave = Math.min(leave, Math.max(first, last));
    if (enter >= leave) return false;
  }
  return leave > enter;
}

/** Advisory only: inspect measured primitives without modifying or rejecting a scene. */
export function inspectNativeReadability(elements: readonly SceneElement[], touchedIds?: ReadonlySet<string>): NativeReadabilityIssue[] {
  const visible = elements.filter(element => !element.isDeleted && element.opacity !== 0);
  const texts = visible.flatMap(element => {
    const box = textBox(element);
    return box ? [{ element, box }] : [];
  });
  const relevant = (a: SceneElement, b: SceneElement) => {
    const instance = libraryInstanceId(a);
    if (instance && instance === libraryInstanceId(b)) return false;
    return !touchedIds || [a.id, b.id, a.containerId, b.containerId]
      .some(id => typeof id === "string" && touchedIds.has(id));
  };
  const issues: NativeReadabilityIssue[] = [];
  for (let index = 0; index < texts.length; index++) {
    const a = texts[index];
    for (const b of texts.slice(index + 1)) {
      if (!relevant(a.element, b.element)) continue;
      if (a.box.x < b.box.right && b.box.x < a.box.right && a.box.y < b.box.bottom && b.box.y < a.box.bottom) {
        issues.push({ kind: "text-overlap", elementIds: [a.element.id, b.element.id] });
        if (issues.length === MAX_ISSUES) return issues;
      }
    }
  }
  for (const line of visible.filter(element => ["arrow", "line"].includes(element.type))) {
    // Elbows and rounded curves are recalculated by the editor; do not guess their rendered path.
    if (line.angle || line.elbowed || line.roundness || !Array.isArray(line.points)) continue;
    const points = (line.points as Point[]).map(([x, y]): Point => [Number(line.x) + x, Number(line.y) + y]);
    if (points.length < 2 || !points.flat().every(Number.isFinite)) continue;
    for (const { element, box } of texts) {
      if (element.containerId === line.id || !relevant(line, element)) continue;
      if (points.slice(1).some((point, index) => crossesBox(points[index], point, box))) {
        issues.push({ kind: "line-over-text", elementIds: [line.id, element.id] });
        if (issues.length === MAX_ISSUES) return issues;
      }
    }
  }
  const nodes = sceneObstacles(visible).filter(obstacle => obstacle.kind === 'node');
  for (const line of visible.filter(element => ['arrow', 'line'].includes(element.type))) {
    if (libraryInstanceId(line)) continue; // Icon artwork is not a diagram relationship.
    const points = pathPoints(line);
    if (!points) continue;
    for (const obstacle of unrelatedObstacles(line, nodes)) {
      // A character's leg passing behind its sock, or strokes inside a local
      // icon, are authored artwork rather than a relationship crossing a node.
      // Bound connectors and arrows retain the diagram crossing checks.
      const artwork=line.type==='line'&&!line.startBinding&&!line.endBinding&&Array.isArray(line.groupIds)
        &&Array.isArray(obstacle.element.groupIds)&&line.groupIds.some(id=>(obstacle.element.groupIds as unknown[]).includes(id));
      if(artwork)continue;
      if (!relevant(line, obstacle.element) || !pathHits(points, obstacle)) continue;
      issues.push({ kind: 'line-over-node', elementIds: [line.id, obstacle.id] });
      if (issues.length === MAX_ISSUES) return issues;
    }
  }
  return issues;
}

export function readabilityNotice(issues: readonly NativeReadabilityIssue[], elements: readonly SceneElement[] = []): string {
  if (!issues.length) return ""; // Absence of these warnings does not certify visual quality.
  const overlaps = issues.filter(issue => issue.kind === "text-overlap").length;
  const crossings = issues.filter(issue => issue.kind === 'line-over-text').length;
  const nodes = issues.filter(issue => issue.kind === 'line-over-node').length;
  const parts = [overlaps ? `${overlaps} 处文字重叠` : "", crossings ? `${crossings} 处连线经过文字` : "", nodes ? `${nodes} 处连线经过无关图形` : ""].filter(Boolean);
  const affected = new Set(issues.flatMap(issue => issue.elementIds));
  const labels = [...new Set(elements.filter(element => affected.has(element.id) && element.type === "text")
    .map(element => String(element.text).replace(/\s+/g, " ").slice(0, 24)))].slice(0, 3);
  const details = labels.length ? `涉及${labels.map(label => `“${label}”`).join("、")}。` : "";
  return `按实际元素边界检测到可能遮挡：${issues.length === MAX_ISSUES ? "至少 " : ""}${parts.join("、")}。${details}结果已保留，可在画布中调整；这不是整体视觉评分。`;
}
