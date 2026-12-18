import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import {graphSchema,type Graph} from '../illustrate';
import {appendGraph,editScene,edits,links} from './fragments';
import {liveHost} from './host';
import type {LiveRenderer} from './renderAdapter';
import {Canvases,LiveError} from './state';
import {canvasNodes,findCanvasNode,normalizeNodeLabel} from './nodes';


const key=z.string().uuid();
const text=(s:string)=>({type:'text' as const,text:s});
const output=(structuredContent:Record<string,unknown>,message?:string)=>({
  content:[text(message||JSON.stringify(structuredContent))],structuredContent
});
function errorResponse(error:unknown) {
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

export function registerLiveTools(server:McpServer,renderGraph:(graph:Graph)=>Promise<{elements:SceneElement[];layout:unknown}>,render:LiveRenderer,warm?:()=>void) {
  const live=new Canvases(), host=liveHost(live);
  server.registerTool('canvas_start',{
    title:'Open a local V-Excalibur drawing session',
    description:'For a real-time drawing, call this FIRST, before reading sources or reasoning about the drawing. It immediately returns a local link to an empty editable canvas. Share it with the user right away; never claim it was opened automatically. Reuse the same session and link for later additions. To get the original link again, pass sessionId. Agents not requesting a live canvas can use the original diagram tools.',
    inputSchema:{title:z.string().trim().min(1).max(100).optional(), sessionId:key.optional()},
  }, async ({title,sessionId})=>safely(async()=>{
    const origin=await host.start();
    const drawing=sessionId?live.get(sessionId):live.start(title);
    if(!sessionId)warm?.();
    const url=origin+'/#'+drawing.token;
    return output({...drawing.meta(),url},'Open the live V-Excalibur canvas: '+url+'\nUse canvas_add for each real section, starting with the main path. Keep this link and session for subsequent changes.\n'+JSON.stringify(drawing.meta()));
  }));

  server.registerTool('canvas_read',{
    title:'Read the current editable scene',
    description:'Read the latest native Excalidraw scene before editing; never edit a selected historical revision. Return its revision, element IDs, text, and coordinates. includeScene defaults to true. With includeScene=false get a compact outline and primary node anchors. If browserEditing is true, the user has a pending change; do not issue a write until the browser saves it.',
    inputSchema:{sessionId:key,revision:key.optional(),includeScene:z.boolean().optional(),query:z.string().trim().min(1).max(120).optional()},
  },({sessionId,revision,includeScene,query})=>safely(()=>{
    const drawing=live.get(sessionId), snapshot=drawing.readByAgent(revision);
    const elements=snapshot.scene.elements;
    const summary=elements.filter(e=>e.type==='text'||e.type==='arrow'||
      (e.customData as {vExLiveAnchor?:boolean}|undefined)?.vExLiveAnchor)
      .map(e=>({id:e.id,type:e.type,text:e.type==='text'?e.text:undefined,x:e.x,y:e.y,
        anchor:Boolean((e.customData as {vExLiveAnchor?:boolean}|undefined)?.vExLiveAnchor)}));
    const nodes=canvasNodes(snapshot.scene);
    const match=query?.normalize('NFKC').trim().toLowerCase();
    return output({...drawing.meta(),requestedRevision:snapshot.revision,
      ...(includeScene!==false&&!query?{scene:snapshot.scene}:{summary:query?[]:summary,
        nodes:match?nodes.filter(n=>n.label.normalize('NFKC').toLowerCase().includes(match)||n.id===query):nodes})});
  }));

  server.registerTool('canvas_add',{
    title:'Draw the next section on the live canvas',
    description:'Use for the initial diagram or a whole new section. For a user asking to continue from a named existing box, prefer canvas_extend instead. Append one real batch of editable nodes and paths to the existing session, without relaying out previous sections. Put a small complete flow (all requested nodes and edges) in one call. After success, if no requested node or edge is missing, stop calling canvas tools and reply with the canvas link. Use another batch only for missing requested sections. Use graph.nodes and graph.edges (node IDs, readable names, no coordinates). attach connects an existing native anchor ID (from canvas_read or the last canvas_add) to a node ID in the new graph. For shared edits, read the newest scene before submitting. baseRevision must match; stale writes return an error with no changes.',
    inputSchema:{sessionId:key,baseRevision:key,graph:graphSchema,attach:links.optional()},
  },async({sessionId,baseRevision,graph,attach})=>safely(async()=>{
    const drawing=live.get(sessionId);
    const base=drawing.assertAgentBase(baseRevision);
    const {elements:part,layout}=await renderGraph(graph);
    // A user may have finished another edit while the renderer was busy.
    drawing.assertAgentBase(baseRevision);
    const {scene,anchors}=await appendGraph(base.scene,graph,part,attach||[],render);
    const next=drawing.applyAgent(baseRevision,scene);
    const batch={labels:graph.nodes.map(node=>node.label),edgeCount:graph.edges.length+(attach?.length||0)};
    const result={...drawing.meta(),revision:next.revision,anchors,layout,added:scene.elements.length-base.scene.elements.length,batch};
    return output(result, 'Batch drawn successfully. If this covers the latest request, reply to the user now; do not call canvas_extend for a box already drawn. Add another batch only for missing requested content.\n'+JSON.stringify(result));
  }));

  server.registerTool('canvas_extend',{
    title:'Add and connect one node beside a named box in the current canvas',
    description:'Preferred for natural language follow-ups on an existing drawing, such as add a named box beside another box and connect them. Use the anchor and NEW label explicitly indicated by the latest user request. Only for a later user request to add a genuinely new box; never use it to verify, reconnect or redraw boxes already drawn. Accepts the label of an existing hand-drawn or generated box. Resolves it against the latest canvas and adds a native connection in one safe operation; no separate read or revision argument required. Never start another canvas to extend this drawing. If the anchor label is ambiguous, use a precise anchorId or ask which box.',
    inputSchema:{sessionId:key,anchorLabel:z.string().trim().min(1).max(120),
      anchorId:z.string().min(1).max(120).optional(),newLabel:z.string().trim().min(1).max(120),
      side:z.enum(['right','left','above','below']).default('right'),reverse:z.boolean().optional(),
      allowDuplicateLabel:z.boolean().optional().describe('Set true only when the user explicitly wants a second box with a label that already exists.')},
  },async({sessionId,anchorLabel,anchorId,newLabel,side,reverse,allowDuplicateLabel})=>safely(async()=>{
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
  }));

  server.registerTool('canvas_edit',{
    title:'Change only specific elements on the live canvas',
    description:'After canvas_read, set the text or color on explicit existing unlocked element IDs. Do not resend a full scene just to edit a label. Other nodes, lines, and manual positions are preserved. Conflicts return the latest revision; re-read and apply the intended change, never retry blindly.',
    inputSchema:{sessionId:key,baseRevision:key,changes:edits},
  }, async ({sessionId,baseRevision,changes})=>safely(async()=>{
    const drawing=live.get(sessionId),base=drawing.assertAgentBase(baseRevision);
    const scene=await editScene(base.scene,changes,render);
    drawing.applyAgent(baseRevision,scene);
    return output({...drawing.meta(),edited:changes.map(e=>e.id)});
  }));

  server.registerTool('canvas_close',{
    title:'Close a local live drawing session',
    description:'Close a session only when the user asks or confirms they no longer need it. Download the editable scene before closing. This does not change any saved files.',
    inputSchema:{sessionId:key},
  },({sessionId})=>safely(()=>{
    live.close(sessionId);
    return output({closed:true,sessionId});
  }));
  return host;
}
