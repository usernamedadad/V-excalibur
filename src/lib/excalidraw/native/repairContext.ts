import type { SceneElement } from './design';
import { inspectNativeReadability } from './inspection';
export function nativeRepairContext(scene: SceneElement[], prompt: string, selectedIds: string[]) {
  const issues = inspectNativeReadability(scene);
  const repairing = /遮挡|重叠|overlap|obstruct|collision|连线.*文字/i.test(prompt);
  if (!repairing) return { issues, scope:selectedIds, repairing:false };
  const selected = new Set(selectedIds);
  const targets = issues.filter(issue => !selected.size || issue.elementIds.some(id => selected.has(id)
    || selected.has(String(scene.find(element => element.id === id)?.containerId))));
  const scope = new Set(selectedIds.length ? selectedIds : targets.flatMap(issue => issue.elementIds));
  for (const text of scene.filter(element => scope.has(element.id) && element.type === 'text')) {
    if (text.containerId) scope.add(String(text.containerId));
    else {
      const holders = scene.filter(element => element.type === 'rectangle' && !element.isDeleted
        && Number(element.x) <= Number(text.x) && Number(element.y) <= Number(text.y)
        && Number(element.x)+Number(element.width) >= Number(text.x)+Number(text.width)
        && Number(element.y)+Number(element.height) >= Number(text.y)+Number(text.height));
      holders.sort((a,b) => Number(a.width)*Number(a.height)-Number(b.width)*Number(b.height));
      if (holders[0]) scope.add(holders[0].id);
    }
  }
  for (const element of scene) {
    const start = element.startBinding as {elementId?:string} | undefined;
    const end = element.endBinding as {elementId?:string} | undefined;
    if (scope.has(String(element.containerId)) || scope.has(start?.elementId || '') || scope.has(end?.elementId || '')) scope.add(element.id);
  }
  return { issues:targets, scope:[...scope], repairing:targets.length > 0 };
}
export function assertRepairResult(before: SceneElement[], after: SceneElement[], context: ReturnType<typeof nativeRepairContext>) {
  if (!context.repairing) return;
  const prior = new Set(before.filter(element => !element.isDeleted && element.type === 'text').map(element => element.id));
  const visible = after.filter(element => !element.isDeleted);
  if ([...prior].some(id => !visible.some(element => element.id === id))) throw new Error('修复不能通过删除文字完成，原图已保留');
  for (const text of before.filter(element => prior.has(element.id))) {
    const next = visible.find(element => element.id === text.id);
    if (String(next?.text).replace(/\s/g,'') !== String(text.text).replace(/\s/g,'')) throw new Error('修复改变了原有文字内容，原图已保留');
  }
  const affected = new Set(context.scope);
  const key = (issue: ReturnType<typeof inspectNativeReadability>[number]) => `${issue.kind}:${[...issue.elementIds].sort().join(',')}`;
  const remaining = new Set(inspectNativeReadability(after, affected).map(key));
  if (!context.issues.some(issue => !remaining.has(key(issue)))) throw new Error('目标遮挡尚未解决，原图已保留；可以选中相关图形后再修改');
  const old = new Set(inspectNativeReadability(before).map(key));
  if (inspectNativeReadability(after).some(issue => !old.has(key(issue)))) throw new Error('修改引入了新的遮挡，原图已保留');
}
