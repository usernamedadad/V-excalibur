import {crossesBox,simplify,type Box,type Point} from './pathGeometry';

type State={key:number;cost:number;rank:number};
class Queue {
  private values:State[]=[];
  get length(){return this.values.length;}
  push(value:State){
    const a=this.values;a.push(value);let i=a.length-1;
    while(i){const parent=(i-1)>>1;if(a[parent].rank<=value.rank)break;a[i]=a[parent];i=parent;}
    a[i]=value;
  }
  pop(){
    const a=this.values,first=a[0],last=a.pop()!;
    if(!a.length)return first;
    let i=0;
    while(i*2+1<a.length){
      let child=i*2+1;if(child+1<a.length&&a[child+1].rank<a[child].rank)child++;
      if(a[child].rank>=last.rank)break;a[i]=a[child];i=child;
    }
    a[i]=last;return first;
  }
}

/** Bounded visibility search when the simple two-bend candidates cannot fit.
 * Only connector geometry changes; endpoints, subjects and semantics stay put. */
export function orthogonalSearch(start:Point,end:Point,source:readonly Box[],maximumLength:number,gap=10,occupied:readonly Point[][]=[]):Point[]|undefined {
  const boxes=source.map(b=>({x:b.x-gap,y:b.y-gap,right:b.right+gap,bottom:b.bottom+gap}));
  // Crossing a lane briefly is preferable to following it for a long run.
  const lanes=occupied.flatMap(path=>path.slice(1).map((b,i)=>{
    const a=path[i], axis=a[0]===b[0]?1:0;
    return {axis,at:a[1-axis],low:Math.min(a[axis],b[axis]),high:Math.max(a[axis],b[axis])};
  })).filter(l=>l.high-l.low>12);
  const axes=([0,1] as const).map(axis=>{
    const first=start[axis],last=end[axis],center=(first+last)/2;
    const values=boxes.flatMap(b=>axis===0?[b.x,b.right]:[b.y,b.bottom]);
    const offsets=lanes.filter(l=>l.axis!==axis).flatMap(l=>[l.at-12,l.at+12])
      .filter(v=>v>=0).sort((a,b)=>Math.abs(a-center)-Math.abs(b-center));
    // Keep both endpoints and outer corridors even in a crowded drawing.
    const sorted=[...new Set(values)].sort((a,b)=>Math.abs(a-center)-Math.abs(b-center));
    return [...new Set([first,last,...sorted.slice(0,50),...new Set(offsets.slice(0,30)),Math.min(first,last,...values)-gap,
      Math.max(first,last,...values)+gap])].sort((a,b)=>a-b);
  });
  const [xs,ys]=axes,width=xs.length,point=(cell:number):Point=>[xs[cell%width],ys[Math.floor(cell/width)]];
  const cell=(p:Point)=>ys.indexOf(p[1])*width+xs.indexOf(p[0]);
  const first=cell(start),last=cell(end),initial=first*3+2;
  const costs=new Map<number,number>([[initial,0]]),parents=new Map<number,number>(),distance=new Map<number,number>([[initial,0]]);
  const queue=new Queue(),visible=new Map<string,boolean>();
  const heuristic=(p:Point)=>Math.abs(p[0]-end[0])+Math.abs(p[1]-end[1]);
  queue.push({key:initial,cost:0,rank:heuristic(start)});
  let visited=0;
  while(queue.length&&++visited<=20000){
    const current=queue.pop();if(current.cost!==costs.get(current.key))continue;
    const at=Math.floor(current.key/3),direction=current.key%3,a=point(at);
    if(at===last){
      const path:Point[]=[];let key:number|undefined=current.key;
      while(key!==undefined){path.push(point(Math.floor(key/3)));key=parents.get(key);}
      return simplify(path.reverse());
    }
    const x=at%width,y=Math.floor(at/width);
    const neighbors=[x>0?at-1:-1,x<width-1?at+1:-1,y>0?at-width:-1,y<ys.length-1?at+width:-1];
    for(const next of neighbors){
      if(next<0)continue;
      const b=point(next),cache=at<next?`${at}:${next}`:`${next}:${at}`;
      if(!visible.has(cache))visible.set(cache,!boxes.some(box=>crossesBox(a,b,box)));
      if(!visible.get(cache))continue;
      const step=Math.abs(b[0]-a[0])+Math.abs(b[1]-a[1]),length=distance.get(current.key)!+step;
      if(length>maximumLength)continue;
      const axis=a[0]===b[0]?1:0,key=next*3+axis;
      let penalty=0;
      const low=Math.min(a[axis],b[axis]),high=Math.max(a[axis],b[axis]);
      for(const lane of lanes){
        if(lane.axis===axis){
          if(Math.abs(lane.at-a[1-axis])<9)
            penalty+=5*Math.max(0,Math.min(high,lane.high)-Math.max(low,lane.low));
        }else if(lane.at>low && lane.at<=high && a[1-axis]>=lane.low && a[1-axis]<=lane.high)penalty+=40;
      }
      const cost=current.cost+step+penalty+(direction!==2&&direction!==axis?18:0);
      if(cost>=(costs.get(key)??Infinity))continue;
      costs.set(key,cost);distance.set(key,length);parents.set(key,current.key);
      queue.push({key,cost,rank:cost+heuristic(b)});
    }
  }
}
