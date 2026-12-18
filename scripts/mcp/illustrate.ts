import {z} from 'zod';
import {graphSchema as base,graphRecords as cards,resolveSubjects} from '../../src/lib/excalidraw/library/graph';
import {neutralResolver,detailRole} from '../../src/lib/excalidraw/library/visualRoles';
import {libraryDesignCatalog} from '../../src/lib/excalidraw/library/catalog';
import {parseCompositionPlan,subjectGroup,type CompositionGroup} from '../../src/lib/excalidraw/composition/plan';
import {motif,roleMotif,sketch,stroke} from './sketch';

const key=base.shape.nodes.element.shape.id;
const side=z.enum(['top','bottom','left','right']).optional();
export const graphSchema=base.extend({
  style:z.enum(['sketch','cards']).optional().describe('Default sketch. Use cards for a uniform compact technical diagram.'),
  nodes:z.array(base.shape.nodes.element.extend({
    drawing:z.union([motif,z.array(stroke).min(1).max(40)]).nullable().optional()
      .describe('Editable illustration instead of an icon. Choose a motif or draw local strokes on a 100 × 80 pad. Lines use offsets starting at [0,0].'),
  })).min(1).max(40),
  edges:z.array(base.shape.edges.element.extend({fromSide:side,toSide:side})).max(72),
  sections:z.array(z.object({
    title:z.string().trim().max(80),note:z.string().trim().max(120).optional(),
    rows:z.array(z.array(key).min(1).max(12)).min(1).max(12),
  }).strict()).max(12).optional().describe('Optional ordered regions. List every node ID once, row by row. Empty title hides the frame. Direction arranges regions.'),
});
export type Graph=z.infer<typeof graphSchema>;

async function ranks(graph:Graph) {
  const {default:ELK}=await import('elkjs/lib/elk.bundled.js');
  const down=graph.direction==='down';
  const layout=await new ELK().layout({id:'_root',layoutOptions:{
    'elk.algorithm':'layered','elk.direction':down?'DOWN':'RIGHT',
    'elk.layered.nodePlacement.bk.fixedAlignment':'BALANCED'},
    children:graph.nodes.map(n=>({id:n.id,width:160,height:148})),
    edges:graph.edges.map((e,i)=>({id:'_edge'+i,sources:[e.from],targets:[e.to]}))});
  const layers=new Map<number,string[]>();
  const axis=down?'y':'x',cross=down?'x':'y';
  for(const box of layout.children!.sort((a,b)=>a[cross]!-b[cross]!)){
    const rank=Math.round(box[axis]!);
    const layer=layers.get(rank)??[];
    layer.push(box.id);
    layers.set(rank,layer);
  }
  return [...layers].sort(([a],[b])=>a-b).map(([,ids])=>ids);
}

