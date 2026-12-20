import {exportToSvg,getCommonBounds} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';

type Element = ReturnType<ExcalidrawImperativeAPI['getSceneElements']>[number];
type Arrow = Extract<Element,{type:'arrow'}>;
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
const ease=(t:number)=>t*t*(3-2*t);

// Time whole subjects together, even when their icon strokes occur much later
// in the scene's z-order. A bridge from an existing shape leads the new batch.
export function planReveal(added: readonly Element[]) {
  const nodes=added.filter(e=>e.customData?.vExLiveAnchor);
  if(!nodes.length){
    // Freeform scenes carry their own composition. Preserve the author's paint
    // order, keeping grouped strokes and bound labels close to their subject.
    const slots=new Map<string,number>();
    const ids=new Map(added.map(e=>[e.id,e.groupIds.at(-1)??e.id]));
    const sequence=added.map(e=>{
      const key=e.type==='text'&&e.containerId?e.containerId:e.id;
      const group=ids.get(key)??key;
      if(!slots.has(group))slots.set(group,slots.size);
      return slots.get(group)!;
    });
    const interval=Math.min(155,4600/Math.max(1,slots.size));
    return added.map((e,i)=>({e,start:sequence[i]*interval+(e.type==='text'&&e.containerId?120:0),
      duration:e.type==='text'?305:390}));
  }
  const arrows=added.filter((e):e is Arrow=>e.type==='arrow');
  const groups=new Map<string,string>();
  const owners=new Map<string,string>();
  for(const e of nodes){
    owners.set(e.id,e.id);
    for(const group of e.groupIds)groups.set(group,e.id);
    const title=e.customData?.vExLiveTitleId;
    if(typeof title==='string')owners.set(title,e.id);
  }
  const order=new Map<string,number>();
  const targets=new Set(arrows.map(e=>e.endBinding?.elementId));
  const roots=nodes.filter(e=>!targets.has(e.id));
  const byId=new Map(nodes.map(e=>[e.id,e]));
  const children=new Map<string,Element[]>();
  for(const e of arrows){
    const from=e.startBinding?.elementId;
    const child=byId.get(e.endBinding?.elementId??'');
    if(from&&child){
      if(!children.has(from))children.set(from,[]);
      children.get(from)!.push(child);
    }
  }
  const step=Math.min(590,4100/Math.max(nodes.length,1));
  const bridge=arrows.some(e=>!owners.has(e.startBinding?.elementId??'')||!owners.has(e.endBinding?.elementId??''));
  for(const root of [...roots,...nodes]){
    if(order.has(root.id))continue;
    const pending=[root];
    for(const node of pending){
      if(order.has(node.id))continue;
      order.set(node.id,(bridge?380:110)+order.size*step);
      pending.push(...children.get(node.id)??[]);
    }
  }
  const edges=new Map(arrows.map(e=>{
    const from=order.get(e.startBinding?.elementId??'');
    const to=order.get(e.endBinding?.elementId??'');
    return [e.id,from===undefined||to===undefined?0:Math.max(from+200,to-345)];
  }));
  return added.map(e=>{
    if(e.type==='arrow')return {e,start:edges.get(e.id)!,duration:425};
    const container=e.type==='text'?e.containerId:null;
    const caption=e.customData?.autoFlowConnectorCaption as {arrowId?:string}|undefined;
    // Composition routing also emits standalone labels named <edge id>-caption.
    const edge=edges.get(caption?.arrowId??container??e.id.replace(/-caption$/,''));
    const owner=owners.get(e.id)??owners.get(container??'')??e.groupIds.map(g=>groups.get(g)).find(Boolean);
    const at=owner?order.get(owner):undefined;
    const start=edge!==undefined?edge+205:at===undefined?0:at+(e.type==='text'?155:0);
    return {e,start,duration:e.type==='text'?305:390};
  });
}

