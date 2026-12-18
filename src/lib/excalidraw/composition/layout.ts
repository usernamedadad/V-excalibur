import type {CompositionPlan,CompositionSubject,CompositionGrid,CompositionGroup} from './plan';
import {arrangeComposition} from './topology';
import {measureGrid,gridCells} from './grid';
import {subjectArtworkSize} from './artwork';

export interface Box {x:number;y:number;width:number;height:number}
export interface TextSize {width:number;height:number}
export interface SubjectBox extends Box {main:Box;anchor:Box;art:Box;caption:Box;description?:Box;sideContact?:number}
export interface CompositionLayout {width:number;height:number;subjects:Map<string,SubjectBox>;groups:Map<string,Box>;headings:Map<string,Box>;notes:Map<string,Box>}
type Size={width:number;height:number};
type Measure=(text:string,size:number,maxWidth:number)=>TextSize;

/** One measured hierarchy owns placement. Owned resources share their owner's
 * unit; layout-only groups never acquire a visible or semantic boundary. */
export function layoutComposition(plan:CompositionPlan,measure:Measure):CompositionLayout{
  plan=arrangeComposition(plan);
  const open=plan.spacing==='open';
  const gapX=open?60:44,gapY=open?56:28;
  const rootGap=open?Math.max(68,...plan.relations.map(e=>e.label?measure(e.label,13,180).width+24:0)):48;
  const subjects=new Map(plan.subjects.map(s=>[s.id,s])),groups=new Map(plan.groups.map(g=>[g.id,g]));
  // A nested row needs room for its own connector captions too. Keep
  // unrelated rows compact, including grids with independently sized tracks.
  const rowGaps=new Map<string,number>();
  if(open)for(const group of plan.groups){
    if(group.direction!=='row'||group.grid)continue;
    const columns=new Map(group.children.map((id,index)=>[id,index]));
    for(const edge of plan.relations){
      const from=columns.get(edge.from),to=columns.get(edge.to);
      if(!edge.label || from===undefined || to===undefined || Math.abs(from-to)!==1)continue;
      const needed=measure(edge.label,14,160).width+32;
      rowGaps.set(group.id,Math.max(rowGaps.get(group.id)??gapX,needed));
    }
  }
  const memo=new Map<string,Size>(),mainSizes=new Map<string,Size>();
  const sideHeadings=new Set<string>();
  const owned=(id:string)=>plan.subjects.filter(s=>s.ownerId===id).map(s=>s.id);
  function hasIncomingFan(group:CompositionGroup){
    if(plan.direction!=='column'||group.role!=='scope'||group.direction!=='row'||group.grid)return false;
    const peers=new Set(group.children),sources=new Map<string,Set<string>>();
    for(const edge of plan.relations){
      if(edge.kind!=='request'||edge.direction!=='forward'||!peers.has(edge.to)||peers.has(edge.from)
        ||subjects.get(edge.from)?.presentation!=='bar'||(edge.fromSide&&edge.fromSide!=='bottom')
        ||(edge.toSide&&edge.toSide!=='top'))continue;
      const targets=sources.get(edge.from)||new Set<string>();targets.add(edge.to);sources.set(edge.from,targets);
    }
    return [...sources.values()].some(targets=>targets.size>=2);
  }
  function header(group:CompositionGroup,maxWidth=1000){
    const side=sideHeadings.has(group.id),textWidth=side?Math.min(maxWidth,132):maxWidth;
    const title=group.title?measure(group.title,17,textWidth):undefined;
    const note=group.description?measure(group.description,13,textWidth):undefined;
    const height=group.role!=='scope'?0:note?(title?.height||0)+(title?4:0)+note.height:title?30:0;
    const width=group.role==='scope'?Math.max(title?.width||0,note?.width||0):0;
    return {title,note,height,width,gutter:side?width+22:0};
  }
  function mainSize(s:CompositionSubject):Size{
    const caption=measure(s.name,18,176),description=s.description?measure(s.description,13,180):undefined;
    const art=!!s.depiction.object,pad=s.presentation==='illustration'?6:14;
    const bar=s.presentation==='bar',textInset=bar&&art?90:24;
    const width=Math.max(bar?240:s.kind==='resource'?116:156,Math.max(caption.width,description?.width||0)+Math.max(textInset,pad*2));
    const cap=measure(s.name,18,width-textInset),desc=s.description?measure(s.description,13,width-textInset):undefined;
    const height=bar?Math.max(66,cap.height+(desc?desc.height+5:0)+24)
      :pad*2+(art?subjectArtworkSize(s.presentation).height+10:0)+cap.height+(desc?desc.height+6:0);
    return {width,height};
  }
  function measureTree(id:string):Size{
    if(memo.has(id))return memo.get(id)!;
    const subject=subjects.get(id),group=groups.get(id);
    if(subject){
      const main=mainSize(subject);mainSizes.set(id,main);
      const sizes=owned(id).map(measureTree),w=sizes.reduce((n,s)=>n+s.width,0)+Math.max(0,sizes.length-1)*24;
      const value={width:Math.max(main.width,w),height:main.height+(sizes.length?28+Math.max(...sizes.map(s=>s.height)):0)};
      memo.set(id,value);return value;
    }
    const sizes=group!.children.map(measureTree),row=group!.direction==='row',pad=group!.role==='scope'?24:0;
    // A wide scope note can occupy the same columns as a spanning bar's fan.
    // Put that header beside the row if it would cover the first port column.
    if(header(group!).width>=sizes[0].width/2&&hasIncomingFan(group!))sideHeadings.add(id);
    const heading=header(group!);
    const grid=group!.grid?measureGrid(group!.grid,id=>memo.get(id)!,44,28):undefined;
    const width=(grid?grid.width:row?sizes.reduce((n,s)=>n+s.width,0)+(sizes.length-1)*(rowGaps.get(id)??gapX):Math.max(...sizes.map(s=>s.width)))+pad*2+heading.gutter;
    const contentHeight=grid?grid.height:row?Math.max(...sizes.map(s=>s.height)):sizes.reduce((n,s)=>n+s.height,0)+(sizes.length-1)*gapY;
    const height=(heading.gutter?Math.max(contentHeight,heading.height):contentHeight+heading.height)+pad*2;
    const title=heading.width+pad*2;
    const value={width:Math.max(width,title),height};memo.set(id,value);return value;
  }
  const result:CompositionLayout={width:0,height:0,subjects:new Map(),groups:new Map(),headings:new Map(),notes:new Map()};
  function placeChildren(ids:string[],direction:'row'|'column',box:Box,gap:number,grid?:CompositionGrid){
    if(grid){
      for(const cell of gridCells(grid,measureGrid(grid,id=>memo.get(id)!,44,28),box.width,44,28)){
        const wide=groups.has(cell.id)||subjects.get(cell.id)?.presentation==='bar';
        const width=wide?cell.width:memo.get(cell.id)!.width;
        place(cell.id,box.x+cell.x+(cell.width-width)/2,box.y+cell.y,width);
      }
      return;
    }
    const sizes=ids.map(id=>memo.get(id)!);
    const row=direction==='row',total=sizes.reduce((n,s)=>n+(row?s.width:s.height),0)+Math.max(0,ids.length-1)*gap;
    const extra=row?Math.max(0,box.width-total)/(ids.length+1):0;
    let cursor=(row?box.x:box.y)+extra;
    ids.forEach((id,index)=>{
      const size=sizes[index],wide=!row&&(groups.has(id)||subjects.get(id)?.presentation==='bar');
      const width=wide?box.width:size.width;
      place(id,row?cursor:box.x+(box.width-width)/2,row?box.y+(open&&ids===plan.roots?(box.height-size.height)/2:0):cursor,width);
      cursor+=(row?size.width:size.height)+gap+extra;
    });
  }
  function place(id:string,x:number,y:number,width:number){
    const subject=subjects.get(id),size=memo.get(id)!;
    if(subject){
      const mainSize=mainSizes.get(id)!,mainWidth=subject.presentation==='bar'?width:mainSize.width;
      const main={x:x+(width-mainWidth)/2,y,width:mainWidth,height:mainSize.height};
      const bar=subject.presentation==='bar',art=!!subject.depiction.object;
      const textWidth=main.width-(bar&&art?90:24);
      const cap=measure(subject.name,18,textWidth),desc=subject.description?measure(subject.description,13,textWidth):undefined;
      const artwork=subjectArtworkSize(subject.presentation);
      const artBox={x:main.x+(main.width-artwork.width)/2,y:main.y+(subject.presentation==='illustration'?6:14),...artwork};
      if(bar){artBox.x=main.x+16;artBox.y=main.y+(main.height-artBox.height)/2;}
      const labelY=bar?main.y+(main.height-cap.height-(desc?desc.height+5:0))/2:main.y+(art?artBox.y-main.y+artBox.height+10:subject.presentation==='illustration'?6:14);
      const labelX=bar&&art?main.x+76:main.x+12;
      const caption={x:labelX,y:labelY,width:textWidth,height:cap.height};
      const description=desc?{x:caption.x,y:caption.y+cap.height+5,width:caption.width,height:desc.height}:undefined;
      const content=[{x:caption.x+(caption.width-cap.width)/2,y:caption.y,width:cap.width,height:cap.height},
        ...(art?[artBox]:[]),...(desc&&description?[{...description,x:description.x+(description.width-desc.width)/2,width:desc.width}]:[])];
      const left=Math.min(...content.map(b=>b.x)),top=Math.min(...content.map(b=>b.y));
      const anchor=subject.presentation==='card'||bar?main:{x:left-3,y:top-3,
        width:Math.max(...content.map(b=>b.x+b.width))-left+6,height:Math.max(...content.map(b=>b.y+b.height))-top+6};
      const sideContact=subject.presentation==='illustration'&&art?artBox.y+artBox.height/2:undefined;
      result.subjects.set(id,{x,y,width,height:size.height,main,anchor,art:artBox,caption,description,sideContact});
      const children=owned(id);
      if(children.length)placeChildren(children,'row',{x,y:y+main.height+28,width,height:size.height-main.height-28},24);
      return;
    }
    const group=groups.get(id)!,pad=group.role==='scope'?24:0,heading=header(group,width-36);
    result.groups.set(id,{x,y,width,height:size.height});
    if(group.role==='scope'&&heading.title)result.headings.set(id,{x:x+18,y:y+12,width:heading.title.width+2,height:heading.title.height});
    if(group.role==='scope'&&heading.note)result.notes.set(id,{x:x+18,y:y+12+(heading.title?heading.title.height+4:0),width:heading.note.width+2,height:heading.note.height});
    const headerHeight=heading.gutter?0:heading.height;
    placeChildren(group.children,group.direction,{x:x+pad+heading.gutter,y:y+pad+headerHeight,
      width:width-pad*2-heading.gutter,height:size.height-pad*2-headerHeight},group.direction==='row'?(rowGaps.get(id)??gapX):gapY,group.grid);
  }
  const roots=plan.roots.map(measureTree),row=plan.direction==='row';
  // Align adjacent peer scopes when the only difference is one subtitle.
  if(open&&row&&!plan.grid){
    const tallest=Math.max(...roots.map(s=>s.height));
    roots.forEach((s,i)=>{
      if(groups.has(plan.roots[i])&&tallest-s.height<32)s.height=tallest;
    });
  }
  const grid=plan.grid?measureGrid(plan.grid,id=>memo.get(id)!,44,28):undefined;
  result.width=(grid?grid.width:row?roots.reduce((n,s)=>n+s.width,0)+(roots.length-1)*rootGap:Math.max(...roots.map(s=>s.width)))+64;
  result.height=(grid?grid.height:row?Math.max(...roots.map(s=>s.height)):roots.reduce((n,s)=>n+s.height,0)+(roots.length-1)*gapY)+110;
  placeChildren(plan.roots,plan.direction,{x:32,y:82,width:result.width-64,height:result.height-110},row?rootGap:gapY,plan.grid);
  return result;
}
