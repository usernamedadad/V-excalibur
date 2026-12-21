import {neutralResolver,detailRole} from './visualRoles';
import { expandCardContent } from '../native/cardContent';
import { z } from 'zod';
import { libraryDesignCatalog } from './catalog';
import { exactEcosystemMaterial, productCandidateInScope } from './productScope';
import { normalizeLibraryName } from './metadata';
import { builtinDefinition } from './builtinSelection';

const emphasis = z.enum(['focus','peer','support','exception']).optional()
  .describe('Mark the main subject or route as focus, secondary dependencies as support and failures as exception.');
const key = z.string().regex(/^[A-Za-z0-9][a-zA-Z0-9-]{0,45}$/);
export const graphSchema = z.object({
  title: z.string().trim().max(100).optional(),
  direction: z.enum(['right', 'down']).optional(),
  nodes: z.array(z.object({
    id: key, label: z.string().trim().min(1).max(80),
    detail: z.string().trim().max(120).optional().describe('Short responsibility or implementation detail below the name.'),
    role: z.string().trim().min(1).max(80).optional().describe('Neutral icon role such as Message broker or 数据库. Overrides name matching.'),
    emphasis,
    asset: z.string().min(1).max(120).optional().describe('Exact libraryItemId or "none". Omit for exact product matching.'),
  }).strict()).min(1).max(40),
  edges: z.array(z.object({
    from: key, to: key, label: z.string().trim().max(60).optional(),
    emphasis,
    kind: z.enum(['flow','event','both']).optional(),
  }).strict()).max(72),
}).strict();
export type Graph = z.infer<typeof graphSchema>;

// Only a unique match or an explicitly scoped product may supply a product mark.
export function exactArtwork(label: string, pool: ReturnType<typeof libraryDesignCatalog>, context: string) {
  const term = normalizeLibraryName(label);
  if (!term) return;
  const matches = pool.filter(item => productCandidateInScope(item,context) !== false &&
    [item.name,...item.aliases ?? []].some(name => normalizeLibraryName(name) === term));
  return matches.length === 1 ? matches[0] : exactEcosystemMaterial(label, pool, context);
}

export function resolveSubjects(graph: Graph, personal: readonly string[] = []) {
  const pool = libraryDesignCatalog().filter(item => !builtinDefinition(item.libraryItemId)?.template);
  const resolveRole = neutralResolver(pool);
  const ids = new Set(graph.nodes.map(n => n.id));
  if (ids.size !== graph.nodes.length) throw Error('Duplicate node ID');
  for (const e of graph.edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) throw Error('Invalid edge ' + e.from + ' → ' + e.to);
  }
  const context = [graph.title, ...graph.nodes.map(n => n.label)].join(' ');
  return graph.nodes.map(node => {
    if (node.asset === 'none') return { ...node, asset: undefined };
    if (node.asset) {
      if (!personal.includes(node.asset) && !pool.some(item => item.libraryItemId === node.asset))
        throw Error('Unknown asset ' + node.asset);
      return node;
    }
    const neutral = resolveRole(node.role ?? node.label,true);
    if (neutral) return {...node,asset:neutral};
    if (node.role) throw Error('Unknown or ambiguous symbol role for '+node.id+': '+node.role+'. Use scene_search or omit role.');
    const match = exactArtwork(node.label, pool, context);
    return { ...node, asset: match?.libraryItemId ?? resolveRole(node.label,false) ?? (node.detail ? detailRole(node.detail,pool) : undefined) };
  });
}

