import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {userDelta,outline} from './context';
import {z} from 'zod';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import {graphSchema,type Graph} from '../illustrate';
import {editScene,operations} from './edit';
import {appendGraph,links} from './fragments';
import {liveHost} from './host';
import type {LiveRenderer} from './renderAdapter';
import {Canvases,LiveError} from './state';
import {canvasNodes,findCanvasNode,normalizeNodeLabel} from './nodes';


const key=z.string().uuid();
const text=(s:string)=>({type:'text' as const,text:s});
const output=(structuredContent:Record<string,unknown>,message?:string)=>({
  content:[text(message||JSON.stringify(structuredContent))],structuredContent
});
export function errorResponse(error:unknown) {
  const value=error instanceof LiveError && error.code==='new-label-exists'
    ? {code:error.code,message:error.message,revision:error.revision,retryable:false,action:'use-existing-box'}
    : error instanceof LiveError
    ? {code:error.code,message:error.message,revision:error.revision}
    : {code:'canvas-operation-failed',message:error instanceof Error && /^(Unknown (?:or ambiguous )?(?:symbol role|asset)|Invalid edge|Duplicate node ID|Use sketch)[^\r\n]*$/.test(error.message)
      ? error.message : 'Could not draw this batch. Check the graph and local browser, then retry. No changes were committed.'};
  return {isError:true,content:[text(JSON.stringify(value))]};
}
async function safely<T>(operation:()=>T|Promise<T>) {
  try{return await operation();}catch(error){return errorResponse(error);}
}

