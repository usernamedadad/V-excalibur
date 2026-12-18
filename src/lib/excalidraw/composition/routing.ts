import type {NativeSkeleton} from '../native/protocol';
import {crossesBox,simplify,length,type Point,type Box as Bounds} from '../native/pathGeometry';
import {orthogonalSearch} from '../native/orthogonalSearch';
import {connectorConflict} from '../native/connectorConflicts';
import {parallelRoutes,routingCandidates} from '../native/routingCandidates';
import {subjectAnchor,relationElement,type CompositionPlan} from './plan';
import type {CompositionLayout,Box} from './layout';

type Side='left'|'right'|'top'|'bottom';
type Port={crowded?:boolean;target:number;id:string;side:Side;coordinate:number;box:Box;preferred?:number};
export type CompositionPorts=Map<string,{start:Port;end:Port}>;
const center=(box:Box,axis:number)=>axis===0?box.x+box.width/2:box.y+box.height/2;
const bounds=(b:Box,pad=0):Bounds=>({x:b.x-pad,y:b.y-pad,right:b.x+b.width+pad,bottom:b.y+b.height+pad});
const opposite:Record<Side,Side>={left:'right',right:'left',top:'bottom',bottom:'top'};
const point=(p:Port,gap=1):Point=>p.side==='top'||p.side==='bottom'
  ?[p.coordinate,p.box.y+(p.side==='bottom'?p.box.height+gap:-gap)]
  :[p.box.x+(p.side==='right'?p.box.width+gap:-gap),p.coordinate];

/** Allocate contacts from measured peers before finding paths. A spanning
 * entrance connects close to each destination, rather than from its centre. */
export function compositionPorts(plan:CompositionPlan,layout:CompositionLayout):CompositionPorts{
  const boxes=new Map([...layout.groups,...[...layout.subjects].map(([id,s])=>[id,s.anchor] as const)]);
  const result:CompositionPorts=new Map(),sides=new Map<string,Port[]>();
  for(const edge of plan.relations){
    const a=boxes.get(edge.from)!,b=boxes.get(edge.to)!;
    const dx=center(b,0)-center(a,0),dy=center(b,1)-center(a,1);
    const gapY=Math.abs(dy)-(a.height+b.height)/2,gapX=Math.abs(dx)-(a.width+b.width)/2;
    const vertical=plan.spacing==='open'&&gapX>=0&&gapY>=0
      ? (plan.direction==='column'||Math.abs(dx)<Math.abs(dy)*1.5)
      :gapY>=0&&(plan.direction==='column'||gapX<0||Math.abs(dy)>=Math.abs(dx)*.65);
    const side:Side=vertical?(dy>=0?'bottom':'top'):(dx>=0?'right':'left');
    const port=(id:string,box:Box,side:Side,toward:Box):Port=>{
      const axis=side==='top'||side==='bottom'?0:1,low=axis===0?box.x:box.y,size=axis===0?box.width:box.height;
      const preferred=axis===1?layout.subjects.get(id)?.sideContact:undefined;
      const projected=plan.spacing==='open'?center(toward,axis):preferred??(size>240?center(toward,axis):center(box,axis));
      const inset=Math.min(8,size/2);
      const p={id,box,side,preferred,target:center(toward,axis),coordinate:Math.max(low+inset,Math.min(low+size-inset,projected))};
      const key=id+':'+side;sides.set(key,[...sides.get(key)||[],p]);return p;
    };
    result.set(edge.id,{start:port(edge.from,a,edge.fromSide||side,b),end:port(edge.to,b,edge.toSide||opposite[side],a)});
  }
  for(const group of sides.values()){
    // The normal 48px band cannot separate arrowheads less than 10px apart.
    const crowded=plan.spacing==='open' && (group.length-1)*10>48;
    if(crowded)for(const port of group)port.crowded=true;
    group.sort((a,b)=>a.coordinate-b.coordinate || (crowded?a.target-b.target:0));
    const first=group[0],horizontal=first.side==='top'||first.side==='bottom';
    const size=horizontal?first.box.width:first.box.height,mid=center(first.box,horizontal?0:1);
    const preference=first.preferred??mid,inset=Math.min(8,size/2);
    const spread=crowded?(group.length-1)*7:24;
    const low=size>240?mid-size/2+12:Math.max(mid-size/2+inset,preference-spread);
    const high=size>240?mid+size/2-12:Math.min(mid+size/2-inset,preference+spread);
    const gap=Math.min(plan.spacing==='open'?24:12,(high-low)/Math.max(1,group.length-1));
    if(size<=240){
      const radius=(group.length-1)*gap/2;
      const hub=Math.max(low+radius,Math.min(high-radius,preference));
      if(plan.spacing==='open'&&group.length===2&&Math.abs(group[0].coordinate-group[1].coordinate)>12){
        const nearer=Math.abs(group[0].coordinate-preference)<Math.abs(group[1].coordinate-preference)?0:1;
        group[nearer].coordinate=preference;
        group[1-nearer].coordinate=nearer===0?high:low;
        continue;
      }
      group.forEach((p,i)=>p.coordinate=hub+(i-(group.length-1)/2)*gap);continue;
    }
    group.forEach((p,i)=>p.coordinate=Math.max(p.coordinate,low+i*gap,i?group[i-1].coordinate+gap:low));
    for(let i=group.length-1;i>=0;i--)group[i].coordinate=Math.min(group[i].coordinate,high-(group.length-1-i)*gap,i<group.length-1?group[i+1].coordinate-gap:high);
  }
  return result;
}

