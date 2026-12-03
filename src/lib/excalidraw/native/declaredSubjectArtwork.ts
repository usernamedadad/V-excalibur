import type {SceneElement} from './design';
import type {NativeSkeleton} from './protocol';
import {subjectArtwork} from './subjectCaptions';
import {subjectBox,type SubjectArtwork} from './subjectOwnership';
import {pathPoints} from './pathGeometry';

/** Explicit children are an ownership contract even without an extra groupId.
 * Recover only that declared illustration, never nearby unowned decorations or
 * independently connected nodes. Grouped/library compound subjects keep their
 * existing identities (including split illustration / caption / database cards).
 */
export function declaredSubjectArtwork(scene:SceneElement[],declared:NativeSkeleton):SubjectArtwork[]{
  const grouped=subjectArtwork(scene).filter(a=>!a.ids.has(declared.id)&&[...a.ids].some(id=>declared.children?.includes(id)));
  if(grouped.length||!declared.contentLayout||!declared.children?.length)return grouped;
  const ids=new Set(declared.children),parts=scene.filter(e=>ids.has(e.id)&&!e.isDeleted&&e.opacity!==0);
  if(!parts.some(e=>e.type!=='text')||parts.some(e=>e.angle||e.containerId||!['rectangle','ellipse','diamond','line','arrow','text'].includes(e.type)
    ||(e.boundElements as {id:string;type:string}[]||[]).some(b=>b.type==='arrow'&&!ids.has(b.id))))return [];
  if(scene.some(e=>e.type==='arrow'&&!ids.has(e.id)&&[e.startBinding,e.endBinding].some(b=>b&&ids.has(String((b as {elementId?:string}).elementId)))))return [];
  const hosts=new Set(parts.map(e=>e.id));
  const complete=[...parts,...scene.filter(e=>e.type==='text'&&typeof e.containerId==='string'&&hosts.has(e.containerId)&&!ids.has(e.id))];
  const bounds=complete.filter(e=>!e.isDeleted&&e.opacity!==0).map(e=>{
    const points=['line','arrow'].includes(e.type)?pathPoints(e):undefined;
    return points?.length?{x:Math.min(...points.map(p=>p[0])),y:Math.min(...points.map(p=>p[1])),right:Math.max(...points.map(p=>p[0])),bottom:Math.max(...points.map(p=>p[1]))}:subjectBox(e);
  });
  if(bounds.some(b=>![b.x,b.y,b.right,b.bottom].every(Number.isFinite)))return [];
  const box={x:Math.min(...bounds.map(b=>b.x)),y:Math.min(...bounds.map(b=>b.y)),right:Math.max(...bounds.map(b=>b.right)),bottom:Math.max(...bounds.map(b=>b.bottom))};
  if(box.right<=box.x||box.bottom<=box.y)return [];
  return [{...box,id:declared.id+'__owned_art',ids:new Set(complete.map(e=>e.id))}];
}
