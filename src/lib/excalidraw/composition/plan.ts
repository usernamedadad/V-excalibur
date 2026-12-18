import {z} from 'zod';

const id=z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
const short=z.string().trim().min(1).max(120);
const style=z.object({strokeColor:z.string().max(40).optional(),backgroundColor:z.string().max(40).optional(),textColor:z.string().max(40).optional()}).strict().optional();
const span=z.number().int().min(1).max(12).optional();
const grid=z.array(z.object({id,row:z.number().int().min(0).max(11),column:z.number().int().min(0).max(11),rowSpan:span,columnSpan:span}).strict()).min(1).max(30).optional();
const side=z.enum(['left','right','top','bottom']).optional();
export const compositionPlanSchema=z.object({
  title:z.string().max(120),direction:z.enum(['column','row']),
  view:z.object({kind:z.enum(['business','application','deployment','data','interaction']),focus:short,boundary:short,level:short}).strict().optional(),
  spacing:z.enum(['open','compact']).optional(),
  arrangement:z.enum(['relations','listed']).optional(),
  ink:z.string().max(40).default('#34465b'),accent:z.string().max(40).default('#3976b8'),
  subjects:z.array(z.object({id,name:short,kind:z.enum(['object','capability','resource']),
    depiction:z.object({object:z.string().max(100),concept:z.string().max(100).optional(),source:z.enum(['auto','draw']).optional(),description:z.string().max(400),
      queries:z.array(z.string().min(1).max(80)).max(5).default([]),features:z.array(z.string().max(100)).max(6).default([])}).strict(),
    identity:z.preprocess(v=>v===null||v===''?undefined:v,z.string().max(100).optional()),
    ownerId:z.preprocess(v=>v===null||v===''?undefined:v,id.optional()),
    presentation:z.enum(['illustration','card','bar','text']),description:z.string().max(180).default(''),style,
  }).strict()).min(1).max(45),
  groups:z.array(z.object({id,title:z.string().max(100),description:z.string().max(180).optional(),role:z.enum(['scope','layout']),direction:z.enum(['row','column']),
    appearance:z.enum(['none','outline','tint']),children:z.array(id).min(1).max(30),style,grid,
  }).strict()).max(40),
  roots:z.array(id).min(1).max(30),grid,
  relations:z.array(z.object({id,from:id,to:id,label:z.string().max(100).default(''),
    kind:z.enum(['request','data','event','dependency']),direction:z.enum(['forward','both']),fromSide:side,toSide:side,
  }).strict()).max(80),
}).strict();
export type CompositionPlan=z.infer<typeof compositionPlanSchema>;
export type CompositionSubject=CompositionPlan['subjects'][number];
export type CompositionGroup=CompositionPlan['groups'][number];
export type CompositionGrid=NonNullable<CompositionPlan['grid']>;
export const subjectAnchor=(id:string)=>`nc-${id}`;
export const subjectGroup=(id:string)=>`nc-subject-${id}`;
export const relationElement=(id:string)=>`nc-edge-${id}`;

/** References and ownership are explicit; geometric containment never creates
 * logical membership or a new relation. Layout groups are not connectable. */
export function parseCompositionPlan(value:unknown):CompositionPlan{
  const plan=compositionPlanSchema.parse(value),all=[...plan.subjects,...plan.groups];
  // An explicit illustrated concept is still a drawing request. Do not silently
  // drop its artwork because the model left the redundant object field empty.
  for(const subject of plan.subjects){
    if(subject.presentation==='illustration'&&!subject.depiction.object.trim()&&subject.depiction.concept?.trim())
      subject.depiction.object=subject.depiction.concept.trim();
  }
  const byId=new Map(all.map(e=>[e.id,e]));
  if(byId.size!==all.length)throw Error('主体和分组ID重复');
  const subjects=new Map(plan.subjects.map(s=>[s.id,s]));
  const appearances=new Map<string,number>();
  const visit=(id:string,trail:Set<string>)=>{
    if(!byId.has(id)||trail.has(id))throw Error(`布局引用或循环无效：${id}`);
    if(trail.size>6)throw Error('布局层级过深');
    appearances.set(id,(appearances.get(id)||0)+1);
    const value=byId.get(id)!;
    const children='children' in value?value.children:plan.subjects.filter(s=>s.ownerId===id).map(s=>s.id);
    children.forEach(child=>visit(child,new Set([...trail,id])));
  };
  for(const subject of plan.subjects){
    if(subject.ownerId&&!subjects.has(subject.ownerId))throw Error(`所属主体不存在：${subject.ownerId}`);
  }
  plan.roots.forEach(root=>visit(root,new Set()));
  for(const e of all)if(appearances.get(e.id)!==1)throw Error(`主体必须有唯一布局归属：${e.id}`);
  validateGrid(plan.grid,plan.roots);
  plan.groups.forEach(group=>validateGrid(group.grid,group.children));
  const edgeIds=new Set<string>();
  for(const edge of plan.relations){
    const a=byId.get(edge.from),b=byId.get(edge.to);
    if(!a||!b||edge.from===edge.to||edgeIds.has(edge.id))throw Error(`关系引用无效：${edge.id}`);
    if(('role' in a&&a.role==='layout')||('role' in b&&b.role==='layout'))throw Error('布局组不是业务关系端点');
    edgeIds.add(edge.id);
  }
  return plan;
}

function validateGrid(grid:CompositionPlan['grid'],children:string[]){
  if(!grid)return;
  if(grid.length!==children.length||new Set(grid.map(c=>c.id)).size!==children.length||grid.some(c=>!children.includes(c.id)))
    throw Error('grid须恰好安排所属层级的全部直接成员，不改变业务归属');
  const occupied=new Set<string>();
  for(const cell of grid){
    const bottom=cell.row+(cell.rowSpan||1),right=cell.column+(cell.columnSpan||1);
    if(bottom>12||right>12)throw Error('grid跨度超出布局范围');
    for(let row=cell.row;row<bottom;row++)for(let col=cell.column;col<right;col++){
      const key=`${row}:${col}`;if(occupied.has(key))throw Error('grid成员不能重叠');occupied.add(key);
    }
  }
}
