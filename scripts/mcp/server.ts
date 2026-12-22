import { prepareArtwork,ArtworkInputError,type ArtworkIdRepair } from './prepareArtwork';
import { compositionGuide, subjectGuide, architectureHint } from '../../src/lib/excalidraw/native/drawingGuidance';
import {neutralResolver} from '../../src/lib/excalidraw/library/visualRoles';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openRenderer } from '../renderer/session';
import { graphSchema, graphRecords, type Graph } from './illustrate';
import { compilePaths, pathSchema } from './paths';
import { trace, focus, slide, handoff } from './tour';
import type { replay, spotlight, renderSnapshot } from '../renderer/browser';
import type { SceneElement } from '../../src/lib/excalidraw/native/design';
import {appendArtwork,links} from './live/fragments';
import {LiveError} from './live/state';
import {drawOperation} from './live/drawing';
import {canvasNodes,normalizeNodeLabel} from './live/nodes';
import {errorResponse,registerLiveTools} from './live/register';
import {mcpVersion} from './version';
import { z } from 'zod';
import { planEdits } from '../../src/lib/excalidraw/native/editPlan';
import { sceneQuality } from '../../src/lib/excalidraw/native/quality';
import { builtinDefinition } from '../../src/lib/excalidraw/library/builtinSelection';
import { libraryDesignCatalog } from '../../src/lib/excalidraw/library/catalog';
import { searchQuery, searchScore, searchTerms } from '../../src/lib/excalidraw/library/search';

const id = z.string().min(1).max(512);
const ids = z.array(id).max(2000);
const scene = z.object({
  type: z.literal('excalidraw'),
  elements: z.array(z.object({
    id, type: z.string(), points: z.array(z.array(z.number()).length(2)).optional(),
    groupIds: ids.optional(), boundElements: z.array(z.object({ id }).passthrough()).nullish(),
  }).passthrough()).max(2000),
}).passthrough().refine(value => new Set(value.elements.map(e => e.id)).size === value.elements.length, 'Duplicate element ID');

const review = z.object({ original: scene, candidate: scene, scope: ids.optional() });
const inputs = {
  inspect: z.object({ scene }),
  search: z.object({ query: z.string().trim().min(1).max(80) }),
  review,
  apply: review.extend({ accept: ids }),
};
type Operation = keyof typeof inputs;

// All operations receive JSON values. No client-supplied paths are opened.
function execute(op: Operation, value: unknown) {
  if (op === 'inspect') return sceneQuality(inputs.inspect.parse(value).scene.elements);
  if (op === 'search') {
    const term=inputs.search.parse(value).query;
    const query=searchQuery(term);
    const role=neutralResolver(libraryDesignCatalog())(term,true);
    return libraryDesignCatalog().filter(item => !builtinDefinition(item.libraryItemId)?.template).map(item => ({
      item, score: item.libraryItemId===role?1000:searchScore(query, searchTerms(item.name, item.aliases)),
    })).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 12).map(entry => entry.item);
  }
  const { original, candidate, scope } = review.parse(value);
  const plan = planEdits(original.elements, candidate.elements, scope);
  if (op === 'review') return { groups: plan.groups, suggested: plan.defaults, changes: Object.fromEntries(plan.changes) };
  const { elements } = plan.select(inputs.apply.parse(value).accept);
  const files = original.files as Record<string, unknown> | undefined;
  if (elements.some(e => e.type === 'image' && !e.isDeleted && !Object.hasOwn(files ?? {}, String(e.fileId)))) {
    throw Error('The original scene does not contain the referenced image.');
  }
  if (sceneQuality(elements).dangling.length) throw Error('Dangling element reference');
  return { ...original, elements };
}


