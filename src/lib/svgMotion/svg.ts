import type { MotionEffects } from './spec';

const ns='http://www.w3.org/2000/svg';
export type MotionPath={ points:readonly (readonly [number,number])[] };
export function svgNode<K extends keyof SVGElementTagNameMap>(name:K,attributes:Record<string,string|number>={}) {
  const node=document.createElementNS(ns,name);
  Object.entries(attributes).forEach(([key,value])=>node.setAttribute(key,String(value)));
  return node;
}
export function relativePath(path:MotionPath) {
  if(path.points.length<2||path.points.some(point=>point.some(value=>!Number.isFinite(value))))throw Error('动画路径不可用');
  const [x,y]=path.points[0];
  return { x,y,d:path.points.map(([px,py],index)=>`${index?'L':'M'}${px-x},${py-y}`).join(' ') };
}

/** Construct only declarative SVG animation elements. Model text never enters markup. */
export function motionObject(content:SVGElement,center:readonly [number,number],effects:MotionEffects,
  path?:MotionPath,phase=0) {
  const movement=effects.find(effect=>effect.type==='path');
  if(movement&&!path)throw Error('动画引用的路径不存在');
  const track=path&&relativePath(path);
  const position=svgNode('g',{'data-vex-motion':'',transform:`translate(${track?track.x:center[0]},${track?track.y:center[1]})`});
  const scale=svgNode('g'),origin=svgNode('g',{'data-vex-motion-origin':'',transform:`translate(${-center[0]},${-center[1]})`});
  origin.append(content);scale.append(origin);position.append(scale);
  for(const effect of effects){
    const attributes={dur:`${effect.duration}ms`,begin:`${(effect.delay||0)-phase}ms`,repeatCount:effect.loop===false?'1':'indefinite',fill:'freeze'};
    if(effect.type==='path')position.append(svgNode('animateMotion',{...attributes,path:track!.d,calcMode:'paced'}));
    if(effect.type==='scale')scale.append(svgNode('animateTransform',{...attributes,attributeName:'transform',type:'scale',
      values:`${effect.from};${effect.to};${effect.from}`,keyTimes:'0;0.5;1'}));
    if(effect.type==='opacity')scale.append(svgNode('animate',{...attributes,attributeName:'opacity',
      values:`${effect.from};${effect.to};${effect.from}`,keyTimes:'0;0.5;1'}));
  }
  return position;
}

export function motionParticles(path:MotionPath,effects:MotionEffects,color:string) {
  const movement=effects.find(effect=>effect.type==='path');
  if(!movement)throw Error('粒子缺少路径动画');
  const group=svgNode('g',{'data-vex-motion-particles':''});
  for(let i=0;i<(movement.particles||4);i++){
    const fill=/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/i.test(color)&&!['none','transparent'].includes(color)?color:'#52677d';
    const circle=svgNode('circle',{cx:0,cy:0,r:4,fill});
    group.append(motionObject(circle,[0,0],effects,path,i*movement.duration/(movement.particles||4)));
  }
  return group;
}