export function compositionBinding(port:Port){
  const axis=port.side==='top'||port.side==='bottom'?0:1;
  const offset=(port.coordinate-center(port.box,axis))/((axis===0?port.box.width:port.box.height)/2);
  return {elementId:subjectAnchor(port.id),gap:1,focus:offset*(port.side==='bottom'||port.side==='left'?-1:1),fixedPoint:null};
}
const blocked=(path:Point[],obstacles:Bounds[])=>obstacles.some(b=>path.slice(1).some((p,i)=>crossesBox(path[i],p,b)));
function arrowContacts(path:Point[],both:boolean):Point[]{
  const first=path[0],last=path.at(-1)!,before=path.at(-2)!,after=path[1];
  const near=(a:Point,b:Point):Point=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]);return [a[0]+(b[0]-a[0])*14/d,a[1]+(b[1]-a[1])*14/d];};
  // Native arrowheads scale with the final segment. Short collinear contact
  // segments keep them restrained without drawing disconnected fake heads.
  return [first,...(both&&length([first,after])>32?[near(first,after)]:[]),...path.slice(1,-1),
    ...(length([before,last])>32?[near(last,before)]:[]),last];
}

/** One router sees final subjects and measured headings. Scope interiors are
 * available space; only actual content is an obstacle. */
