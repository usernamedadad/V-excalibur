import { normalizeSkeleton } from './normalizeSkeleton';
import { expandCardContent } from './cardContent';

/** A stock symbol's business label is a separate caption, never text over its artwork. */
export function expandSkeleton(value:unknown):unknown[] {
  const normalized=normalizeSkeleton(value);
  if(!normalized||typeof normalized!=='object'||Array.isArray(normalized))return [normalized];
  const element=normalized as Record<string,unknown>,label=element.label as Record<string,unknown>|undefined;
  if (Object.hasOwn(element, 'cardContent')) return expandCardContent(element);
  if(element.type!=='library'||!label||typeof label!=='object'||Array.isArray(label)||typeof label.text!=='string'||!label.text.trim())return [normalized];
  if(!['x','y','width','height'].every(key=>typeof element[key]==='number'&&Number.isFinite(element[key])))return [normalized];
  const captionId=`${element.id}__caption`,groupId=`${element.id}__subject`;
  const groupIds=[...(Array.isArray(element.groupIds)?element.groupIds:[]),groupId];
  const {label:unused,...symbol}=element;void unused;
  const caption={id:captionId,type:'text',x:element.x,y:Number(element.y)+Number(element.height)+10,width:element.width,
    text:label.text,fontSize:label.fontSize||20,fontFamily:label.fontFamily||5,textAlign:'center',
    strokeColor:label.strokeColor||element.strokeColor||'#1e1e1e',groupIds};
  return [{...symbol,groupIds,children:[...(Array.isArray(symbol.children)?symbol.children:[]),captionId]},caption];
}
