import type {NonDeletedExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import type {AppState,BinaryFiles} from '@excalidraw/excalidraw/types';
import {nativeMotionTargets,nativeMotionMembers} from '@/lib/svgMotion/native';
import {motionObject,motionParticles,svgNode,type MotionPath} from '@/lib/svgMotion/svg';
import type {SceneElement} from '@/lib/excalidraw/native/design';
import {identifiedSceneSvg,sceneBounds} from './identifiedSceneSvg';
import {resolveMotionScopes,transformedMotionBounds,type MotionBounds} from '@/lib/svgMotion/plan';

/** Animate in-place SDK SVG units: original stacking, rotation and curved paths survive. */
export async function renderMotionScene(elements:readonly NonDeletedExcalidrawElement[],app:AppState,files:BinaryFiles,portable=false,
  geometrySource:readonly NonDeletedExcalidrawElement[]=elements) {
  const requested=nativeMotionTargets(elements as unknown as SceneElement[]),warnings:string[]=[];
  if(!requested.length)throw Error('当前图稿没有对象动画');
  const rendered=await identifiedSceneSvg(elements,app,files,portable),{svg,origin,units}=rendered;
  const outside=requested.some(target=>target.effects.some(effect=>effect.type==='path'&&!rendered.paths.has(effect.pathId)));
  // Invisible authored trajectories provide geometry, never visible artwork.
  const tracks=geometrySource.map(element=>['line','arrow'].includes(element.type)&&element.opacity===0
    ?{...element,opacity:100}:element);
  const geometry=outside?await identifiedSceneSvg(tracks,app,files,false):rendered;
  const candidates=requested.map(target=>({...target,effects:target.effects.filter(effect=>{
    if(effect.type!=='path'||geometry.paths.has(effect.pathId))return true;
    warnings.push('动画 '+target.id+' 的路径已不可用，已保留静态图形');return false;
  }),members:nativeMotionMembers(target.id,elements as unknown as SceneElement[]),
    emitter:target.effects.some(effect=>effect.type==='path'&&effect.pathId===target.id)
      &&elements.some(element=>element.id===target.id&&['line','arrow'].includes(element.type))}));
  const plan=resolveMotionScopes(candidates);warnings.push(...plan.warnings);
  const byId=new Map(elements.map(element=>[element.id,element]));
  const motions=new Map(plan.scopes.map(target=>{
    const bounds=sceneBounds(elements.filter(element=>target.members.has(element.id)));
    const center=[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2] as const;
    const movement=target.effects.find(effect=>effect.type==='path');
    return [target,{center,path:movement&&geometry.paths.get(movement.pathId)}] as const;
  }));
  const extent=[0,0,Number(svg.getAttribute('width')),Number(svg.getAttribute('height'))];
  const include=(bounds:MotionBounds)=>{
    extent[0]=Math.min(extent[0],bounds[0]-origin[0]-8);extent[1]=Math.min(extent[1],bounds[1]-origin[1]-8);
    extent[2]=Math.max(extent[2],bounds[2]-origin[0]+8);extent[3]=Math.max(extent[3],bounds[3]-origin[1]+8);
  };
  const host=document.createElement('div');host.style.cssText='position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  host.append(svg);document.body.append(host);
  try{
    const coordinates=new Map([...units.values()].flatMap(set=>[...set]).map(unit=>{
      const parent=unit.parentElement as unknown as SVGGraphicsElement;
      return [unit,parent.getCTM()!.inverse().multiply(svg.getCTM()!)] as const;
    }));
    for(const [id,painted] of units){
      const chain=plan.chains.get(id)||[],emitter=plan.scopes.find(target=>target.emitter&&target.id===id);
      if(!chain.length&&!emitter)continue;
      const element=byId.get(id)!;
      let bounds:MotionBounds=sceneBounds([element]);
      let particleBounds:MotionBounds|undefined;
      if(emitter){
        const motion=motions.get(emitter)!;
        particleBounds=transformedMotionBounds([-4,-4,4,4],[0,0],emitter.effects,motion.path);
      }
      for(const target of chain){
        const motion=motions.get(target)!;
        bounds=transformedMotionBounds(bounds,motion.center,target.effects,motion.path);
        if(particleBounds)particleBounds=transformedMotionBounds(particleBounds,motion.center,target.effects,motion.path);
      }
      include(bounds);if(particleBounds)include(particleBounds);
      const topUnits=[...painted].filter(unit=>![...painted].some(other=>other!==unit&&other.contains(unit)));
      for(const unit of topUnits){
        const matrix=coordinates.get(unit)!;
        const point=(x:number,y:number)=>new DOMPoint(x-origin[0],y-origin[1]).matrixTransform(matrix);
        const localPath=(path:MotionPath)=>({points:path.points.map(([x,y])=>{const p=point(x,y);return [p.x,p.y] as const;})});
        const parent=unit.parentElement!;
        const marker=document.createComment('motion');parent.insertBefore(marker,unit);
        let content:SVGElement=unit;
        if(emitter&&unit===topUnits.at(-1)){
          content=svgNode('g');content.append(unit,motionParticles(localPath(motions.get(emitter)!.path!),emitter.effects,element.strokeColor));
        }
        for(const target of chain){
          const motion=motions.get(target)!,pivot=point(...motion.center);
          content=motionObject(content,[pivot.x,pivot.y],target.effects,motion.path?localPath(motion.path):undefined);
        }
        marker.replaceWith(content);
      }
    }
    for(const target of plan.scopes)if(![...target.members].some(id=>units.get(id)?.size))warnings.push('动画 '+target.id+' 没有可播放的可见图形');
  }finally{host.remove();}
  const [x,y,right,bottom]=extent,width=right-x,height=bottom-y;
  svg.setAttribute('viewBox',[x,y,width,height].join(' '));svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));
  if(portable)svg.prepend(svgNode('rect',{x,y,width,height,fill:app.viewBackgroundColor}));
  return {svg,left:origin[0]+x,top:origin[1]+y,warnings};
}
