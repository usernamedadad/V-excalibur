import type { DiagramIntent } from "../ir/types";

/** Native deletion may remove the anchor. Keep the request, never invent a replacement center. */
export function intentAfterNodeDeletion(intent: DiagramIntent, nodes: readonly { id: string }[], containers: readonly { id: string }[] = []): DiagramIntent {
  if (intent.moduleLayout) {
    const ids = new Set([...nodes, ...containers].map(element => element.id));
    const containerIds = new Set(containers.map(container => container.id));
    const regions = intent.moduleLayout.regions.filter(region => ids.has(region.sourceId)).map(region => {
      if (!region.placement || ids.has(region.placement.relativeTo)) return region;
      const rest = { ...region };
      delete rest.placement;
      return rest;
    }).filter(region => containerIds.has(region.sourceId) || region.placement);
    const { moduleLayout, ...rest } = intent;
    intent = regions.length ? { ...rest, moduleLayout: { ...moduleLayout, regions } } : rest;
  }
  if (intent.canvas) {
    const existing = new Set([...nodes, ...containers].map(node => node.id));
    const regions = intent.canvas.regions.filter(region => existing.has(region.sourceId))
      .map(region => ({ ...region, itemIds: region.itemIds.filter(id => existing.has(id)) })).filter(region => region.itemIds.length);
    const anchorExists = intent.canvas.anchorId && existing.has(intent.canvas.anchorId);
    const { canvas, ...rest } = intent;
    intent = regions.length ? { ...rest, canvas: { ...canvas, regions,
      ...(anchorExists || canvas.layout === "modules" ? {} : { anchorId: undefined, layout: "grid" }) } } : rest;
  }
  const anchorId = intent.composition?.anchorId;
  if (!anchorId || nodes.some(node => node.id === anchorId)) return intent;
  const composition = { ...intent.composition! };
  delete composition.anchorId;
  return { ...intent, composition };
}