export function compositionRoutes(plan:CompositionPlan,layout:CompositionLayout,ports=compositionPorts(plan,layout),
  measure?: (text:string,size:number,maxWidth:number)=>{width:number;height:number;text:string}):NativeSkeleton[]{
  const nodeBoxes=[...layout.subjects].map(([id,s])=>({id,box:s.anchor}));
  const headings=[...layout.headings.values(),...layout.notes.values()].map(b=>bounds(b,5));
  const borders=plan.spacing==='open'?plan.groups.filter(g=>g.role==='scope').flatMap(g=>{
    const {x,y,width:w,height:h}=layout.groups.get(g.id)!;
    return [bounds({x,y,width:w,height:0},3),bounds({x,y:y+h,width:w,height:0},3),
      bounds({x,y,width:0,height:h},3),bounds({x:x+w,y,width:0,height:h},3)];
  }):[];
  const occupied:Point[][]=[],labels:Bounds[]=[],result:NativeSkeleton[]=[];
  const congested=[...ports.values()].some(p=>p.start.crowded||p.end.crowded);
  const priority=(kind:string)=>kind==='data'?0:kind==='request'?1:2;
  for(const edge of [...plan.relations].sort((a,b)=>priority(a.kind)-priority(b.kind))){
    const pair=ports.get(edge.id)!,a=point(pair.start),b=point(pair.end);
    const axis=pair.start.side==='top'||pair.start.side==='bottom'?1:0;
    const facing=opposite[pair.start.side]===pair.end.side;
    const gap=(b[axis]-a[axis])*(pair.start.side==='bottom'||pair.start.side==='right'?1:-1);
    const stub=facing&&gap>0?Math.min(12,1+gap/3):12;
    const sa=point(pair.start,stub),sb=point(pair.end,stub);
    const obstacles=[...nodeBoxes.map(n=>bounds(n.box,[edge.from,edge.to].includes(n.id)?0:5)),...headings];
    const paths=routingCandidates(a,b,sa,sb,[]).filter(p=>!blocked(p,obstacles));
    if(plan.spacing==='open'&&pair.start.side===pair.end.side){
      // A deliberate return loop needs a lane clear of the node captions.
      const sign=pair.start.side==='bottom'||pair.start.side==='right'?1:-1;
      const coordinate=sign*(Math.max(a[axis]*sign,b[axis]*sign)+40);
      const p:Point=[...a],q:Point=[...b];p[axis]=q[axis]=coordinate;
      if(!blocked([a,p,q,b],obstacles))paths.splice(0,paths.length,[a,p,q,b]);
    }
    if(!paths.length){
      // Obstacles already include clearance. Expanding them again can engulf
      // a valid contact in a narrow gap between two neighbouring subjects.
      const search=orthogonalSearch(sa,sb,obstacles,layout.width*2+layout.height*2,0);
      const path=search&&simplify([a,...search,b]);
      if(path&&!blocked(path,obstacles))paths.push(path);
    }
    if(!paths.length){
      const search=orthogonalSearch(a,b,obstacles,layout.width*2+layout.height*2,0);
      if(search&&!blocked(search,obstacles))paths.push(search);
    }
    if(!paths.length)throw Error(`缺少可用的连接通道：${edge.from} → ${edge.to}`);
    // Equal-length elbows should turn between subjects, away from the arrowheads.
    const balance=(p:Point[])=>plan.spacing==='open'&&facing&&p.length===4
      ? Math.abs(length(p.slice(0,2))-length(p.slice(-2)))*.25:0;
    const cost=(p:Point[])=>balance(p)+length(p)+(p.length-2)*18+occupied.reduce((n,q)=>n+connectorConflict(p,q)*2,0)
      +(blocked(p,labels)?80:0);
    const ranked=paths.map(path=>({path,score:cost(path)})).sort((a,b)=>a.score-b.score);
    let best=ranked[0];
    if(congested && occupied.some(q=>connectorConflict(best.path,q)>0)){
      for(const {path} of ranked.slice(0,3))for(const alternative of parallelRoutes(path)){
        if(blocked(alternative,obstacles)||blocked(alternative,labels))continue;
        const score=cost(alternative);
        if(score<best.score)best={path:alternative,score};
      }
    }
    if(congested && occupied.some(q=>connectorConflict(best.path,q)>100)){
      const limit=length(best.path)*1.35+80;
      const detour=orthogonalSearch(sa,sb,[...obstacles,...labels],limit,0,occupied);
      if(detour){
        const path=simplify([a,...detour,b]);
        const score=cost(path);
        if(score<best.score && !blocked(path,obstacles) && !blocked(path,labels))best={path,score};
      }
    }
    const path=best.path;occupied.push(path);
    const origin=path[0],id=relationElement(edge.id);
    result.push({id,type:'arrow',x:origin[0],y:origin[1],points:arrowContacts(path,edge.direction==='both').map(p=>[p[0]-origin[0],p[1]-origin[1]]),
      start:{id:subjectAnchor(edge.from)},end:{id:subjectAnchor(edge.to)},startArrowhead:edge.direction==='both'?'arrow':null,endArrowhead:'arrow',
      strokeColor:'#8090a0',strokeWidth:1.2,roughness:.6,strokeStyle:edge.kind==='event'?'dashed':'solid'});
    if(edge.label){
      // Preserve complete captions on short runs by trying measured line
      // breaks before dropping a label. Never shrink the font or clip words.
      for(const limit of plan.spacing==='open'&&measure?[180,112,76]:[180]){
        const text=measure?.(edge.label,13,limit);
        if(text && (text.height>68 || text.text.replace(/\s/g,'')!==edge.label.replace(/\s/g,'')))continue;
        const width=text?.width??Math.min(180,[...edge.label].reduce((n,c)=>n+(/[\x00-\xff]/.test(c)?7:13),0));
        const height=text?.height??17;
        const segments=path.slice(1).map((p,i)=>({a:path[i],b:p,length:Math.hypot(p[0]-path[i][0],p[1]-path[i][1])})).sort((a,b)=>b.length-a.length);
        const candidates=segments.flatMap(({a,b,length})=>length<(a[0]===b[0]?height:width)+12?[]:(plan.spacing==='open'?[.5,.35,.65,.2,.8]:[.5]).flatMap(t=>[-1,1].map(side=>{
          const x=a[0]+(b[0]-a[0])*t-width/2+(a[0]===b[0]?side*(width/2+8):0);
          const y=a[1]+(b[1]-a[1])*t-height/2+(a[1]===b[1]?side*(height/2+7):0);
          return {x,y,width,height};
        })));
        const clear=candidates.filter(c=>![...obstacles,...labels].some(o=>c.x<o.right&&c.x+c.width>o.x&&c.y<o.bottom&&c.y+c.height>o.y)
          &&!occupied.some(p=>blocked(p,[bounds(c,3)])));
        const label=clear.find(c=>!borders.some(o=>c.x<o.right&&c.x+c.width>o.x&&c.y<o.bottom&&c.y+c.height>o.y))??clear[0];
        if(label){labels.push(bounds(label,3));result.push({id:`${id}-caption`,type:'text',...label,text:text?.text??edge.label,fontSize:13,fontFamily:5,strokeColor:'#75849a'});break;}
      }
    }
  }
  return result;
}
