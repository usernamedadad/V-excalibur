import {skeletonSchema} from '../../src/lib/excalidraw/native/protocol';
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
async function render(graph:Graph,liveOnly=false): Promise<Draft> {
  const directions:Layout['direction'][] = graph.direction ? [graph.direction] : graph.edges.length ? ['right','down'] : ['right'];
  const results:Awaited<ReturnType<typeof candidate>>[]=[];
  let failure:unknown;
  for (const direction of directions) {
    try { results.push(await candidate(graph,direction,liveOnly)); }
    catch (error) { failure=error; }
  }
  if (!results.length) throw failure;
  // Respect the order and internal rows of each section. For extreme strips
  // compare a second arrangement of complete sections on the same main axis.
  const count=graph.sections?.length??0;
  if(count>=3 && results.every(r=>r.layout.aspect<.5 || r.layout.aspect>3)){
    for(const {layout} of [...results]){
      for(const wrap of new Set([Math.ceil(Math.sqrt(count)),count])){
        try{results.push(await candidate(graph,layout.direction,liveOnly,wrap));}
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
function response(data:unknown, png?:string) {
  return { content:[{type:'text' as const,text:JSON.stringify(data)},
    ...(png ? [{type:'image' as const, mimeType:'image/png',data:png}] : [])] };
}
function show(draft: Draft) {
  const {graph,revision,assets,image} = draft;
  return response({revision,graph,assets,layouts:draft.layouts,quality:image.report},image.png);
}

const server = new McpServer({name:'v-excalibur', version:mcpVersion},{
  instructions:'Use scene_create for freeform art, interfaces and teaching pages, diagram_create for connected flows. For live work first call canvas_start and share its link. Pass sessionId and revision as baseRevision to either creator. Submit once. Continue on that canvas with canvas_edit: extend a named box directly, otherwise canvas_read first. Stop when complete.',
});
async function renderLiveEdit(elements:SceneElement[], selectedIds:string[], changes:unknown[]) {
  if(disconnected)throw Error('Client disconnected');
  session ??= openRenderer().catch(error=>{session=undefined;throw error;});
  const {page}=await session;
  const result=await page.evaluate(({elements,selectedIds,changes})=>
    (window as unknown as {benchmark:{replay:typeof replay}}).benchmark.replay({
      elements,selectedIds,skipPng:true,overview:false,prompt:'scoped change to this drawing',
      records:[{type:'action',action:'edit'},{type:'upsert',elements:changes},{type:'finish',title:'Live edit'}],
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
const legacy=process.env.MCP_LEGACY_TOOLS==='1';
const {host,live,addGraph}=registerLiveTools(server,async graph=>{
  const draft=await render(graph,true);
  return {elements:draft.image.data.elements,layout:draft.layouts[0]};
},legacy,renderLiveEdit,livePreview,()=>{
  if(disconnected||session)return;
  session=openRenderer().catch(error=>{session=undefined;throw error;});
  void session.catch(()=>{});
});
const descriptions = {
  inspect:'Check native scene text, crossings, lost references and arrow binding coverage.',
  search:'Find built-in editable artwork by product name or alias.',
  apply:'Return original scene with explicitly accepted review groups only. Locked groups stay protected.',
};
server.registerTool('scene_inspect',{description:descriptions.inspect,inputSchema:inputs.inspect.shape},
  args=>response(execute('inspect',args)));
server.registerTool('scene_review',{
  description:'Compare two offline scenes. Omit accept to review change groups. Supply explicit accepted group IDs to return the merged scene. Locked groups stay protected.',
  inputSchema:review.extend({accept:ids.optional()}).shape,
},args=>response(execute(args.accept===undefined?'review':'apply',args)));
if(legacy)server.registerTool('scene_apply',{description:descriptions.apply,inputSchema:inputs.apply.shape},
  args=>response(execute('apply',args)));
server.registerTool('scene_search',{description:descriptions.search+' Set preview to see the first six in order.',
  inputSchema:inputs.search.extend({preview:z.boolean().optional()}).shape}, async args => {
  const matches = execute('search',args) as ReturnType<typeof libraryDesignCatalog>;
  if (!args.preview || !matches.length) return response(matches);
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
  description:'Draw actual editable illustrations, wireframes, plots and teaching panels using positioned shapes. For live drawing include sessionId and baseRevision from canvas_start or canvas_read. Appends one complete section below existing content. Omit both for offline PNG and native scene.',
  inputSchema:{
    sessionId:z.string().uuid().optional(),baseRevision:z.string().uuid().optional(),
    title:z.string().trim().min(1).max(120),
    elements:z.array(z.record(z.string(),z.unknown())).min(1).max(500).describe(
      'Canvas units from upper left. Each object needs id,type,x,y. rectangle/diamond/ellipse: width,height. text: text,fontSize,width,height. line/arrow: points relative to x,y starting [0,0]. library: libraryItemId from scene_search,width,height. Optional strokeColor,backgroundColor,fillStyle,groupIds. Omit fontFamily or use 5 or 7. Draw background before content.'),
  },
},async ({title,elements,sessionId,baseRevision})=>{
  if(Boolean(sessionId)!==Boolean(baseRevision))throw Error('Live drawing needs both sessionId and baseRevision.');
  try {
    const drawing=sessionId?live.get(sessionId):undefined;
    const base=baseRevision?drawing?.assertAgentBase(baseRevision):undefined;
    if(disconnected)throw Error('Client disconnected');
    if(Buffer.byteLength(JSON.stringify(elements))>2*1024*1024)throw Error('Scene exceeds 2 MiB');
    // External clients may send font IDs that the bundled renderer lacks.
    // Fall back to its own default without relaxing validation of geometry.
    const fonts=new Set<number>();
    function supportedFont(value:Record<string,unknown>){
      const id=value.fontFamily;
      if(typeof id!=='number'||id===5||id===7)return value;
      fonts.add(id);
      return {...value,fontFamily:undefined};
    }
    const shapes=elements.map(e=>{
      const value=supportedFont(e);
      if(value.label&&typeof value.label==='object'&&!Array.isArray(value.label)){
        return skeletonSchema.parse({...value,label:supportedFont(value.label as Record<string,unknown>)});
      }
      return skeletonSchema.parse(value);
    });
    if(new Set(shapes.map(e=>e.id)).size!==shapes.length)throw Error('Duplicate shape ID');
    const records:unknown[]=[{type:'action',action:'create'}];
    for(let i=0;i<shapes.length;i+=200)records.push({type:'upsert',elements:shapes.slice(i,i+200)});
    records.push({type:'finish',title});
    session??=openRenderer().catch(error=>{session=undefined;throw error;});
    const {page}=await session;
    const image=await page.evaluate(args=>(window as unknown as {benchmark:{replay:typeof replay}}).benchmark.replay(args),
      {records,prompt:title,elements:[],selectedIds:[],overview:false});
    const quality=fonts.size?{...image.report,fallbackFontIds:[...fonts]}:image.report;
    if(drawing&&base){
      const scene=appendArtwork(base.scene,image.data.elements);
      const next=drawing.applyAgent(base.revision,scene);
      return response({sessionId,revision:next.revision,added:image.data.elements.length,
        quality,preview:'New section saved. Share the existing canvas link.'},image.png);
    }
    return response({scene:image.data,quality},image.png);
  }catch(error){
    if(error instanceof LiveError)return errorResponse(error);
    throw error;
  }
});

server.registerTool('diagram_create',{
  description:'Auto-layout a graph from paths (shared names merge) or nodes and edges. Omit direction for auto layout. For a live batch pass sessionId and baseRevision together. Optional attach connects existing shapes to new node IDs.',
  inputSchema:{...graphSchema.shape,nodes:graphSchema.shape.nodes.optional(),edges:graphSchema.shape.edges.optional(),
    paths:pathSchema.shape.paths.optional(),symbols:pathSchema.shape.symbols,
    sessionId:z.string().uuid().optional(),baseRevision:z.string().uuid().optional(),attach:links.optional()},
},async ({sessionId,baseRevision,attach,...args})=>{
  if(Boolean(sessionId)!==Boolean(baseRevision)||(attach&&!sessionId))throw Error('Live graphs require sessionId and baseRevision together.');
  if(args.paths&&(args.nodes||args.edges||args.sections))throw Error('Choose paths OR nodes and edges.');
  if(!args.paths&&args.symbols)throw Error('symbols requires paths.');
  const graph=args.paths?compilePaths(pathSchema.parse(args)):graphSchema.parse(args);
  if(sessionId&&baseRevision)return addGraph({sessionId,baseRevision,graph,attach});
  const draft=await render(graph);
  remember(draft);
  return show(draft);
});
const revision = z.string().uuid();
if(legacy)server.registerTool('diagram_view',{description:'Recall a revision, its editable graph, PNG, asset choices and quality report.',
  inputSchema:{revision}},({revision})=>show(get(revision)));
server.registerTool('diagram_revise',{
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

server.registerTool('diagram_trace',{
  description:'Pass a diagram revision alone to view its graph, PNG and quality. Add from to highlight a directed path or dependencies.',
  inputSchema:{revision,...focus.shape,from:focus.shape.from.optional()},
},async ({revision,...spec})=>{
  const draft=get(revision);
  if(!spec.from&&!spec.to&&spec.upstream===undefined)return show(draft);
  const selection=trace(draft.graph,focus.parse(spec));
  return response({revision,nodes:selection.nodes,edges:selection.edges.map(i=>draft.graph.edges[i])},
    await highlight(draft,selection));
});

server.registerTool('diagram_export',{
  description:'Export a live canvas or offline graph revision directly as PNG or Excalidraw. Offline graphs also support JSON and guided HTML. '+(process.env.MCP_EXPORT_DIR?'Set a new basename for disk export.':'Inline only. Omit basename. HTML requires MCP_EXPORT_DIR.'),
  inputSchema:{revision,basename:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),format:z.enum(['png','excalidraw','html','json']).optional(),steps:z.array(slide).max(8).optional()},
},async ({revision,basename,format='excalidraw',steps})=>{
  if(steps&&format!=='html')throw Error('Use HTML for guided steps');
  if(format==='html'&&!basename)throw Error('Supply a basename for HTML export');
  const snapshot=live.byRevision(revision);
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
