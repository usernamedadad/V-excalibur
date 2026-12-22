import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {readFile,lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {bundleCanvasViewer} from './build';
import {Canvases, LiveError, maxRequestBytes} from './state';

declare const PACKAGED: boolean;
const packaged=typeof PACKAGED!=='undefined' && PACKAGED;
const root=fileURLToPath(new URL(packaged?'../../':'../../../',import.meta.url));
const page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>V-Excalibur Live</title><link rel="icon" href="/live-icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/live.css"><div id="app"></div><script defer src="/live.js"></script></html>';
const safety={
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
const uuid=z.string().uuid();
const bodySchemas={
  write:z.object({baseRevision:uuid,clientId:uuid,scene:z.unknown()}).strict(),
  presence:z.object({clientId:uuid,dirty:z.boolean()}).strict(),
  ready:z.object({clientId:uuid,visible:z.boolean(),revision:uuid,serial:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
    observed:z.object({id:uuid,sequence:z.number().int().min(0).max(1600)}).strict().optional()}).strict(),
  cancel:z.object({id:uuid}).strict(),
};

function reply(res:ServerResponse,status:number,body:string|Uint8Array,type:string) {
  res.writeHead(status,{...safety,'Content-Type':type});res.end(body);
}
function json(res:ServerResponse,status:number,body:unknown) {
  reply(res,status,JSON.stringify(body),'application/json; charset=utf-8');
}
async function requestBody(req:IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') {
    req.resume();
    throw new LiveError('unsupported-content-type','Use a JSON request.',415);
  }
  if (Number(req.headers['content-length']||0)>maxRequestBytes) {
    req.resume();
    throw new LiveError('scene-too-large','Live request exceeds 2 MiB.',413);
  }
  const parts:Buffer[]=[];
  let size=0, over=false;
  for await (const data of req) {
    if(over) continue;
    size+=data.length;
    if(size>maxRequestBytes) { over=true; parts.length=0; continue; }
    parts.push(data);
  }
  if(over) throw new LiveError('scene-too-large','Live request exceeds 2 MiB.',413);
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown; }
  catch { throw new LiveError('invalid-json','Invalid JSON request.',400); }
}