type Render = Awaited<ReturnType<typeof replay>>;
type Layout = { direction: NonNullable<Graph['direction']>; missingLabels:number[]; obstructions:number; crossings:number; aspect:number };
type Draft = { layouts:Layout[]; graph: Graph; image: Render; revision: string; assets: {id:string; asset?:string}[] };
let disconnected = false;
let session: ReturnType<typeof openRenderer> | undefined;
async function candidate(graph: Graph, direction:Layout['direction'], liveOnly=false,wrap=0) {
  graph = {...graph,direction};
  const {nodes,records,composition,unresolvedRoles} = await graphRecords(graph,wrap);
  if (disconnected) throw Error('Client disconnected');
  session ??= openRenderer().catch(error => { session = undefined; throw error; });
  const { page } = await session;
  const image = await page.evaluate(({records,composition,emphasis,skipPng}) =>
    (window as unknown as {benchmark:{replay:typeof replay}}).benchmark.replay({
      records, composition,emphasis,skipPng,prompt:'', elements:[], selectedIds:[], overview:false,
    }), {records,composition,emphasis:graph.edges.map(e=>e.emphasis),skipPng:liveOnly});
  if (image.report.omitted.length || image.report.metrics.bound !== graph.edges.length ||
    image.report.restored.dangling || image.report.restored.bound !== graph.edges.length) throw Error('Native binding check failed');
  const m = image.report.restored;
  const png = Buffer.from(image.png,'base64');
  const elements=image.data.elements;
  const max=(k:'x'|'y',d:'width'|'height')=>Math.max(...elements.map(e=>Number(e[k])+Number(e[d]||0)));
  const min=(k:'x'|'y')=>Math.min(...elements.map(e=>Number(e[k])));
  const aspect=liveOnly?(56+max('x','width')-min('x'))/Math.max(1,56+max('y','height')-min('y')):png.readUInt32BE(16)/png.readUInt32BE(20);
  const rendered=new Set(image.data.elements.map(e=>e.id));
  const missingLabels=composition?graph.edges.flatMap((e,i)=>e.label&&!rendered.has('nc-edge-e'+i+'-caption')?[i]:[]):[];
  const layout = {direction,wrap,unresolvedRoles,missingLabels,obstructions:m.textOverlap+m.lineText+m.lineNode+m.captionNode,
    crossings:m.conflictPairs,aspect};
  return {graph,image,layout,assets:nodes.map(n=>({id:n.id,asset:n.asset,drawing:'drawing' in n?n.drawing:undefined}))};
}

// Never trade a covered label for a better crop. Prefer a readable landscape
// preview when layouts have the same number of obstructed objects.
async function render(graph:Graph,onCandidate?:(candidate:{elements:SceneElement[];layout:Layout})=>Promise<void>): Promise<Draft> {
  const directions:Layout['direction'][] = graph.direction ? [graph.direction] : graph.edges.length ? ['right','down'] : ['right'];
  const results:Awaited<ReturnType<typeof candidate>>[]=[];
  let failure:unknown;
  for (const direction of directions) {
    let first=false;
    try {
      // Keep the established exact rendered-image aspect ratio for both modes.
      const result=await candidate(graph,direction,false);
      first=results.length===0;
      results.push(result);
    }catch(error){failure=error;}
    if(first&&onCandidate)await onCandidate({elements:results[0].image.data.elements,layout:results[0].layout});
  }
  if (!results.length) throw failure;
  // Respect the order and internal rows of each section. For extreme strips
  // compare a second arrangement of complete sections on the same main axis.
  const count=graph.sections?.length??0;
  if(count>=3 && results.every(r=>r.layout.aspect<.5 || r.layout.aspect>3)){
    for(const {layout} of [...results]){
      for(const wrap of new Set([Math.ceil(Math.sqrt(count)),count])){
        try{results.push(await candidate(graph,layout.direction,false,wrap));}
        catch{ /* keep the valid single-axis layout */ }
      }
    }
  }
  const cost = (l:Layout) => Math.log1p(l.crossings)*.6+Math.abs(Math.log(l.aspect/1.45));
  results.sort(({layout:a},{layout:b})=>a.missingLabels.length-b.missingLabels.length || a.obstructions-b.obstructions || cost(a)-cost(b));
  const {image,assets,graph:selected}=results[0];
  return {graph:selected,image,assets,revision:randomUUID(),layouts:results.map(r=>r.layout)};
}
const drafts = new Map<string,Draft>();
function remember(draft: Draft) {
  drafts.set(draft.revision,draft);
  while (drafts.size > 12) drafts.delete(drafts.keys().next().value!);
}
function get(revision:string) {
  const draft = drafts.get(revision);
  if (!draft) throw Error('Unknown or expired revision. Supply the graph again.');
  return draft;
}
function finalIdRepairs(repairs:ArtworkIdRepair[],elements:SceneElement[],prefix=''){
  return repairs.map(repair=>{
    const authored=new Set(repair.shapeIds.map(id=>prefix+id));
    return {...repair,finalIds:elements.filter(element=>{
      const instance=(element.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined)?.autoFlowLibrary?.instanceId;
      return authored.has(element.id)||(instance!==undefined&&authored.has(instance));
    }).map(element=>element.id)};
  });
}
function response(data:unknown, png?:string) {
  return { content:[{type:'text' as const,text:JSON.stringify(data)},
    ...(png ? [{type:'image' as const, mimeType:'image/png',data:png}] : [])] };
}
function show(draft: Draft) {
  const {graph,revision,assets,image} = draft;
  return response({revision,graph,assets,layouts:draft.layouts,quality:image.report},image.png);
}

