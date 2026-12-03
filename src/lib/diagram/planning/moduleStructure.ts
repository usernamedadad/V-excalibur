import type { DiagramDiagnostic, DiagramKind, DiagramSemanticModel } from "../ir/types";

export function evaluateModuleStructure(model: DiagramSemanticModel) {
  const elements = [...model.nodes, ...model.containers];
  const ids = elements.map((item) => item.id);
  const links = new Map(ids.map((id) => [id, new Set<string>()]));
  const connect = (a: string, b: string) => {
    if (!links.has(a) || !links.has(b) || a === b) return;
    links.get(a)!.add(b); links.get(b)!.add(a);
  };
  for (const edge of model.edges) connect(edge.sourceId, edge.targetId);
  for (const item of elements) if (item.parentId) connect(item.id, item.parentId);
  const components: string[][] = [];
  const visited = new Set<string>();
  for (const id of ids) {
    if (visited.has(id)) continue;
    const component: string[] = [];
    const queue = [id]; visited.add(id);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor]; component.push(current);
      for (const next of links.get(current) || []) if (!visited.has(next)) { visited.add(next); queue.push(next); }
    }
    components.push(component);
  }
  const topModules = model.containers.filter((item) => !item.parentId);
  const rootNodes = model.nodes.filter((item) => !item.parentId);
  const separateRegions = topModules.length + Number(rootNodes.length > 0) > 1;
  const detachedModuleIds = separateRegions ? topModules.filter((module) => {
    const inside = descendants(model, module.id);
    return !model.edges.some((edge) => inside.has(edge.sourceId) !== inside.has(edge.targetId));
  }).map((item) => item.id) : [];
  return { componentCount: components.length, components, detachedModuleIds };
}

export function validateModuleStructure(model: DiagramSemanticModel, kind: DiagramKind): DiagramDiagnostic[] {
  if (!["flowchart", "architecture", "data-flow", "data-pipeline"].includes(kind)) return [];
  const structure = evaluateModuleStructure(model);
  const diagnostics: DiagramDiagnostic[] = [];
  if (structure.componentCount > 1) diagnostics.push({
    code: "semantic-disconnected-components", severity: "warning",
    elementIds: structure.components.flat(),
    message: `图中存在 ${structure.componentCount} 个未连通区域：${JSON.stringify(structure.components)}。请核对原始意图中的跨区域关系；只补有事实依据的接口，不得删除必要对象或虚构连线来消除诊断。若区域本就独立，保留结构与不确定性。`,
  });
  if (structure.detachedModuleIds.length) diagnostics.push({
    code: "semantic-detached-module", severity: "warning", elementIds: structure.detachedModuleIds,
    message: `模块 ${structure.detachedModuleIds.join(", ")} 缺少对外接口。请依据用户意图核对数据、调用或部署关系；普通分组不能充当部署，反向 data 不能自动充当 return。无法确定时保留诊断，不编造关系。`,
  });
  return diagnostics;
}

function descendants(model: DiagramSemanticModel, containerId: string) {
  const result = new Set<string>([containerId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of [...model.nodes, ...model.containers]) {
      if (item.parentId && result.has(item.parentId) && !result.has(item.id)) { result.add(item.id); changed = true; }
    }
  }
  return result;
}
