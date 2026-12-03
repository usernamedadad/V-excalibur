import type { NativeSkeleton } from './protocol';
import { containsBox, elementBox, type RegionBox } from './regionGeometry';

/** Preserve a common actual component when aggregating its fan to the next scope. */
export function regionFunctionalEndpoint(ids:string[],region:RegionBox,side:'left'|'right'|'top'|'bottom',elements:NativeSkeleton[]) {
  const unique=[...new Set(ids)];
  if(unique.length!==1||unique[0]===region.id)return region.id;
  const node=elementBox(elements.find(e=>e.id===unique[0]));
  if(!node||!containsBox(region,node))return region.id;
  const distance=side==='bottom'?region.y+region.height-node.y-node.height:side==='top'?node.y-region.y:
    side==='right'?region.x+region.width-node.x-node.width:node.x-region.x;
  if(distance>Math.max(80,(side==='top'||side==='bottom'?node.height:node.width)*2))return region.id;
  const blocked=elements.some(e=>{
    const b=elementBox(e);
    if(!b||['text','line','arrow'].includes(e.type)||e.id===node.id||e.id===region.id||!containsBox(region,b)||containsBox(node,b)||containsBox(b,node))return false;
    const xOverlap=Math.min(node.x+node.width,b.x+b.width)>Math.max(node.x,b.x);
    const yOverlap=Math.min(node.y+node.height,b.y+b.height)>Math.max(node.y,b.y);
    return side==='bottom'?xOverlap&&b.y>=node.y+node.height:side==='top'?xOverlap&&b.y+b.height<=node.y:
      side==='right'?yOverlap&&b.x>=node.x+node.width:yOverlap&&b.x+b.width<=node.x;
  });
  return blocked?region.id:node.id;
}