const benchmark=process.env.MCP_BENCHMARK_MODE==='1';
const server = new McpServer({name:'v-excalibur', version:mcpVersion},{
  instructions: benchmark
    ? 'Internal rendering benchmark. Exercise the standalone rendering tools or live session tools as the test requires.'
    : 'Every drawing uses a shared editable canvas. First call canvas_start, present its link promptly, then use diagram_create for auto-layout graphs or scene_create for authored layouts, sequence diagrams, illustrations, interfaces and teaching pages. The viewer must be ready. If it has not opened, share the existing link and wait for the user; do not retry continuously, create another session or return a picture instead. Pass sessionId and revision as baseRevision. Continue editing that same canvas with canvas_edit after canvas_read, or use its extend shortcut. Deliver the canvas link, not an attachment; export only when expressly requested. Stop when complete.',
});
async function renderLiveEdit(elements:SceneElement[], selectedIds:string[], changes:unknown[]) {
  if(disconnected)throw Error('Client disconnected');
  session ??= openRenderer().catch(error=>{session=undefined;throw error;});
  const {page}=await session;
  const result=await page.evaluate(({elements,selectedIds,changes})=>
    (window as unknown as {benchmark:{replay:typeof replay}}).benchmark.replay({
      elements,selectedIds,skipPng:true,overview:false,prompt:'scoped change to this drawing',
      records:[{type:'action',action:'edit'},
        ...Array.from({length:Math.ceil(changes.length/200)},(_,i)=>({type:'upsert',elements:changes.slice(i*200,i*200+200)})),
        {type:'finish',title:'Live edit'}],
    }),{elements,selectedIds,changes});
  if(result.report.omitted.length || result.report.restored.dangling)throw Error('Native live edit did not preserve the bindings.');
  return result.data.elements;
}
async function livePreview(scene:import('./live/state').Document){
    session??=openRenderer().catch(error=>{session=undefined;throw error;});
    const {page}=await session;
    return await page.evaluate(({elements,appState})=>
      (window as unknown as {benchmark:{renderSnapshot:typeof renderSnapshot}}).benchmark.renderSnapshot(elements,appState.viewBackgroundColor),scene);
  }
const legacy=benchmark&&process.env.MCP_LEGACY_TOOLS==='1';
const {host,live,addGraph}=registerLiveTools(server,async (graph,onCandidate)=>{
  const draft=await render(graph,onCandidate);
  return {elements:draft.image.data.elements,layout:draft.layouts[0]};
},legacy,renderLiveEdit,livePreview,()=>{
  if(disconnected||session)return;
  session=openRenderer().catch(error=>{session=undefined;throw error;});
  void session.catch(()=>{});
});
const descriptions = {
  inspect:'Check native scene text, crossings, lost references and arrow binding coverage.',
  search:'Optional artwork search by product or alias. Creation tools can match names directly.',
  apply:'Return original scene with explicitly accepted review groups only. Locked groups stay protected.',
};
server.registerTool('scene_inspect',{description:descriptions.inspect,inputSchema:inputs.inspect.shape},
  args=>response(execute('inspect',args)));
if(benchmark)server.registerTool('scene_review',{
  description:'Compare two offline scenes. Omit accept to review change groups. Supply explicit accepted group IDs to return the merged scene. Locked groups stay protected.',
  inputSchema:review.extend({accept:ids.optional()}).shape,
},args=>response(execute(args.accept===undefined?'review':'apply',args)));
if(legacy)server.registerTool('scene_apply',{description:descriptions.apply,inputSchema:inputs.apply.shape},
  args=>response(execute('apply',args)));
