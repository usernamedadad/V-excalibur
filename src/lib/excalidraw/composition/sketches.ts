import {z} from 'zod';
import {artworkSkeletonSchema,type NativeSkeleton} from '../native/protocol';
import {normalizeSkeleton} from '../native/normalizeSkeleton';
import {subjectGroup,type CompositionSubject} from './plan';
import {supplyLibraryDimensions} from './libraryDimensions';
import {assertSketchReadability} from './sketchReadability';

const packet=z.object({
  id:z.string(),
  viewport:z.object({width:z.number().positive().max(2000),height:z.number().positive().max(2000)}).strict().optional(),
  // Some models repeat the subject's display name. The plan still owns that label.
  name:z.string().max(160).optional(),
  elements:z.array(z.unknown()).max(120),
  materialReason:z.string().max(400).optional(),
}).strict();
const envelope=z.object({subjects:z.array(z.unknown()).max(120)}).strict();
export function subjectSketch(value:unknown,subjects:ReadonlyMap<string,CompositionSubject>,allowed:ReadonlyMap<string,string[]>,sizes:ReadonlyMap<string,{width:number;height:number}>=new Map()):{subjectId:string;elements:NativeSkeleton[]}{
  const parsed=packet.parse(value),subject=subjects.get(parsed.id);
  if(!subject)throw Error(`未规划的主体：${parsed.id}`);
  if(!subject.depiction.object)throw Error(`主体「${subject.name}」规划使用文字表达，不接受额外图案`);
  const elements=parsed.elements.map(e=>{
    if(e&&typeof e==='object'&&'artworkBounds' in e)throw Error('图元不能自行指定内部画板；使用主体的viewport');
    return artworkSkeletonSchema.parse(normalizeSkeleton(supplyLibraryDimensions(e,sizes)));
  });
  if(!elements.length&&subject.depiction.object)throw Error(`主体图案尚未输出：${subject.name}`);
  if(allowed.get(subject.id)?.length&&!elements.some(e=>e.type==='library')&&!parsed.materialReason?.trim())
    throw Error(`主体「${subject.name}」已有对应素材；可复用并补绘内部内容。若确实不适合，请以materialReason说明具体缺失特征。`);
  assertSketchReadability(elements,subject,parsed.viewport);
  const ids=new Set<string>();
  return {subjectId:subject.id,elements:elements.map(e=>{
    if(ids.has(e.id))throw Error('主体图案ID重复');ids.add(e.id);
    if(e.connection||e.children||e.contentLayout||e.contentRows||e.contentSlots||e.start||e.end||e.frameId||e.type==='frame')throw Error('主体图案仅包含自身原生笔画，不包含整图关系或布局');
    if(e.type==='library'&&!allowed.get(subject.id)?.includes(e.libraryItemId!))throw Error(`素材不属于所需图形：${subject.name}`);
    const id=`art-${subject.id}-${ids.size}`;
    return {...e,id,groupIds:[subjectGroup(subject.id)],...(parsed.viewport?{artworkBounds:parsed.viewport}:{})};
  })};
}

/** Stream complete subject packets. A half-drawn motif never changes another
 * subject's layout; the final envelope still receives strict JSON validation. */
export class SubjectSketchDecoder {
  private buffer='';private cursor=-1;
  feed(text:string,final=false):unknown[]{
    this.buffer+=text;if(this.buffer.length>1_000_000)throw Error('主体图案过大');
    if(this.cursor<0){const found=this.buffer.match(/^\s*\{\s*"subjects"\s*:\s*\[/);if(found)this.cursor=found[0].length;}
    const result:unknown[]=[];
    while(this.cursor>=0&&this.cursor<this.buffer.length){
      while(/[\s,]/.test(this.buffer[this.cursor]||''))this.cursor++;
      if(this.buffer[this.cursor]!== '{')break;
      let depth=0,quoted=false,escaped=false,end=-1;
      for(let i=this.cursor;i<this.buffer.length;i++){
        const c=this.buffer[i];
        if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}
        else if(c==='"')quoted=true;else if(c==='{'||c==='[')depth++;else if(c==='}'||c===']')depth--;
        if(!depth){end=i+1;break;}
      }
      if(end<0)break;
      result.push(JSON.parse(this.buffer.slice(this.cursor,end)));this.cursor=end;
    }
    if(final)envelope.parse(JSON.parse(this.buffer));
    return result;
  }

  /** Only a declared fixed artboard permits primitive previews: fitting a new
   * bounding box after every stroke would make the illustration jump around. */
  preview():unknown|undefined{
    if(this.cursor<0)return;
    const head=this.buffer.slice(this.cursor).match(/^\s*\{\s*"id"\s*:\s*("(?:\\.|[^"\\])*")\s*,\s*"viewport"\s*:\s*(\{[^{}]*\})\s*,\s*"elements"\s*:\s*\[/);
    if(!head)return;
    const elements:unknown[]=[];let start=-1,depth=0,quoted=false,escaped=false;
    const tail=this.buffer.slice(this.cursor+head[0].length);
    for(let i=0;i<tail.length;i++){
      const c=tail[i];
      if(start<0){if(/[\s,]/.test(c))continue;if(c!== '{')break;start=i;depth=1;continue;}
      if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}
      else if(c==='"')quoted=true;else if(c==='{'||c==='[')depth++;else if(c==='}'||c===']')depth--;
      if(depth===0){elements.push(JSON.parse(tail.slice(start,i+1)));start=-1;}
    }
    if(elements.length)return {id:JSON.parse(head[1]),viewport:JSON.parse(head[2]),elements};
  }
}