// ELK assigns ranks. The same native renderer as streamed AI drawings owns text
// measurement, grouped artwork, port distribution, arrow routing and export.
export async function graphRecords(graph: Graph, personal: readonly string[] = []) {
  const nodes = resolveSubjects(graph, personal);
  const {default: ELK} = await import('elkjs/lib/elk.bundled.js');
  const span = (s: string) => Array.from(s).reduce((w,c) => w + (c.charCodeAt(0)>255 ? 18 : 10),0);
  const space = Math.min(260, Math.max(96, ...graph.edges.map(e => span(e.label || '') + 36)));
  // Choose one illustration position per drawing, independent of flow direction.
  const inline = nodes.some(n=>n.detail);
  const sizes = nodes.map(n => {
    const side = n.asset && inline;
    const inset = side ? 122 : 42;
    const width = Math.min(338, Math.max(178, inset + Math.max(span(n.label)*1.13,span(n.detail || '')*.82)));
    const lines = (text:string,scale:number) => text.split('\n').reduce((sum,line)=>
      sum + Math.max(1,Math.ceil(span(line)*scale/(width-inset))),0);
    const height = 42 + lines(n.label,1.13)*26 + (n.detail ? 10 + lines(n.detail,.82)*20 : 0)
      + (n.asset && !side ? 76 : 0);
    return {id:n.id,width:Math.ceil(width),height:Math.max(side ? 108 : 72,height)};
  });
  const layout = await new ELK().layout({
    id:'_root', layoutOptions: { 'elk.algorithm':'layered', 'elk.direction':graph.direction === 'down' ? 'DOWN' : 'RIGHT',
      'elk.layered.spacing.nodeNodeBetweenLayers': String(graph.direction === 'down' ? 90 : space),
      'elk.spacing.nodeNode': graph.direction==='down' ? '68' : '56', 'elk.layered.nodePlacement.bk.fixedAlignment':'BALANCED', 'elk.layered.nodePlacement.strategy':'BRANDES_KOEPF' },
    children:sizes,
    edges:graph.edges.map((e,i) => ({id:'_edge'+i, sources:[e.from],targets:[e.to]})),
  });
  const elements: Record<string,unknown>[] = [];
  const ink = '#213451';
  if (graph.title) elements.push({id:'_title',type:'text',text:graph.title,x:12,y:-60,fontSize:30,strokeColor:ink});
  for (const n of nodes) {
    const {x=0,y=0,width=168,height=80} = layout.children!.find(c => c.id === n.id)!;
    const groupIds = ['_group-'+n.id];
    elements.push(...expandCardContent({
      type:'rectangle',id:n.id,x,y,width,height,groupIds,emphasis:n.emphasis ?? 'peer',
      roughness:.5,roundness:{type:3},cardContent:{
        title:n.label,body:n.detail,
        layout:!n.asset ? 'text' : inline ? 'icon-left' : 'icon-top',
        artwork:n.asset ? [{type:'library',libraryItemId:n.asset,width:62,height:62}] : [],
      },
    }) as Record<string,unknown>[]);
  }
  const down = graph.direction==='down';
  const boxes = new Map(layout.children!.map(c=>[c.id,c]));
  graph.edges.forEach((e,i) => {
    const a=boxes.get(e.from)!, b=boxes.get(e.to)!;
    // Keep adjacent branches on the flow axis. Leave return routes and
    // long jumps to the obstacle-aware router.
    const gap = down ? b.y!-a.y!-a.height! : b.x!-a.x!-a.width!;
    const forward = gap > 0 && gap < (down ? 180 : space+150);
    elements.push({id:'_edge'+i,type:'arrow',x:0,y:0,emphasis:e.emphasis ?? (e.kind==='event'?'exception':'peer'),
    roughness:.5,
    ...(e.kind === 'event' ? {strokeStyle:'dashed'} : e.kind === 'both' ? {startArrowhead:'arrow'} : {}),
    ...(e.label ? {label:{text:e.label,fontSize:15}} : {}),
    connection:forward
      ? {start:{id:e.from,side:down?'bottom':'right'},end:{id:e.to,side:down?'top':'left'}}
      : {start:{id:e.from},end:{id:e.to}}});
  });
  return { nodes, records:[{type:'action',action:'create'},...Array.from({length:Math.ceil(elements.length/200)},(_,i)=>({
      type:'upsert',elements:elements.slice(i*200,i*200+200),
    })),
    {type:'finish',title:graph.title || 'Diagram'}] };
}

export function parseLinks(source: string, count:number): Graph['edges'] {
  const pairs = new Map<string, Graph['edges'][number]>();
  for (const row of source.trim().split(/[,，;；\n]+/).filter(s=>s.trim())) {
    const steps = row.trim().split(/\s*(?:->|→|>|-)\s*/);
    if ((steps.length < 2 && count !== 1) || steps.some(s => !/^[1-9]\d*$/.test(s) || Number(s)>count)) throw Error('请用已选素材的编号连接，例如 1→2→3，2→4');
    for (let i=1;i<steps.length;i++) {
      const from = steps[i-1], to = steps[i];
      if (from === to) throw Error('一条连线需要两个不同的素材');
      pairs.set(from+'-'+to,{from,to});
    }
  }
  return [...pairs.values()];
}