server.registerTool('scene_search',{description:descriptions.search+(benchmark?' Set preview to see the first six in order.':''),
  inputSchema:inputs.search.extend({preview:z.boolean().optional()}).shape}, async args => {
  const matches = execute('search',args) as ReturnType<typeof libraryDesignCatalog>;
  if (!benchmark || !('preview' in args) || !args.preview || !matches.length) return response(matches);
  const draft = await render({nodes:matches.slice(0,6).map((item,i)=>({
    id:'s'+i,label:(i+1)+' · '+item.name.slice(0,72),asset:item.libraryItemId})), edges:[]});
  return response(matches,draft.image.png);
});
// Optional aliases for clients pinned to the previous tool names.
if(legacy)server.registerTool('diagram_from_paths',{
  description:'For a flow or dependency graph described by named paths. No coordinates, IDs or prior searches required. Put the primary route first. Shared nodes merge automatically. Get an editable graph, PNG and revision for tracing or export.',
  inputSchema:pathSchema.shape,
},async args=>{
  const draft = await render(compilePaths(args));
  remember(draft);
  return show(draft);
});
server.registerTool('scene_create',{
  description:`Draw a complete positioned scene. ${compositionGuide} Use canvas_start first and pass its sessionId and baseRevision; the viewer must be ready. Appends below existing content.`,
  inputSchema:{
    sessionId:benchmark?z.string().uuid().optional():z.string().uuid(),baseRevision:benchmark?z.string().uuid().optional():z.string().uuid(),
    title:z.string().trim().min(1).max(120),
    elements:z.array(z.record(z.string(),z.unknown())).min(1).max(500).describe(
      `Unique id,type,x,y from upper left. rectangle/ellipse/diamond/frame: width,height. text: text,fontSize. Captions: label:{text,strokeColor}. line/arrow: relative points starting [0,0] OR arrow connection:{start:{id},end:{id}} without points. library: width,height and name (exact product or generic role; unmatched becomes a labeled box) or libraryItemId. ${subjectGuide} Optional strokeColor,backgroundColor,fillStyle,groupIds. Font 5 or 7. Backgrounds first.`),
  },
},async ({title,elements,sessionId,baseRevision},extra)=>{
  if(Boolean(sessionId)!==Boolean(baseRevision)||(!benchmark&&!sessionId))throw Error('Open a shared canvas with canvas_start first; supply sessionId and baseRevision.');
  try {
    if(disconnected)throw Error('Client disconnected');
    if(Buffer.byteLength(JSON.stringify(elements))>2*1024*1024)throw Error('Scene exceeds 2 MiB');

    async function renderArtwork(prepared:ReturnType<typeof prepareArtwork>,skipPng:boolean,parts=prepared.shapes){
      const {fallbackFontIds,unmatchedArtwork}=prepared;
      const records:unknown[]=[{type:'action',action:'create'}];
      for(let i=0;i<parts.length;i+=200)records.push({type:'upsert',elements:parts.slice(i,i+200)});
      records.push({type:'finish',title});
      session??=openRenderer().catch(error=>{session=undefined;throw error;});
      const {page}=await session;
      const image=await page.evaluate(args=>(window as unknown as {benchmark:{replay:typeof replay}}).benchmark.replay(args),
        {records,prompt:title,elements:[],selectedIds:[],overview:false,skipPng});
      const quality={...image.report,
        ...(fallbackFontIds.length?{fallbackFontIds}:{}),
        ...(unmatchedArtwork.length?{unmatchedArtwork}:{}),
      };
      return {image,quality};
    }
    if(sessionId&&baseRevision){
      const drawing=live.get(sessionId);
      const {snapshot,replayed,result}=await drawOperation(drawing,baseRevision,'artwork',{title,elements},async (base,publish,prefix)=>{
        const prepared=prepareArtwork(title,elements),{shapes}=prepared;
        // A preliminary native subset is converted independently before the
        // full scene goes through the original renderer. It is not committed.
        // Choose complete self-contained shapes; defer arrows and frames
        // which require other elements. The full scene remains untouched.
        if(shapes.length>=4){
          const eligible=shapes.filter(shape=>shape.type!=='arrow'&&shape.type!=='frame'&&!shape.frameId);
          const initial=eligible.slice(0,Math.max(1,Math.floor(shapes.length/3)));
          const ids=new Set(initial.flatMap(shape=>shape.groupIds??[]));
          for(const shape of eligible)if(!initial.includes(shape)&&shape.groupIds?.some(id=>ids.has(id)))initial.push(shape);
          if(initial.length&&initial.length<shapes.length){
            let draft:Awaited<ReturnType<typeof renderArtwork>>|undefined;
            try{draft=await renderArtwork(prepared,true,initial);}catch{/* A subset that cannot be rendered is never published. */}
            if(draft?.image.data.elements.length&&!draft.image.report.omitted.length&&!draft.image.report.restored.dangling)
              await publish(appendArtwork(base.scene,draft.image.data.elements,prefix));
          }
        }
        const {image,quality}=await renderArtwork(prepared,true);
        const scene=appendArtwork(base.scene,image.data.elements,prefix);
        return {scene,result:{added:image.data.elements.length,quality,idRepairs:finalIdRepairs(prepared.idRepairs,scene.elements,prefix)}};
      },extra.signal);
      return response({...drawing.meta(),revision:snapshot.revision,replayed,...result,
        message:'Drawing is saved in the shared canvas. Deliver its link, not an image. For edits use canvas_read.'});
    }
    const prepared=prepareArtwork(title,elements);
    const {image,quality}=await renderArtwork(prepared,false);
    return response({scene:image.data,quality,idRepairs:finalIdRepairs(prepared.idRepairs,image.data.elements)},image.png);
  }catch(error){
    if(error instanceof LiveError)return errorResponse(error);
    if(error instanceof ArtworkInputError){
      const details={code:error.code,message:error.message,...error.details,action:error.code==='invalid-artwork'?'fix-invalid-element':'fix-element-ids-and-references',retryable:true};
      return {isError:true,content:[{type:'text' as const,text:JSON.stringify(details)}],structuredContent:details};
    }
    const details={code:'artwork-render-failed',message:'Could not render the complete drawing. No changes were committed. Check the element geometry and explicit relationships before retrying.',action:'check-drawing-input',retryable:true};
    return {isError:true,content:[{type:'text' as const,text:JSON.stringify(details)}],structuredContent:details};

  }
});

