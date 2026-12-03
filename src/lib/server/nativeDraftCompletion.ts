import type {NativeDraftRepair} from './nativeDraftRepair';
import {connectionReferences} from '@/lib/excalidraw/native/connection';

/** A streamed prefix is not the whole plan. Make its exact accepted and still
 * missing references explicit, so a patch cannot assume later subjects exist. */
export function nativeDraftCompletion(draft:NativeDraftRepair){
  const ids=draft.draft.ids();
  const unresolved=draft.scene.flatMap(e=>{
    const element=draft.changes.get(e.id);if(!element)return [];
    const refs=[...(element.children||[]),element.frameId,element.start?.id,element.end?.id,...connectionReferences(element.connection)].filter((id):id is string=>!!id&&!ids.has(id));
    return refs.length?[{owner:element.id,missing:[...new Set(refs)]}]:[];
  });
  return JSON.stringify({acceptedDraftIds:[...ids],unresolvedReferences:unresolved,
    instruction:'只有acceptedDraftIds中的元素已经存在。逐项补齐unresolvedReferences需要的实际元素，或同时修正引用它的元素以使用真实ID；不能删掉原请求的主体或关系。缺失元素不可当成已经画好。未输出的原请求内容仍须完成。'});
}
