import {exportToSvg,getCommonBounds} from '@excalidraw/excalidraw';
import type {NonDeletedExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import type {AppState,BinaryFiles} from '@excalidraw/excalidraw/types';
import {singlePassArrowPath} from './flowArrowPath';
import type {MotionPath} from '@/lib/svgMotion/svg';

const paint=(value:string|null)=>{
  const color=value?.toLowerCase().trim()||'',rgb=color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  return rgb?'#'+rgb.slice(1).map(value=>Number(value).toString(16).padStart(2,'0')).join(''):color;
};
export function sceneBounds(elements:readonly NonDeletedExcalidrawElement[]) {
  const frames=new Set(elements.filter(element=>element.type==='frame'||element.type==='magicframe').map(element=>element.id));
  return getCommonBounds(elements.filter(element=>!element.frameId||!frames.has(element.frameId)));
}

/** Export-copy stamps identify SVG units without changing original scene IDs or stacking. */
export async function identifiedSceneSvg(elements:readonly NonDeletedExcalidrawElement[],app:AppState,files:BinaryFiles,portable:boolean) {
  const colors=new Set(elements.flatMap(element=>[paint(element.strokeColor),paint(element.backgroundColor)]));
  const stamps=new Map<string,{id:string;original:string;role:'stroke'|'fill'}>();let color=1;
  const stamp=(id:string,original:string,role:'stroke'|'fill')=>{
    let key:string;do{key='#'+(color++).toString(16).padStart(6,'0');}while(colors.has(key));
    stamps.set(key,{id,original,role});return key;
  };
  const copies=elements.map(element=>({...element,strokeColor:stamp(element.id,element.strokeColor,'stroke'),
    backgroundColor:element.backgroundColor==='transparent'?'transparent':stamp(element.id,element.backgroundColor,'fill')}));
  const svg:SVGSVGElement=await exportToSvg({elements:copies,files,exportPadding:16,skipInliningFonts:!portable,
    appState:{exportBackground:portable,viewBackgroundColor:app.viewBackgroundColor,exportEmbedScene:false,
      exportWithDarkMode:app.theme==='dark',frameRendering:{...app.frameRendering,name:false}}});
  const [left,top]=sceneBounds(elements),origin=[left-16,top-16] as const;
  const markers=new Map<Element,string>(),ids=new Map<Element,Set<string>>(),paths=new Map<string,SVGPathElement[]>();
  for(const node of svg.querySelectorAll<SVGElement>('[stroke],[fill],[style]')){
    for(const attribute of ['stroke','fill']){
      const token=stamps.get(paint(node.getAttribute(attribute)))||stamps.get(paint(node.style.getPropertyValue(attribute)));
      if(!token)continue;
      markers.set(node,token.id);node.setAttribute(attribute,token.original);
      if(attribute==='stroke'&&token.role==='stroke'&&node.localName==='path'&&node.hasAttribute('d'))
        paths.set(token.id,[...(paths.get(token.id)||[]),node as SVGPathElement]);
      if(node.style.getPropertyValue(attribute))node.style.setProperty(attribute,token.original);
    }
  }
  markers.forEach((id,node)=>{
    for(let parent:Element|null=node;parent&&parent!==svg;parent=parent.parentElement){
      const group=ids.get(parent)||new Set<string>();group.add(id);ids.set(parent,group);
    }
  });
  const units=new Map<string,Set<SVGGraphicsElement>>();
  markers.forEach((id,node)=>{
    let unit=node;
    while(unit.parentElement&&unit.parentElement!==(svg as Element)&&ids.get(unit.parentElement)?.size===1&&!unit.parentElement.querySelector('image'))unit=unit.parentElement;
    const group=units.get(id)||new Set<SVGGraphicsElement>();group.add(unit as SVGGraphicsElement);units.set(id,group);
    unit.setAttribute('data-vex-element-id',id);
  });
  const host=document.createElement('div');host.style.cssText='position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  host.append(svg);document.body.append(host);
  const sampled=new Map<string,MotionPath>();
  try{
    for(const element of elements.filter(element=>element.type==='line'||element.type==='arrow')){
      const candidates=paths.get(element.id)||[];
      const path=candidates[0];if(!path)continue;
      const clone=path.cloneNode() as SVGPathElement;clone.setAttribute('d',singlePassArrowPath(path.getAttribute('d')!));path.parentElement!.append(clone);
      const matrix=svg.getCTM()!.inverse().multiply(clone.getCTM()!),length=clone.getTotalLength();
      sampled.set(element.id,{points:Array.from({length:129},(_,index)=>{
        const point=clone.getPointAtLength(length*index/128).matrixTransform(matrix);return [point.x+origin[0],point.y+origin[1]] as const;
      })});clone.remove();
    }
  }finally{host.remove();}
  return {svg,origin,units,paths:sampled};
}
