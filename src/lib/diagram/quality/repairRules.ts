import type { LayoutContainer, LayoutGraph, LayoutNode } from "../layout/types";
import { rectsOverlap } from "./geometry";

const NODE_PADDING_X = 36;
const NODE_PADDING_Y = 12;

export function expandTextOverflowNodes(graph: LayoutGraph): LayoutGraph {
  const nodes = graph.nodes.map((node) => {
    const requiredHeight = node.sections.reduce((sum, section) => sum + section.height, 0) + (node.presentation === "item" ? 0 : NODE_PADDING_Y);
    return requiredHeight > node.height ? { ...node, height: Math.ceil(requiredHeight) } : node;
  });
  return { ...graph, nodes };
}

export function separateOverlappingNodes(graph: LayoutGraph): LayoutGraph {
  const nodes = graph.nodes.map((node) => ({ ...node })).sort((left, right) => left.id.localeCompare(right.id));
  const horizontalFlow = graph.direction === "LR" || graph.direction === "RL";
  const gap = Math.max(24, Math.min(graph.horizontalGap, graph.verticalGap) / 2);

  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (let index = 0; index < nodes.length; index += 1) {
      for (const other of nodes.slice(index + 1)) {
        const node = nodes[index];
        if (node.parentId !== other.parentId || !rectsOverlap(node, other)) continue;
        const movable = chooseMovableNode(node, other);
        if (!movable) continue;
        if (horizontalFlow) movable.y = Math.max(node.y + node.height, other.y + other.height) + gap;
        else movable.x = Math.max(node.x + node.width, other.x + other.width) + gap;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const order = new Map(nodes.map((node) => [node.id, node]));
  return { ...graph, nodes: graph.nodes.map((node) => order.get(node.id)!) };
}

export function expandContainersToContents(graph: LayoutGraph): LayoutGraph {
  const containers = graph.containers.map((container) => ({ ...container }));
  const byId = new Map(containers.map((container) => [container.id, container]));
  const ordered = [...containers].sort((left, right) => containerDepth(right, byId) - containerDepth(left, byId));

  for (const container of ordered) {
    const childNodes = graph.nodes.filter((node) => node.parentId === container.id);
    const childContainers = containers.filter((item) => item.parentId === container.id);
    const children = [...childNodes, ...childContainers];
    if (!children.length) continue;
    fitContainer(container, children, graph.containerPadding);
  }
  return { ...graph, containers };
}

export function textBoundsForNode(node: LayoutNode) {
  if (node.presentation === "item") return { x: node.x, y: node.y, width: node.width, height: node.height };
  return {
    x: node.x + NODE_PADDING_X / 2,
    y: node.y + NODE_PADDING_Y / 2,
    width: Math.max(0, node.width - NODE_PADDING_X),
    height: node.sections.reduce((sum, section) => sum + section.height, 0),
  };
}

function chooseMovableNode(left: LayoutNode, right: LayoutNode): LayoutNode | null {
  if (left.positionLocked && right.positionLocked) return null;
  if (left.positionLocked) return right;
  if (right.positionLocked) return left;
  return right;
}

function fitContainer(
  container: LayoutContainer,
  children: { x: number; y: number; width: number; height: number }[],
  padding: number,
) {
  const minX = Math.min(...children.map((child) => child.x)) - padding;
  const minY = Math.min(...children.map((child) => child.y)) - padding - container.titleHeight;
  const maxX = Math.max(...children.map((child) => child.x + child.width)) + padding;
  const maxY = Math.max(...children.map((child) => child.y + child.height)) + padding;
  const x = container.positionLocked ? container.x : Math.min(container.x, minX);
  const y = container.positionLocked ? container.y : Math.min(container.y, minY);
  container.x = x;
  container.y = y;
  container.width = Math.max(container.width, maxX - x);
  container.height = Math.max(container.height, maxY - y);
}

function containerDepth(container: LayoutContainer, containers: Map<string, LayoutContainer>): number {
  let depth = 0;
  let parentId = container.parentId;
  while (parentId && depth < containers.size) {
    depth += 1;
    parentId = containers.get(parentId)?.parentId;
  }
  return depth;
}