export function liveHost(canvases:Canvases) {
  let addr='', running:Promise<string>|undefined, stopped=false;
  let assets:Promise<{js:Uint8Array;css:Uint8Array}>|undefined;
  function loadViewer() {
    if(!assets) assets=(packaged
      ? Promise.all(['live-viewer.js','live-viewer.css'].map(name=>readFile(resolve(root,name)))).then(([js,css])=>({js,css}))
      : bundleCanvasViewer(root)).catch(error=>{assets=undefined;throw error;});
    return assets;
  }

  async function request(req:IncomingMessage,res:ServerResponse) {
    if (!addr || req.headers.host !== addr) throw new LiveError('host','Preview only serves its own loopback address.',421);
    const origin='http://'+addr;
    if(req.headers.origin && req.headers.origin!==origin) throw new LiveError('origin','Cross-origin requests are not allowed.',403);
    const target=req.url||'';
    if (!target.startsWith('/') || target.startsWith('//')) throw new LiveError('route','Not found.',404);
    const u = new URL(target,origin), path=u.pathname;
    if(req.method==='GET' && path==='/') { reply(res,200,page,'text/html; charset=utf-8');return; }
    if(req.method==='GET' && path==='/live-icon.svg') {
      reply(res,200,await readFile(resolve(root,'public/brand/sketch-v.svg')),'image/svg+xml');return;
    }
    if(req.method==='GET' && (path==='/live.js'||path==='/live.css')) {
      const asset=await loadViewer();
      reply(res,200,path==='/live.js'?asset.js:asset.css,path==='/live.js'?'text/javascript; charset=utf-8':'text/css; charset=utf-8');
      return;
    }
    // Only bundled, regular font files from a fixed asset subtree. No workspace or export paths.
    if(req.method==='GET' && /^\/fonts\/(?:Assistant|Cascadia|ComicShanns|Excalifont|Liberation|Lilita|Nunito|Virgil|Xiaolai)\/[\w.-]+\.woff2$/.test(path)) {
      const font=resolve(root,'public',path.slice(1));
      if((await lstat(font).catch(()=>null))?.isFile()){
        reply(res,200,await readFile(font),'font/woff2');return;
      }
      throw new LiveError('asset','Bundled font not found.',404);
    }
    if(!['/api/live','/api/presence','/api/ready','/api/cancel'].includes(path)) throw new LiveError('route','Not found.',404);
    if(req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin')
      throw new LiveError('origin','The canvas must access its own origin.',403);
    const token=req.headers.authorization?.match(/^Bearer ([0-9a-f]{48})$/)?.[1];
    const canvas=token&&canvases.byToken(token);
    if (!canvas) throw new LiveError('session','This canvas link is unavailable. Ask the Agent for a fresh link.',401);
    if(req.method==='GET' && path==='/api/live') {
      const after=u.searchParams.get('after');
      const meta=canvas.meta(), cursor=u.searchParams.get('cursor');
      if(after===meta.revision&&(cursor===null||cursor===meta.cursor)){res.writeHead(204,safety);res.end();return;}
      json(res,200,{...meta,snapshot:canvas.latest});return;
    }
    if(req.method!=='POST') throw new LiveError('method','Method not supported.',405);
    if(req.headers.origin!==origin) throw new LiveError('origin','Writing requires the canvas origin.',403);
    const value=await requestBody(req);
    if(path==='/api/ready') {
      const data=bodySchemas.ready.safeParse(value);
      if(!data.success)throw new LiveError('invalid-input','Invalid ready request.',400);
      const {clientId,visible,revision,observed,serial}=data.data;
      canvas.ready(clientId,visible,revision,observed,serial);
      res.writeHead(204,safety);res.end();return;
    }
    if(path==='/api/cancel') {
      const data=bodySchemas.cancel.safeParse(value);
      if(!data.success)throw new LiveError('invalid-input','Invalid cancel request.',400);
      canvas.cancelDrawing(data.data.id);
      res.writeHead(204,safety);res.end();return;
    }
    if(path==='/api/presence') {
      const data=bodySchemas.presence.safeParse(value);
      if(!data.success) throw new LiveError('invalid-input','Invalid presence request.',400);
      const {clientId,dirty}=data.data;
      canvas.presence(clientId,dirty);
      res.writeHead(204,safety);res.end();return;
    }
    const data=bodySchemas.write.safeParse(value);
    if(!data.success) throw new LiveError('invalid-input','Invalid canvas write.',400);
    const {baseRevision,clientId,scene}=data.data;
    if(!scene) throw new LiveError('invalid-input','A native canvas is required.',400);
    const snapshot=canvas.applyBrowser(baseRevision,scene,clientId);
    json(res,200,{...canvas.meta(),snapshot});
  }

  const server=createServer({requestTimeout:8000, headersTimeout:5000, keepAliveTimeout:1500},(req,res)=>{
    void request(req,res).catch((error:unknown)=>{
      if(res.destroyed||res.headersSent)return;
      if(error instanceof LiveError) json(res,error.status,{error:error.code,message:error.message,revision:error.revision});
      else json(res,500,{error:'viewer-unavailable',message:'The live canvas is unavailable. Reopen the live link or ask the Agent for its current status.'});
    });
  });
  server.maxConnections=24;
  server.maxHeadersCount=45;
  return {
    start() {
      if (stopped) return Promise.reject(new Error('Client disconnected'));
      if (!running) running=new Promise<string>((ok,no)=>{
        const fail=(error:Error)=>{running=undefined;no(error);};
        server.once('error',fail);
        server.listen(0,'127.0.0.1',()=>{
          server.off('error',fail);
          const binding=server.address();
          if(stopped || !binding || typeof binding==='string') {server.close();no(new Error('Client disconnected'));return;}
          addr='127.0.0.1:'+binding.port;ok('http://'+addr);
        });
      });
      return running;
    },
    close() {stopped=true;server.close();server.closeAllConnections();},
  };
}
