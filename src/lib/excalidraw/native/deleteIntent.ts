import type {SceneElement} from './design';
import type {NativeEvent} from './protocol';

export type DeleteIntent={kind:'remove';ids:string[]}|{kind:'clarify';why:'empty'|'select'|'missing'|'duplicate'|'scope'|'selectNode'};
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();

// A short, unambiguous native command need not spend a model call. Never
// interpret the first clause of a compound instruction as the entire edit.
export function directDelete(prompt:string,scene:readonly SceneElement[],selection:readonly string[]):DeleteIntent|null {
  const text=prompt.trim().replace(/[。.!！]+$/u,'').trim();
  const zh=/^(?:请(?:帮我)?|帮我)?\s*(?:删除|删掉|去掉|移除|删)\s*(.*?)$/u.exec(text)
    ?? /^(?:请(?:帮我)?|帮我)?\s*把\s*(.+?)\s*(?:删除|删掉|去掉|移除)$/u.exec(text);
  const en=/^(?:please\s+)?(?:delete|remove)\b\s*(.*?)$/iu.exec(text);
  if(!zh&&!en)return null;
  const target=(zh||en)![1].trim();
  if (/[，,；;。!?？！\n]/u.test(target) || /(?:然后|并且|并(?:重新|布局|绘制|连线|排序|移动|添加|删除|保留|调整|改)|且(?:保留|添加)|同时|之后|以及|和|但|\b(?:and|then|except|without|but|if|when)\b)/iu.test(target)) return null;
  const visible=scene.filter(e=>!e.isDeleted);
  if (!visible.length)return {kind:'clarify',why:'empty'};
  const byId=new Map(visible.map(e=>[e.id,e]));
  const selected=[...new Set(selection.filter(id=>byId.has(id)))];
  const unspecified=!target || /^(?:(?:当前|我)?(?:选中|选择)(?:的)?|这(?:个|些)|它们?|该|此|其中(?:一|某)个|某一?个|一?个)?(?:节点|图元|元素|图形|选区|所选(?:内容|对象)?)?$/u.test(target)
    || /^(?:(?:the|my|a|this|these|that|those)\s+)?(?:selected\s+)?(?:nodes?|shapes?|objects?|items?|elements?|selection|it|them|selected)$/iu.test(target);
  if (unspecified)return selected.length?{kind:'remove',ids:selected}:{kind:'clarify',why:'select'};
  // Match only an explicit name or native id, never a geographic or fuzzy guess.
  const name=(zh?target.replace(/^名为\s*/u,'').replace(/(?:的)?(?:节点|图元|元素|图形)$/u,''):
    target.replace(/^(?:the\s+)?(?:node|shape|element|object)\s+(?:(?:named|called)\s+)?/iu,'')
      .replace(/^the\s+/iu,'').replace(/\s+(?:node|shape|element|object)$/iu,''))
    .trim().replace(/^["“‘'「](.*)["”’'」]$/u,'$1');
  const key=normalize(name);
  const hits=new Set<string>();let unboundNodeLabel=false;
  for(const e of visible){
    if(normalize(e.id)===key){hits.add(e.id);continue;}
    if(typeof e.name==='string'&&normalize(e.name)===key){hits.add(e.id);continue;}
    if(e.type!=='text'||![e.originalText,e.text].some(s=>typeof s==='string'&&normalize(s)===key))continue;
    if(typeof e.containerId==='string'&&byId.has(e.containerId))hits.add(e.containerId);
    else if(/节点|\bnode\b/iu.test(target))unboundNodeLabel=true;
    else hits.add(e.id);
  }
  if(hits.size>1 || (hits.size&&unboundNodeLabel))return {kind:'clarify',why:'duplicate'};
  if(!hits.size)return {kind:'clarify',why:unboundNodeLabel?'selectNode':'missing'};
  const [id]=hits;
  if(selected.length&&!selected.includes(id)&&!selected.some(k=>byId.get(k)?.containerId===id))return {kind:'clarify',why:'scope'};
  return {kind:'remove',ids:[id]};
}
export function deleteClarification(why:Extract<DeleteIntent,{kind:'clarify'}>['why'],en:boolean){
  const copy={
    empty:['当前画布是空的，没有可删除的节点。','This canvas is empty. There is nothing to delete.'],
    select:['要删除哪个节点？请先选中它，或输入「删除 X 节点」。','Which node should I delete? Select it, or type “Delete the X node”.'],
    missing:['没找到这个名称的节点。请选中目标后再说「删除」。','No node exactly matches that name. Select the target, then say “Delete”.'],
    duplicate:['有多个图元使用这个名称。请先选中要删除的节点。','More than one item has that name. Select the node you want to delete.'],
    scope:['这个名称和当前选区不一致。请选中要删除的节点，或先取消选区。','That name is outside the current selection. Select the intended node or clear the selection first.'],
    selectNode:['这段文字没有绑定到节点。为避免只删文字，请选中要删除的节点。','This text is not bound to a node. Select the node itself so only the intended item is removed.'],
  };return copy[why][en?1:0];
}
// Emit the same typed records as the remote stream. Validation, scope, locks,
// dependency cleanup, persistence and undo all stay on the normal edit path.
export function directDeleteEvents(ids:string[],title:string):NativeEvent[]{
  const events:NativeEvent[]=[{type:'record',record:{type:'action',action:'edit'}}];
  for(let i=0;i<ids.length;i+=200)events.push({type:'record',record:{type:'remove',ids:ids.slice(i,i+200)}});
  events.push({type:'record',record:{type:'finish',title}},{type:'complete',title,timing:{requestedAt:Date.now()}});
  return events;
}