// Overlapping artwork cannot be revealed with rectangular cutouts. Paint a
// transient native SVG in z-order, leaving the interactive canvas underneath.
async function playArtwork(api:ExcalidrawImperativeAPI,added:readonly Element[],layer:HTMLDivElement,
  paper:string,signal:AbortSignal,stop:()=>void){
  const padding=8;
  const [x,y,right,bottom]=getCommonBounds(added);
  const surface=document.createElement('div');
  Object.assign(surface.style,{position:'absolute',background:paper,transformOrigin:'0 0',
    width:(right-x+padding*2)+'px',height:(bottom-y+padding*2)+'px'});
  const place=(scrollX:number,scrollY:number,k:number)=>{
    surface.style.transform='translate('+((x-padding+scrollX)*k)+'px,'+((y-padding+scrollY)*k)+'px) scale('+k+')';
  };
  const {scrollX,scrollY,zoom}=api.getAppState();
  place(scrollX,scrollY,zoom.value);
  layer.append(surface);
  const unsubscribe=api.onScrollChange((sx,sy,z)=>place(sx,sy,z.value));
  signal.addEventListener('abort',()=>unsubscribe(),{once:true});
  const svg:SVGSVGElement=await exportToSvg({elements:structuredClone(added),files:{},exportPadding:padding,
    skipInliningFonts:true,appState:{exportBackground:false}});
  if(signal.aborted)return;
  svg.querySelectorAll('style').forEach(style=>style.remove());
  svg.style.width=svg.style.height='100%';
  svg.style.display='block';
  const groups=Array.from(svg.children).filter(g=>g.tagName==='g');
  if(!groups.length)return stop();
  const plan=planReveal(added);
  const animations:Animation[]=[];
  surface.append(svg);
  groups.forEach((group,i)=>{
    const item=plan[Math.floor(i*plan.length/groups.length)];
    const timing={delay:item.start,duration:item.duration,fill:'backwards' as const,easing:'cubic-bezier(.22,.65,.3,1)'};
    const path=group.querySelector('path');
    if(path&&path.getAttribute('fill')==='none'&&!path.hasAttribute('stroke-dasharray')&&
      (item.e.type==='line'||item.e.type==='arrow')){
      path.setAttribute('pathLength','1');
      animations.push(path.animate([{strokeDasharray:'1 1',strokeDashoffset:1},{strokeDasharray:'1 1',strokeDashoffset:0}],timing));
    }
    animations.push(group.animate([{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],timing));
  });
  signal.addEventListener('abort',()=>animations.forEach(a=>a.cancel()),{once:true});
  await Promise.all(animations.map(a=>a.finished));
  stop();
}

// An inverse mask above the native pixels. Never send animation frames to
// updateScene: downloads, undo, presence and edits always see the full drawing.
export function reveal(api:ExcalidrawImperativeAPI,added:readonly Element[],first:boolean){
  const target=document.querySelector<HTMLCanvasElement>('.live-board canvas.excalidraw__canvas.static');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  if(!target||!added.length||document.hidden||motion.matches)return;
  const artwork=!added.some(e=>e.customData?.vExLiveAnchor);
  const layer=document.createElement('div');
  layer.className='live-reveal';
  layer.setAttribute('aria-hidden','true');
  layer.style.overflow='hidden';
  const mask=document.createElement('canvas');
  mask.style.width=mask.style.height='100%';
  const ctx=mask.getContext('2d');
  if(!ctx)return;
  const paper=api.getAppState().viewBackgroundColor;
  if(!/^#[0-9a-f]{6}$/i.test(paper))return;
  target.after(layer);
  let frame=0;
  const controller=new AbortController();
  const stop=()=>{
    cancelAnimationFrame(frame);
    controller.abort();
    layer.remove();
  };
  const options={capture:true,passive:true,signal:controller.signal};
  for(const event of ['pointerdown','keydown','wheel','resize','blur','visibilitychange','paste','drop'])
    window.addEventListener(event,stop,options);
  motion.addEventListener('change',stop,options);
  if(artwork){
    if(first)layer.style.background=paper;
    void playArtwork(api,added,layer,paper,controller.signal,stop).catch(stop);
    return stop;
  }
  const plan=planReveal(added);
  layer.append(mask);
  const scale=Math.min(2,devicePixelRatio);
  mask.width=Math.ceil(target.clientWidth*scale);
  mask.height=Math.ceil(target.clientHeight*scale);
  if(first)mask.style.background=paper;
  let began:number|undefined;
  const paint=(now:number)=>{
    began??=now;
    const {zoom,scrollX,scrollY}=api.getAppState();
    const k=zoom.value*scale;
    ctx.resetTransform();
    ctx.clearRect(0,0,mask.width,mask.height);
    ctx.setTransform(k,0,0,k,scrollX*k,scrollY*k);
    ctx.fillStyle=ctx.strokeStyle=paper;
    ctx.lineJoin='round';
    let active=false;
    for(const {e,start,duration} of plan){
      const t=clamp((now-began-start)/duration);
      if(t===1)continue;
      active=true;
      const p=ease(t);
      if(e.type==='arrow'&&e.points.length>1){
        // Cover only the untraced length of this polyline, including its tip.
        let length=0;
        ctx.beginPath();
        for(let i=0;i<e.points.length;i++){
          const [x,y]=e.points[i];
          ctx.lineTo(e.x+x,e.y+y);
          if(i)length+=Math.hypot(x-e.points[i-1][0],y-e.points[i-1][1]);
        }
        ctx.lineWidth=26+2*e.strokeWidth;
        ctx.setLineDash([0,p*length,length+1,0]);
        ctx.globalAlpha=clamp((1-t)*6);
        ctx.stroke();
        ctx.setLineDash([]);
      }else{
        ctx.globalAlpha=1-p;
        if(e.type==='text'&&t>0&&e.width>0){
          // A soft leading edge reveals whole glyphs without editing text.
          const left=e.x-4+(e.width+8)*(p*1.45-.45);
          const ink=ctx.createLinearGradient(left,0,left+(e.width+8)*.45,0);
          ink.addColorStop(0,paper+'00');
          ink.addColorStop(1,paper);
          ctx.globalAlpha=1;
          ctx.fillStyle=ink;
        }
        ctx.fillRect(e.x-4,e.y-4,e.width+8,e.height+8);
        ctx.fillStyle=paper;
      }
    }
    mask.style.background='transparent';
    if(active)frame=requestAnimationFrame(paint);else stop();
  }
  // Fit is scheduled before this frame, so the mask follows the final viewport.
  frame=requestAnimationFrame(paint);
  return stop;
}
