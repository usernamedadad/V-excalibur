import { containsRect, rectsOverlap } from "./geometry";
import type { QualityDiagnostic, QualityMetrics, QualityNode, QualityScene, Rect } from "./types";
import { visualReadingOrder } from "./readingOrder";

type StructureMetrics = Pick<QualityMetrics,
  | "labelCollisionCount"
  | "alignmentDeviationCount"
  | "spacingDeviationCount"
  | "groupingViolationCount"
  | "readingOrderViolationCount">;

export interface StructuralQualityResult {
  metrics: StructureMetrics;
  diagnostics: QualityDiagnostic[];
}

export function evaluateStructuralQuality(scene: QualityScene): StructuralQualityResult {
  const diagnostics: QualityDiagnostic[] = [];
  const metrics: StructureMetrics = {
    labelCollisionCount: labelCollisions(scene, diagnostics),
    alignmentDeviationCount: alignmentDeviations(scene, diagnostics),
    spacingDeviationCount: spacingDeviations(scene, diagnostics),
    groupingViolationCount: groupingViolations(scene, diagnostics),
    readingOrderViolationCount: readingOrderViolations(scene, diagnostics),
  };
  return { metrics, diagnostics };
}

function labelCollisions(scene: QualityScene, diagnostics: QualityDiagnostic[]): number {
  const labels = scene.edges
    .filter((edge) => edge.labelBounds)
    .map((edge) => ({ id: edge.id, bounds: edge.labelBounds! }));
  let count = 0;
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index];
    for (const node of scene.nodes) {
      if (!rectsOverlap(label.bounds, node.bounds)) continue;
      count += 1;
      diagnostics.push(warning("label-collision", [label.id, node.id], "连线标签与节点发生碰撞"));
    }
    for (const other of labels.slice(index + 1)) {
      if (!rectsOverlap(label.bounds, other.bounds)) continue;
      count += 1;
      diagnostics.push(warning("label-collision", [label.id, other.id], "连线标签发生碰撞"));
    }
  }
  return count;
}

function alignmentDeviations(scene: QualityScene, diagnostics: QualityDiagnostic[]): number {
  const ranked = groupBy(scene.nodes.filter((node) => node.rank !== undefined), (node) =>
    `${node.containerId ?? "root"}:${node.rank}`);
  let count = 0;
  for (const nodes of ranked.values()) {
    if (nodes.length < 2) continue;
    const positions = nodes.map((node) => alignmentCoordinate(node, scene.direction)).sort(numeric);
    const center = median(positions);
    const deviating = nodes.filter((node) => Math.abs(alignmentCoordinate(node, scene.direction) - center) > 8);
    if (!deviating.length) continue;
    count += deviating.length;
    diagnostics.push(warning(
      "alignment-deviation",
      deviating.map((node) => node.id),
      "同层节点未保持对齐",
    ));
  }
  return count;
}

function spacingDeviations(scene: QualityScene, diagnostics: QualityDiagnostic[]): number {
  const ranked = groupBy(scene.nodes.filter((node) => node.rank !== undefined), (node) =>
    `${node.containerId ?? "root"}:${node.rank}`);
  let count = 0;
  for (const nodes of ranked.values()) {
    if (nodes.length < 3) continue;
    const horizontalFlow = scene.direction === "LR" || scene.direction === "RL";
    const ordered = [...nodes].sort((left, right) => secondaryStart(left.bounds, horizontalFlow)
      - secondaryStart(right.bounds, horizontalFlow));
    const gaps = ordered.slice(0, -1).map((node, index) => secondaryStart(ordered[index + 1].bounds, horizontalFlow)
      - secondaryEnd(node.bounds, horizontalFlow));
    const typical = median([...gaps].sort(numeric));
    const threshold = Math.max(12, Math.abs(typical) * 0.35);
    gaps.forEach((gap, index) => {
      if (Math.abs(gap - typical) <= threshold) return;
      count += 1;
      diagnostics.push(warning(
        "spacing-deviation",
        [ordered[index].id, ordered[index + 1].id],
        "同组节点间距不一致",
      ));
    });
  }
  return count;
}

function groupingViolations(scene: QualityScene, diagnostics: QualityDiagnostic[]): number {
  const containers = scene.containers ?? [];
  const byId = new Map(containers.map((container) => [container.id, container]));
  let count = 0;
  for (const container of containers) {
    if (!container.containerId) continue;
    const parent = byId.get(container.containerId);
    if (parent && containsRect(parent.bounds, container.bounds)) continue;
    count += 1;
    diagnostics.push(warning("grouping-violation", [container.id, container.containerId], "子模块超出父模块"));
  }
  for (let index = 0; index < containers.length; index += 1) {
    const container = containers[index];
    for (const other of containers.slice(index + 1)) {
      if (container.containerId !== other.containerId || !rectsOverlap(container.bounds, other.bounds)) continue;
      count += 1;
      diagnostics.push(warning("grouping-violation", [container.id, other.id], "同级模块发生重叠"));
    }
  }
  return count;
}

function readingOrderViolations(scene: QualityScene, diagnostics: QualityDiagnostic[]): number {
  const orderedNodes = scene.nodes.filter((node) => node.order !== undefined);
  const groups = groupBy(orderedNodes, (node) => node.containerId ?? "root");
  let count = 0;
  for (const nodes of groups.values()) {
    const expected = [...nodes].sort((left, right) => left.order! - right.order! || left.id.localeCompare(right.id));
    const actualIndex = new Map(visualReadingOrder(nodes, scene)
      .map((node, index) => [node.id, index]));
    for (let index = 1; index < expected.length; index += 1) {
      const previous = expected[index - 1];
      const current = expected[index];
      if ((actualIndex.get(previous.id) ?? 0) <= (actualIndex.get(current.id) ?? 0)) continue;
      count += 1;
      diagnostics.push(warning("reading-order-violation", [previous.id, current.id], "节点视觉顺序偏离构图阅读顺序"));
    }
  }
  return count;
}

function alignmentCoordinate(node: QualityNode, direction: QualityScene["direction"]): number {
  return direction === "LR" || direction === "RL" ? node.bounds.x : node.bounds.y;
}

function secondaryStart(rect: Rect, horizontalFlow: boolean): number {
  return horizontalFlow ? rect.y : rect.x;
}

function secondaryEnd(rect: Rect, horizontalFlow: boolean): number {
  return secondaryStart(rect, horizontalFlow) + (horizontalFlow ? rect.height : rect.width);
}

function median(values: number[]): number {
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : ((values[middle - 1] ?? 0) + (values[middle] ?? 0)) / 2;
}

function numeric(left: number, right: number): number {
  return left - right;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function warning(code: QualityDiagnostic["code"], elementIds: string[], message: string): QualityDiagnostic {
  return { code, elementIds, message, severity: "warning" };
}
