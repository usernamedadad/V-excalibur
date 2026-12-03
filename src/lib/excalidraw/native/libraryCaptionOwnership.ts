import type { NativeSkeleton } from './protocol';

/** Remove stock names only when an explicit subject actually supplies a replacement. */
export function hasLibraryBusinessCaption(symbol:NativeSkeleton,changes:NativeSkeleton[]) {
  const text=(id:string)=>changes.some(e=>e.id===id&&e.type==='text'&&e.text?.trim());
  if(symbol.children?.some(text))return true;
  if(symbol.groupIds?.some(group=>{
    const members=changes.filter(e=>e.groupIds?.includes(group));
    return members.filter(e=>e.type==='library').length===1&&members.some(e=>e.type==='text'&&e.text?.trim());
  }))return true;
  return changes.some(parent=>{
    if(!parent.children?.includes(symbol.id)||!parent.label?.text?.trim()||parent.contentRows)return false;
    const illustrations=changes.filter(e=>e.type==='library'&&parent.children?.includes(e.id));
    if(illustrations.length!==1)return false;
    return !!parent.contentLayout||(Number(parent.width)<=Number(symbol.width)*3&&Number(parent.height)<=Number(symbol.height)*3);
  });
}