server.registerTool('diagram_create',{
  description:`Auto-layout paths (shared names merge) or nodes and edges. Product labels match built-in art automatically. For architecture: ${architectureHint} Use canvas_start first and pass its sessionId and baseRevision together; the viewer must be ready. Optional attach links existing shapes to new node IDs.`,
  inputSchema:{...graphSchema.shape,nodes:graphSchema.shape.nodes.optional(),edges:graphSchema.shape.edges.optional(),
    paths:pathSchema.shape.paths.optional(),symbols:pathSchema.shape.symbols,
    sessionId:benchmark?z.string().uuid().optional():z.string().uuid(),baseRevision:benchmark?z.string().uuid().optional():z.string().uuid(),attach:links.optional()},
},async ({sessionId,baseRevision,attach,...args},extra)=>{
  if(Boolean(sessionId)!==Boolean(baseRevision)||(attach&&!sessionId)||(!benchmark&&!sessionId))throw Error('Open a shared canvas with canvas_start first; supply sessionId and baseRevision.');
  if(args.paths&&(args.nodes||args.edges||args.sections))throw Error('Choose paths OR nodes and edges.');
  if(!args.paths&&args.symbols)throw Error('symbols requires paths.');
  const graph=args.paths?compilePaths(pathSchema.parse(args)):graphSchema.parse(args);
  if(sessionId&&baseRevision)return addGraph({sessionId,baseRevision,graph,attach},extra.signal);
  const draft=await render(graph);
  remember(draft);
  return show(draft);
});
const revision = z.string().uuid();
if(legacy)server.registerTool('diagram_view',{description:'Recall a revision, its editable graph, PNG, asset choices and quality report.',
  inputSchema:{revision}},({revision})=>show(get(revision)));