export function registerLiveTools(server:McpServer,renderGraph:(graph:Graph)=>Promise<{elements:SceneElement[];layout:unknown}>,legacy:boolean,render:LiveRenderer,preview:(scene:import('./state').Document)=>Promise<string>,warm?:()=>void) {
  const live=new Canvases(), host=liveHost(live);
  server.registerTool('canvas_start',{
    title:'Open a local V-Excalibur drawing session',
    description:'Only when a live canvas is requested, call first and share its link. For a standalone drawing, call scene_create or diagram_create directly. Returns sessionId and revision for scene_create (freeform) or diagram_create (graph). Pass an existing sessionId to recover its link.',
    inputSchema:{title:z.string().trim().min(1).max(100).optional(), sessionId:key.optional()},
  }, async ({title,sessionId})=>safely(async()=>{
    const origin=await host.start();
    const drawing=sessionId?live.get(sessionId):live.start(title);
    if(!sessionId)warm?.();
    const url=origin+'/#'+drawing.token;
    return output({...drawing.meta(),url},'Open the live V-Excalibur canvas: '+url+'\nDraw once using this sessionId and revision as baseRevision. Use scene_create for freeform artwork or diagram_create for a connected graph. Keep the link.\n'+JSON.stringify(drawing.meta()));
  }));

  server.registerTool('canvas_read',{
    title:'Read the current editable scene',
    description:'Read once before continuing a manual edit. Returns userChanges since last agent write (fields are [before,after]), editable IDs, box [x,y,width,height], preview and revision. Set includeScene=false for an outline or query to find nodes. Wait while browserEditing. Historical revisions are read-only.',
    inputSchema:{sessionId:key,revision:key.optional(),includeScene:z.boolean().optional(),query:z.string().trim().min(1).max(120).optional()},
  },({sessionId,revision,includeScene,query})=>safely(async()=>{
    const drawing=live.get(sessionId), snapshot=drawing.readByAgent(revision);
    const elements=snapshot.scene.elements;
    const summary=elements.filter(e=>e.type==='text'||e.type==='arrow'||
      (e.customData as {vExLiveAnchor?:boolean}|undefined)?.vExLiveAnchor)
      .map(e=>({id:e.id,type:e.type,text:e.type==='text'?e.text:undefined,x:e.x,y:e.y,
        anchor:Boolean((e.customData as {vExLiveAnchor?:boolean}|undefined)?.vExLiveAnchor)}));
    const nodes=canvasNodes(snapshot.scene);
    const match=query?.normalize('NFKC').trim().toLowerCase();
    const info={...drawing.meta(),requestedRevision:snapshot.revision,
      ...(snapshot===drawing.latest?{userChanges:userDelta(drawing.lastWrite.scene,snapshot.scene)}:{historical:true})};
    if(query||includeScene===false)return output({...info,summary:query?[]:summary,
      nodes:match?nodes.filter(n=>n.label.normalize('NFKC').toLowerCase().includes(match)||n.id===query):nodes});
    const full={...info,scene:snapshot.scene};
    const compact={...info,background:snapshot.scene.appState.viewBackgroundColor,elements:outline(elements)};
    const png=elements.length?await preview(snapshot.scene).catch(()=>undefined):undefined;
    return {structuredContent:full,content:[text(JSON.stringify(includeScene?full:compact)),
      ...(png?[{type:'image' as const,mimeType:'image/png',data:png}]:[])]};
  }));

  const graphInput={sessionId:key,baseRevision:key,graph:graphSchema,attach:links.optional()};
  const addGraph=({sessionId,baseRevision,graph,attach}:z.infer<z.ZodObject<typeof graphInput>>)=>safely(async()=>{
    const drawing=live.get(sessionId);
    const base=drawing.assertAgentBase(baseRevision);
    const {elements:part,layout}=await renderGraph(graph);
    // A user may have finished another edit while the renderer was busy.
    drawing.assertAgentBase(baseRevision);
    const {scene,anchors}=await appendGraph(base.scene,graph,part,attach||[],render);
    const next=drawing.applyAgent(baseRevision,scene);
    const batch={labels:graph.nodes.map(node=>node.label),edgeCount:graph.edges.length+(attach?.length||0)};
    const result={...drawing.meta(),revision:next.revision,anchors,layout,added:scene.elements.length-base.scene.elements.length,batch};
    return output(result, 'Batch drawn. If this covers the latest request, stop and share the existing link. Do not add the same box again.\n'+JSON.stringify(result));
  });
  if(legacy)server.registerTool('canvas_add',{
    description:'Compatibility alias for live diagram_create.',inputSchema:graphInput,
  },addGraph);

  const extension=z.object({anchorLabel:z.string().trim().min(1).max(120),
      anchorId:z.string().min(1).max(120).optional(),newLabel:z.string().trim().min(1).max(120),
      side:z.enum(['right','left','above','below']).default('right'),reverse:z.boolean().optional(),
      allowDuplicateLabel:z.boolean().optional().describe('Set true only when the user explicitly wants a second box with a label that already exists.')}).strict();
  const extend=async(sessionId:string, {anchorLabel,anchorId,newLabel,side,reverse,allowDuplicateLabel}:z.infer<typeof extension>)=>{
    const drawing=live.get(sessionId), base=drawing.readByAgent();
    drawing.assertAgentBase(base.revision);
    const shape=findCanvasNode(base.scene,anchorLabel,anchorId);
    if(!allowDuplicateLabel&&canvasNodes(base.scene).some(node=>normalizeNodeLabel(node.label)===normalizeNodeLabel(newLabel)))
      throw new LiveError('new-label-exists','That box already exists. No changes made. Do not retry with another direction or anchor. If the requested drawing is already present, stop calling tools and reply. Only add a second copy when the user explicitly requests one.',422,base.revision);
    const graph=graphSchema.parse({style:'cards',direction:'right',nodes:[{id:'extension',label:newLabel}],edges:[]});
    const {elements:part,layout}=await renderGraph(graph);
    drawing.assertAgentBase(base.revision);
    const {scene,anchors}=await appendGraph(base.scene,graph,part,[{from:shape.id,to:'extension',reverse}],render,{shape,side});
    const next=drawing.applyAgent(base.revision,scene);
    return output({...drawing.meta(),baseRevision:base.revision,revision:next.revision,anchorId:shape.id,anchors,side,layout});
  };
  if(legacy)server.registerTool('canvas_extend',{
    description:'Compatibility alias for canvas_edit with extend.',
    inputSchema:{sessionId:key,...extension.shape},
  },({sessionId,...args})=>safely(()=>extend(sessionId,args)));

  server.registerTool('canvas_edit',{
    title:'Continue on the current live canvas',
    description:'For one connected box use sessionId and extend:{anchorLabel,newLabel} directly, no read needed. Otherwise use canvas_read then send baseRevision and all local edits together. On conflict read again.',
    inputSchema:{sessionId:key,baseRevision:key.optional(),extend:extension.optional(),...operations},
  }, async ({sessionId,baseRevision,extend:shortcut,...batch})=>safely(async()=>{
    if(shortcut){
      if(Object.values(batch).some(v=>v!==undefined))
        throw new LiveError('mixed-edit','Use extend alone or combine local edits with add.',422);
      if(baseRevision)live.get(sessionId).assertAgentBase(baseRevision);
      return extend(sessionId,shortcut);
    }
    if(!baseRevision)throw new LiveError('read-required','Local edits require baseRevision from canvas_read.',422);
    const drawing=live.get(sessionId),base=drawing.assertAgentBase(baseRevision);
    const scene=await editScene(base.scene,batch,render);
    drawing.applyAgent(baseRevision,scene);
    return output({...drawing.meta(),edited:batch.changes?.map(e=>e.id),added:batch.add?.map(e=>e.id),removed:batch.remove});
  }));

  server.registerTool('canvas_close',{
    title:'Close a local live drawing session',
    description:'Close a session only when the user asks or confirms they no longer need it. Download the editable scene before closing. This does not change any saved files.',
    inputSchema:{sessionId:key},
  },({sessionId})=>safely(()=>{
    live.close(sessionId);
    return output({closed:true,sessionId});
  }));
  return {host,live,addGraph};
}
