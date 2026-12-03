import type {NativeSkeleton} from '../native/protocol';
import type {CompositionSubject} from './plan';
import {subjectArtworkSize} from './artwork';

type Extent={x:number;y:number;width:number;height:number};
function rotatedBounds(box:Extent,angle=0):Extent{
  if(!angle)return box;
  const width=Math.abs(box.width*Math.cos(angle))+Math.abs(box.height*Math.sin(angle));
  const height=Math.abs(box.width*Math.sin(angle))+Math.abs(box.height*Math.cos(angle));
  return {x:box.x+(box.width-width)/2,y:box.y+(box.height-height)/2,width,height};
}
function textSize(text:string,font:number,maxWidth=Infinity){
  const widths=text.split('\n').map(line=>[...line].reduce((n,c)=>n+font*(/[\x00-\xff]/.test(c)?.58:1),0));
  return {width:Math.min(maxWidth,Math.max(0,...widths)),
    height:widths.reduce((n,width)=>n+Math.max(1,Math.ceil(width/maxWidth)||1),0)*font*1.25};
}

/** A conservative check for clearly unreadable model-added text after fitting.
 * Stock internals are untouched. This uses estimated metrics with a 1px margin;
 * small stylistic differences are not a reason to reject a complete drawing. */
export function assertSketchReadability(elements:NativeSkeleton[],subject:CompositionSubject,viewport?:{width:number;height:number}){
  const bounds:Extent[]=[],labels:Array<{text:string;font:number}>=[];
  for(const element of elements){
    if(element.opacity===0||element.strokeColor==='transparent'&&element.backgroundColor==='transparent')continue;
    const {x,y}=element;
    if(element.type==='text'){
      const font=element.fontSize??20,text=element.text||'',size=textSize(text,font,element.width||Infinity);
      bounds.push(rotatedBounds({x,y,...size},element.angle));labels.push({text,font});continue;
    }
    if(element.points?.length){
      const xs=element.points.map(p=>p[0]),ys=element.points.map(p=>p[1]);
      bounds.push(rotatedBounds({x:x+Math.min(...xs),y:y+Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)},element.angle));
    }else bounds.push(rotatedBounds({x,y,width:element.width||0,height:element.height||0},element.angle));
    if(!element.label?.text)continue;
    const text=element.label.text,font=element.label.fontSize??14,size=textSize(text,font);
    const closed=Number(element.width)>0&&Number(element.height)>0;
    const fit=closed?Math.min(1,Math.max(1,element.width!-6)/Math.max(1,size.width),Math.max(1,element.height!-4)/size.height):1;
    labels.push({text,font:font*fit});
    if(!closed)bounds.push({x,y:y-size.height-3,...size});
  }
  if(!bounds.length)return;
  const width=Math.max(...bounds.map(b=>b.x+b.width))-Math.min(...bounds.map(b=>b.x));
  const height=Math.max(...bounds.map(b=>b.y+b.height))-Math.min(...bounds.map(b=>b.y));
  if(viewport&&bounds.some(b=>b.x< -2||b.y< -2||b.x+b.width>viewport.width+2||b.y+b.height>viewport.height+2))
    throw Error(`主体「${subject.name}」的笔画或文字超出固定画板，请在viewport内完成图案`);
  const area=subjectArtworkSize(subject.presentation),scale=Math.min(area.width/Math.max(1,viewport?.width??width),area.height/Math.max(1,viewport?.height??height));
  const tiny=labels.find(label=>/[\p{L}\p{N}]/u.test(label.text)&&label.font*scale<7);
  if(tiny)throw Error(`主体「${subject.name}」图案显示为${area.width}×${area.height}，内部文字预计仅${(tiny.font*scale).toFixed(1)}px。简化未要求的细节，让关键文字约8px以上；可换行或减少多余网址、代码、请求头，不靠继续缩字塞满。保留用户明确要求的内容、图案身份及已有准确素材。`);
}