if(benchmark)server.registerTool('diagram_revise',{
  description:'Create a new version by upserting nodes by id, removing nodes and incident links or replacing the edge list. The previous revision stays available. Partial upserts retain unspecified fields. Omit direction to compare layouts again.',
  inputSchema:{revision,sections:graphSchema.shape.sections,style:graphSchema.shape.style,upsert:z.array(graphSchema.shape.nodes.element.partial().required({id:true})).max(40).optional(),remove:z.array(id).max(40).optional(),
    edges:graphSchema.shape.edges.optional(),title:graphSchema.shape.title,direction:graphSchema.shape.direction},
}, async args=>{
  const prev = get(args.revision).graph;
  const nodes = new Map(prev.nodes.map(n=>[n.id,n]));
  for (const id of args.remove ?? []) if(!nodes.delete(id)) throw Error('Unknown node '+id);
  for (const n of args.upsert ?? []) nodes.set(n.id,graphSchema.shape.nodes.element.parse({...nodes.get(n.id),...n}));
  const sections=args.sections??prev.sections?.map(s=>({...s,rows:s.rows.map(row=>row.filter(id=>nodes.has(id))).filter(row=>row.length)})).filter(s=>s.rows.length);
  const graph = graphSchema.parse({sections,style:args.style??prev.style,title:args.title ?? prev.title, direction:args.direction,
    nodes:[...nodes.values()],edges:args.edges ?? prev.edges.filter(e=>nodes.has(e.from)&&nodes.has(e.to))});
  const draft = await render(graph);
  remember(draft);
  return show(draft);
});
async function highlight(draft:Draft, selection:ReturnType<typeof trace>) {
  const {page} = await session!;
  return page.evaluate(input => (window as unknown as {benchmark:{spotlight:typeof spotlight}}).benchmark.spotlight(input),
    {elements:draft.image.data.elements,...selection,indices:selection.nodes.map(id=>draft.graph.nodes.findIndex(n=>n.id===id))});
}

if(benchmark)server.registerTool('diagram_trace',{
  description:'Pass a diagram revision alone to view its graph, PNG and quality. Add from to highlight a directed path or dependencies.',
  inputSchema:{revision,...focus.shape,from:focus.shape.from.optional()},
},async ({revision,...spec})=>{
  const draft=get(revision);
  if(!spec.from&&!spec.to&&spec.upstream===undefined)return show(draft);
  const selection=trace(draft.graph,focus.parse(spec));
  return response({revision,nodes:selection.nodes,edges:selection.edges.map(i=>draft.graph.edges[i])},
    await highlight(draft,selection));
});