const palette=[['#2463a8','#bfddff'],['#13796e','#a1e9d5'],['#9d561b','#ffda99'],['#7344ac','#dfccff']];
export async function graphRecords(graph:Graph,wrap=0){
  // Agent-authored role phrases are hints. An unknown role should not
  // invalidate the rest of a drawing. Explicit asset IDs stay strict.
  const pool=libraryDesignCatalog(),resolve=neutralResolver(pool);
  const unresolvedRoles:string[]=[];
  graph={...graph,nodes:graph.nodes.map(n=>{
    if(!n.role||n.asset||n.drawing||resolve(n.role,true))return n;
    const asset=detailRole(n.role,pool);
    if(!asset)unresolvedRoles.push(n.id);
    return {...n,role:undefined,asset:asset??'none'};
  })};
  if(graph.style==='cards'){
    if(graph.sections?.length||graph.nodes.some(n=>n.drawing)||graph.edges.some(e=>e.fromSide||e.toSide)) throw Error('Use sketch for sections or drawings.');
    return {...await cards(graph),composition:undefined,unresolvedRoles};
  }
  const resolved=resolveSubjects({...graph,nodes:graph.nodes.map(n=>n.drawing?{...n,asset:'none'}:n)});
  const names=new Map(libraryDesignCatalog().map(item=>[item.libraryItemId,item.name]));
  const groups:CompositionGroup[]=[],roots:string[]=[],parts:unknown[]=[];
  const ids=new Map(graph.nodes.map((n,i)=>[n.id,'n'+i]));
  const ref=(id:string)=>{const value=ids.get(id);if(!value)throw Error('Unknown section member '+id);return value;};
  const colors=new Map<string,string[]>();
  const region=new Map<string,number>();
  const down=graph.direction==='down';
  function group(children:string[],row:boolean,title='',description='',accent=palette[0][0]){
    if(children.length===1&&!title)return children[0];
    const id='g'+groups.length;
    groups.push({id,title,description,children,role:title?'scope':'layout',appearance:title?'tint':'none',
      direction:row?'row':'column',style:{strokeColor:accent,textColor:accent}});
    return id;
  }
  if(graph.sections?.length){
    graph.sections.forEach(({title,note,rows},i)=>{
      const paletteEntry=palette[i%palette.length];
      rows.flat().forEach(id=>{colors.set(id,paletteEntry);region.set(id,i);});
      roots.push(group(rows.map(row=>group(row.map(ref),true)),false,title,note,paletteEntry[0]));
    });
    if(wrap){
      const ordered=roots.splice(0);
      for(let i=0;i<ordered.length;i+=wrap)roots.push(group(ordered.slice(i,i+wrap),down));
    }
  } else {
    const layers=await ranks(graph);
    for(const ids of layers) roots.push(group(ids.map(ref),down));
    // A chain or a wide fan can exceed the per-level plan limit.
    for(const g of groups) if(g.children.length>30){
      const tail=g.children.splice(20);
      g.children.push(group(tail,down));
    }
    if(roots.length>30)roots.push(group(roots.splice(20),!down));
  }
  const nodes=resolved.map((n,i)=>{
    const original=graph.nodes[i],id=ref(n.id);
    const auto=n.asset?.startsWith('lib-system-symbols-')&&!original.asset ? roleMotif(names.get(n.asset)??''):undefined;
    const drawing=original.drawing??auto;
    const [accent,wash]=n.emphasis==='exception'?['#b94b29','#ffc2a8']:
      colors.get(n.id)??palette[n.emphasis==='focus'?1:0];
    const local=Array.isArray(drawing)?drawing:drawing?sketch(drawing,accent,wash):
      n.asset?[{type:'library',libraryItemId:n.asset,x:0,y:0,width:100,height:80}]:[];
    local.forEach((part,k)=>parts.push({id:'art-'+id+'-'+k,groupIds:[subjectGroup(id)],
      ...(drawing?{...(Array.isArray(drawing)?{artworkBounds:{width:100,height:80}}:{}),strokeColor:'#25344a',strokeWidth:1.9,roughness:1.05,fillStyle:'solid'}:{}),...part}));
    return {...n,asset:drawing?undefined:n.asset,drawing:typeof drawing==='string'?drawing:drawing?'custom':undefined,
      subject:{id,name:n.label,description:n.detail??'',kind:'object',presentation:local.length?'illustration':'card',
        style:{strokeColor:accent,textColor:n.emphasis==='focus'?accent:'#203049'},
        depiction:{object:local.length?n.label:'',description:n.detail??''}}};
  });
  const composition=parseCompositionPlan({spacing:'open',title:graph.title??'',direction:down?'column':'row',roots,groups,
    subjects:nodes.map(n=>n.subject),relations:graph.edges.map((e,i)=>{
      const a=region.get(e.from),b=region.get(e.to);
      const across=!wrap&&a!==undefined&&b!==undefined&&a!==b;
      const start=down?'bottom':'right',end=down?'top':'left';
      return {id:'e'+i,from:ref(e.from),to:ref(e.to),
      fromSide:e.fromSide??(across?(a<b?start:end):undefined),
      toSide:e.toSide??(across?(a<b?end:start):undefined),
      direction:e.kind==='both'?'both':'forward',kind:e.kind==='event'?'event':'request',label:e.label??''};})});
  const records:unknown[]=[{type:'action',action:'create'}];
  for(let i=0;i<parts.length;i+=200)records.push({type:'upsert',elements:parts.slice(i,i+200)});
  records.push({type:'finish',title:graph.title||'Diagram'});
  return {nodes,records,composition,unresolvedRoles};
}
