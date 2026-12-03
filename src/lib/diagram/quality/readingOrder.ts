import type { QualityNode, QualityScene } from "./types";

/** Compare semantic order with observed geometry, not with a saved node list.
 * Only regions actually folded by the layout engine use alternating rows. */
export function visualReadingOrder(nodes: QualityNode[], scene: QualityScene): QualityNode[] {
  const region = nodes[0]?.containerId;
  const layout = region ? scene.readingLayouts?.[region] : undefined;
  const direction = layout?.direction ?? scene.direction;
  if (!layout?.folded || !["LR", "RL"].includes(direction ?? "")) {
    return [...nodes].sort((left, right) => compare(left, right, direction));
  }
  const bands: { top: number; bottom: number; nodes: QualityNode[] }[] = [];
  for (const node of [...nodes].sort((a, b) => a.bounds.y - b.bounds.y)) {
    const band = bands[bands.length - 1];
    if (band && node.bounds.y < band.bottom) {
      band.nodes.push(node);
      band.bottom = Math.max(band.bottom, node.bounds.y + node.bounds.height);
    } else bands.push({ top: node.bounds.y, bottom: node.bounds.y + node.bounds.height, nodes: [node] });
  }
  return bands.flatMap((band, index) => {
    const reverse = (index % 2 === 1) !== (direction === "RL");
    return band.nodes.sort((a, b) => (a.bounds.x - b.bounds.x) * (reverse ? -1 : 1)
      || a.bounds.y - b.bounds.y || a.id.localeCompare(b.id));
  });
}

function compare(left: QualityNode, right: QualityNode, direction: QualityScene["direction"]): number {
  const horizontal = direction === "LR" || direction === "RL";
  const reverse = direction === "RL" || direction === "BT" ? -1 : 1;
  const primary = horizontal ? left.bounds.x - right.bounds.x : left.bounds.y - right.bounds.y;
  const secondary = horizontal ? left.bounds.y - right.bounds.y : left.bounds.x - right.bounds.x;
  return primary * reverse || secondary || left.id.localeCompare(right.id);
}
