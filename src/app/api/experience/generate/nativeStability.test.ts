import {afterEach,expect,it,vi} from 'vitest';
import {POST} from './route';
import {readSse} from '@/lib/excalidraw/native/sse';
import type {NativeEvent} from '@/lib/excalidraw/native/protocol';
const state=vi.hoisted(()=>({ledger:vi.fn(),write:vi.fn()}));
vi.mock('@/lib/redis',()=>({getRedisClient:()=>({set:state.write})}));
vi.mock('@/lib/server/experience/ledger',()=>({experienceLedger:state.ledger,ExperienceError:class extends Error{}}));
vi.mock('@/lib/server/experience/identity',()=>({visitorId:()=> 'fixture-browser'}));
vi.mock('@/lib/server/experience/requestLimits',()=>({experienceIpHash:()=> 'local-network'}));
vi.mock('@/lib/server/experience/config',()=>({experienceConfig:()=>({
 requestTimeoutMs:300000,models:[{id:'qwen4-max',label:'fixture',accountIds:['a']}],
 accounts:[{id:'a',apiKey:'not-a-key',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1'}],
})}));
afterEach(()=>{vi.resetAllMocks();vi.unstubAllGlobals();});
const frame=(content='',finish_reason?:string)=>'data: '+JSON.stringify({choices:[{delta:{content},finish_reason}]})+'\n\n';
const stopped=(content:string)=>frame(content,'stop')+'data: [DONE]\n\n';
const reply=JSON.stringify({action:'reply',text:'What would you like to draw?'});
const scene=(n:number)=>JSON.stringify({action:'create',title:'Result',note:'Done',removeIds:[],elements:[{id:'n'+n,type:'rectangle',x:0,y:0,width:100,height:60}]});
const request=(signal?:AbortSignal)=>new Request('http://localhost/api/experience/generate?id=6f3fe204-9cb2-4e7a-8399-788e5759d7fb&target=excalidraw',{
 method:'POST',signal,headers:{'content-type':'application/json',origin:'http://localhost'},body:JSON.stringify({mode:'generate',projectId:'fixture',
 runId:'fixture',baseRevision:'',prompt:'Draw a component',replySupported:true,availableLibraryItems:[]})});
async function run(...responses:Response[]){
 let i=0,attempt=0;const send=vi.fn(async()=>{if(!responses[i])throw Error('Unexpected provider call');return responses[i++];});
 vi.stubGlobal('fetch',send);
 state.ledger.mockImplementation(async(op:string)=>op==='begin'?{account:'a',modelId:'qwen4-max'}:op==='attempt'?{attempt:++attempt}:{});
 const events:NativeEvent[]=[];const response=await POST(request());
 expect(response.status).toBe(200);
 for await(const data of readSse(response.body!)) events.push(JSON.parse(data));
 const settlements=state.ledger.mock.calls.filter(call=>call[0]==='settle');
 expect(settlements).toHaveLength(1);
 expect(state.ledger.mock.calls.filter(call=>call[0]==='begin')).toHaveLength(1);
 expect(attempt).toBe(i);
 return {events,attempt,outcome:settlements[0][2].outcome,details:state.write.mock.calls.map(call=>JSON.parse(call[1]))};
}
it('settles a normal native reply as success without recording a failure or starting a repair',async()=>{
 const r=await run(new Response(stopped(reply)));
 expect(r.events.at(-1)).toEqual({type:'reply',text:'What would you like to draw?'});
 expect(r.outcome).toBe('succeeded');expect(r.details).toEqual([]);expect(r.attempt).toBe(1);
});
it('recovers early provider EOF under the same visitor lease; one final drawing, no duplicate mutation',async()=>{
 const r=await run(new Response(frame('{"act')),new Response(stopped(scene(1))));
 expect(r.events.at(-1)?.type).toBe('complete');expect(r.events.filter(e=>e.type==='complete')).toHaveLength(1);
 expect(r.events.filter(e=>e.type==='record'&&e.record.type==='upsert')).toHaveLength(1);
 expect(r.outcome).toBe('succeeded');expect(r.attempt).toBe(2);
});
it('stops on repeated early EOF, with no fake complete/reply and distinct private diagnosis',async()=>{
 const r=await run(new Response(frame('{"act')),new Response(frame('{"act')));
 expect(r.attempt).toBe(2);expect(r.events.at(-1)?.type).toBe('error');expect(r.outcome).toBe('failed');
 expect(r.details).toMatchObject([{category:'stream_interrupted',termination:'provider_eof'}]);
 expect(r.events.some(e=>e.type==='complete'||e.type==='reply')).toBe(false);
});
it('never retries a stream after a drawable was emitted or commits a half drawing',async()=>{
 const r=await run(new Response(frame(scene(2))));
 expect(r.attempt).toBe(1);expect(r.events.some(e=>e.type==='record'&&e.record.type==='upsert')).toBe(true);
 expect(r.events.some(e=>e.type==='complete')).toBe(false);expect(r.outcome).toBe('failed');
});
it.each([401,429,503])('does not replay an HTTP %i request or claim success',async status=>{
 const r=await run(new Response('redacted',{status}));expect(r.attempt).toBe(1);
 expect(r.outcome).toBe('failed');expect(r.events.at(-1)?.type).toBe('error');
 expect(JSON.stringify(r.details)).not.toContain('redacted');expect(JSON.stringify(r.details)).not.toContain('not-a-key');
});

it('retries a real socket reset while reading exactly once; distinguishes it from clean EOF',async()=>{
 const reset=()=>new Response(new ReadableStream<Uint8Array>({pull(c){c.error(Object.assign(new Error('private socket detail'),{code:'ECONNRESET'}));}}));
 const r=await run(reset(),reset());
 expect(r.attempt).toBe(2);expect(r.outcome).toBe('failed');
 expect(r.details).toMatchObject([{termination:'provider_read',category:'stream_interrupted'}]);
 expect(JSON.stringify(r.details)).not.toContain('private socket detail');
});
it('never retries after substantial reasoning with no drawable yet',async()=>{
 const reasoning='x'.repeat(1025);
 const r=await run(new Response('data: '+JSON.stringify({choices:[{delta:{reasoning_content:reasoning}}]})+'\n\n'));
 expect(r.attempt).toBe(1);expect(r.outcome).toBe('failed');expect(r.events.some(e=>e.type==='generation-reset')).toBe(false);
});

it('does not dispatch a second upstream call if the recovery budget reservation is rejected',async()=>{
 const send=vi.fn(async()=>new Response(frame('{"act')));vi.stubGlobal('fetch',send);
 let reservations=0;
 state.ledger.mockImplementation(async(op:string)=>{
   if(op==='begin')return {account:'a',modelId:'qwen4-max'};
   if(op==='attempt'){if(++reservations>1)throw Error('Fixture budget exhausted');return {attempt:1};}
   return {};
 });
 const events:NativeEvent[]=[];
 for await(const row of readSse((await POST(request())).body!))events.push(JSON.parse(row));
 expect(send).toHaveBeenCalledTimes(1);expect(reservations).toBe(2);
 expect(events.at(-1)?.type).toBe('error');
 expect(state.ledger.mock.calls.filter(c=>c[0]==='settle').map(c=>c[2].outcome)).toEqual(['failed']);
});
it.each([['AbortError','cancelled'],['TimeoutError','failed']])('does not retry an interrupted client/timeout signal: %s',async(name,outcome)=>{
 const c=new AbortController();
 const liveFrame='data: '+JSON.stringify({choices:[{delta:{reasoning_content:'fixture-started'}}]})+'\n\n';
 const send=vi.fn(async()=>new Response(new ReadableStream<Uint8Array>({start(ctrl){ctrl.enqueue(new TextEncoder().encode(liveFrame));}})));
 vi.stubGlobal('fetch',send);
 state.ledger.mockImplementation(async(op:string)=>op==='begin'?{account:'a',modelId:'qwen4-max'}:op==='attempt'?{attempt:1}:{});
 const req=request(c.signal),res=await POST(req);
 const events:NativeEvent[]=[];for await(const row of readSse(res.body!)){
   const event=JSON.parse(row);events.push(event);
   if(event.type==='reasoning-delta')c.abort(new DOMException('fixture',name));
 }
 expect(req.signal.aborted).toBe(true);
 expect(send).toHaveBeenCalledTimes(1);expect(events.some(e=>e.type==='generation-reset'||e.type==='complete')).toBe(false);
 expect(state.ledger.mock.calls.filter(v=>v[0]==='settle').map(v=>v[2].outcome)).toEqual([outcome]);
});