if(!benchmark)server.registerTool('diagram_trace',{
  description:'Analyze an existing committed live canvas. Use node labels or full native shape IDs. Find reachable downstream/upstream nodes or the shortest directed path; does not edit or draw anything. Set previewImage=true only for explicit visual inspection of the traced path.',
  inputSchema:{revision,from:id,to:id.optional(),upstream:z.boolean().optional(),previewImage:z.boolean().optional()},
},async ({revision,from,to,upstream,previewImage})=>{
  const snapshot=live.byRevision(revision);
  if(!snapshot)throw Error('Only committed live canvas revisions can be traced.');
  const nodes=canvasNodes(snapshot.scene);
  const identify=(value:string)=>{
    const exact=nodes.find(n=>n.id===value);
    if(exact)return exact.id;
    const matches=nodes.filter(n=>normalizeNodeLabel(n.label)===normalizeNodeLabel(value));
    if(matches.length!==1)throw Error('Find the node with canvas_read and use its unique native ID.');
    return matches[0].id;
  };
  const start=identify(from),end=to?identify(to):undefined;
  const available=new Set(nodes.map(n=>n.id));
  const arrows=snapshot.scene.elements.flatMap(e=>{
    if(e.type!=='arrow')return [];
    const a=(e.startBinding as {elementId?:string}|null)?.elementId;
    const b=(e.endBinding as {elementId?:string}|null)?.elementId;
    if(!a||!b||!available.has(a)||!available.has(b))return [];
    const both=Boolean(e.startArrowhead)&&Boolean(e.endArrowhead);
    return [{id:e.id,a:upstream?b:a,b:upstream?a:b,both}];
  });
  const queue=[start],visited=new Set(queue),edges=new Set<string>();
  const prev=new Map<string,{node:string,edge:string}>();
  for(const current of queue)for(const arrow of arrows){
    const next=current===arrow.a?arrow.b:current===arrow.b&&arrow.both?arrow.a:undefined;
    if(!next)continue;
    edges.add(arrow.id);
    if(visited.has(next))continue;
    visited.add(next);prev.set(next,{node:current,edge:arrow.id});queue.push(next);
  }
  let route=queue,used=[...edges];
  if(end){
    if(!visited.has(end))throw Error('No directed path in this canvas revision.');
    route=[end];used=[];
    while(route[0]!==start){const step=prev.get(route[0])!;route.unshift(step.node);used.unshift(step.edge);}
  }
  const selected=route.map(id=>nodes.find(n=>n.id===id)!);
  let png:string|undefined;
  if(previewImage){
    const ids=new Set([...route,...used,...selected.flatMap(n=>n.textIds)]);
    const groups=new Set(snapshot.scene.elements.filter(e=>ids.has(e.id)).flatMap(e=>Array.isArray(e.groupIds)?e.groupIds:[]));
    const elements=snapshot.scene.elements.map(e=>{
      const meta=e.customData as {autoFlowConnectorCaption?:{arrowId:string}}|undefined;
      const visible=ids.has(e.id)||ids.has(String(e.containerId))||ids.has(String(meta?.autoFlowConnectorCaption?.arrowId))
        ||Array.isArray(e.groupIds)&&e.groupIds.some(id=>groups.has(id));
      return visible?e:{...e,opacity:Math.round(Number(e.opacity??100)*.14)};
    });
    png=await livePreview({...snapshot.scene,elements});
  }
  return response({revision,nodes:selected.map(({id,label})=>({id,label})),edges:used},png);
});
server.registerTool('diagram_export',{
  description:(benchmark?'Export a live canvas or offline graph revision directly as PNG or Excalidraw. Offline graphs also support JSON and guided HTML. ':'Only when the user explicitly requests a file export, export an already committed shared canvas revision. Never use export as the normal response to a drawing request. ')+(process.env.MCP_EXPORT_DIR?'Set a new basename for disk export.':(benchmark?'Inline only. Omit basename. HTML requires MCP_EXPORT_DIR.':'Inline only. Omit basename.')),
  inputSchema:{revision,basename:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),format:benchmark?z.enum(['png','excalidraw','html','json']).optional():z.enum(['png','excalidraw']).optional(),...(benchmark?{steps:z.array(slide).max(8).optional()}:{})},
},async ({revision,basename,format:requestedFormat='excalidraw',...args})=>{
  const format=requestedFormat as 'png'|'excalidraw'|'html'|'json';
  const steps=benchmark&&'steps' in args?args.steps as z.infer<typeof slide>[]|undefined:undefined;
  if(steps&&format!=='html')throw Error('Use HTML for guided steps');
  if(format==='html'&&!basename)throw Error('Supply a basename for HTML export');
  const snapshot=live.byRevision(revision);
  if(!snapshot&&!benchmark)throw Error('Only committed shared canvas revisions can be exported.');
  if(snapshot&&(format==='json'||format==='html'))throw Error('Live revisions support png and excalidraw.');
  const draft=snapshot?undefined:get(revision);
  const data=snapshot?snapshot.scene:format==='json'?draft!.graph:draft!.image.data;
  let png=draft?.image.png;
  if(snapshot&&format==='png')png=await livePreview(snapshot.scene);
  if(!basename)return format==='png'?response({revision},png):response(data);
  const directory = process.env.MCP_EXPORT_DIR;
  if (!directory || /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(basename)) throw Error('Configure MCP_EXPORT_DIR and use a safe filename');
  const name = basename+'.'+format;
  let output:Buffer|string = format==='png' ? Buffer.from(png!,'base64') : JSON.stringify(data);
  if (format === 'html'&&draft) {
    const {image}=draft;
    const slides = [{title:'Overview',png:image.png}];
    for (const step of steps ?? []) {
      slides.push({title:step.title,png:await highlight(draft,trace(draft.graph,step))});
    }
    output = handoff(draft.graph.title || 'V-Excalibur',image.data,slides);
  }
  try {
    await writeFile(join(directory,name),output,{flag:'wx'});
  } catch { throw Error('Cannot create export. Check the directory and use a new name.'); }
  return response({revision,name});
});
// The stdio transport does not forward stdin EOF to onclose. A renderer
// can also still be starting when the host disconnects.
function disconnect() {
  if (disconnected) return;
  disconnected = true;
  host.close();
  void session?.then(renderer=>renderer.close()).catch(()=>{process.exitCode=1;});
}
process.stdin.once('end',disconnect);
server.server.onclose=disconnect;
server.connect(new StdioServerTransport()).catch(()=>{process.exitCode=1;});
