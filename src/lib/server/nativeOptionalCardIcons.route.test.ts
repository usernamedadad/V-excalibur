import {expect,it,vi} from 'vitest';
import {POST} from '@/app/api/excalidraw/stream/route';
import {libraryDesignCatalog} from '@/lib/excalidraw/library/catalog';
import {callLLMStream} from './aiService';

vi.mock('./aiService',()=>({callLLMStream:vi.fn()}));
vi.mock('./rateLimit',()=>({checkRateLimit:()=>({allowed:true}),getRequestIp:()=> 'optional-card-icons'}));
vi.mock('./experience/modelPolicy',()=>({recordExperienceUsage:vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined,isExperienceModelRequest:()=>false}));
const config={apiKey:'test',baseUrl:'https://example.test/v1',modelId:'qwen4-max'};
const intent='Draw an architecture overview: Supabase (Auth, Realtime, Storage, Postgres), OCR with Gemini/OpenAI fallback.';
function card(id:string,title:string,body:string,x:number,y:number,artwork:unknown[]=[]){
 return {id,type:'rectangle',x,y,width:236,height:130,cardContent:{title,body,artwork,layout:artwork.length?'icon-left':'text'}};
}
const pg='lib-software-logos-12';
const postgres=card('db','Postgres','Database',40,505,[{type:'library',libraryItemId:pg,width:60,height:60}]);
const all=[
 {id:'panel',type:'rectangle',x:20,y:30,width:276,height:650,children:['auth','live','storage','db']},
 {id:'heading',type:'text',x:40,y:54,text:'Supabase',fontSize:20},
 card('auth','Auth','Login',40,100),card('live','Realtime','Push updates',40,235),
 card('storage','Storage','Store files',40,370),postgres,
 card('model1','Gemini','Primary OCR · external API',400,235),
 card('model2','OpenAI','Fallback OCR · external API',400,375),
];
const disabled=['lib-system-symbols-50','lib-system-symbols-16','lib-system-symbols-66','lib-system-symbols-80'];
async function run(prompt:string, source:readonly Record<string,unknown>[]=all, hidden:readonly string[]=[], mode='generate'){
 vi.mocked(callLLMStream).mockClear().mockImplementation(async()=>new Response('data: '+JSON.stringify({choices:[
  {delta:{content:JSON.stringify({action:mode==='edit'?'edit':'create',note:'fixture',title:'Fixture',elements:source})},finish_reason:'stop'},
 ]})+'\n\n').body!);
 const res=await POST(new Request('http://localhost/api/excalidraw/stream',{method:'POST',
  headers:{'content-type':'application/json','x-autoflow-model':encodeURIComponent(JSON.stringify(config))},
  body:JSON.stringify({projectId:'fixture',runId:'icons',mode,prompt,intentPrompt:intent,baseRevision:'',
   ...(mode==='edit'?{elements:[{id:'old',type:'rectangle',x:0,y:0,width:40,height:40}]}:{}),
   libraryCatalogue:true,availableLibraryItems:libraryDesignCatalog().filter(x=>!hidden.includes(x.libraryItemId))}),
 }));
 const events=(await res.text()).split('\n').filter(x=>x.startsWith('data: ')).map(x=>JSON.parse(x.slice(6)));
 expect(events.some(x=>x.type==='complete')).toBe(true);
 expect(callLLMStream).toHaveBeenCalledTimes(1);
 return events.filter(x=>x.type==='record').flatMap(x=>x.record.elements??[]) as {id:string;libraryItemId?:string}[];
}

it('supplements explicit roles using enabled assets on the existing finish path and preserves the authored icon',async()=>{
 const plain=await run(intent);
 expect(plain.filter(x=>x.id.startsWith('model') && x.id.endsWith('__auto_icon'))).toEqual([]);
 const result=await run(intent+' Use matching icons.');
 expect(result.filter(x=>x.id.endsWith('__auto_icon')).map(x=>[x.id,x.libraryItemId])).toEqual([
  ['auth__auto_icon',disabled[0]],['live__auto_icon',disabled[2]],['storage__auto_icon',disabled[1]],
  ['model1__auto_icon',disabled[3]],['model2__auto_icon',disabled[3]],
 ]);
 expect(result.find(x=>x.id==='db__card_art0')?.libraryItemId).toBe(pg);
});
it('leaves explicit no-icon preferences, disabled assets, and normal edits alone', async()=>{
 for(const [prompt,hidden,mode] of [[intent+'\nPreference: No icons.',[],'generate'],[intent,disabled,'generate'],[intent,[],'edit']] as const) {
  expect((await run(prompt,all,hidden,mode)).filter(x=>x.id.endsWith('__auto_icon'))).toEqual([]);
 }
});
it('does not classify a name alone or override an ambiguous label with a vendor mark',async()=>{
 const noModelRoles=all.map(e=>e.id==='model1'?card('model1','Gemini','Constellation',400,235):e.id==='heading'?{...e,text:'Azure'}:e);
 const icons=(await run(intent,noModelRoles)).filter(x=>x.id.endsWith('__auto_icon'));
 expect(icons.map(x=>x.id)).toEqual(['auth__auto_icon','live__auto_icon','storage__auto_icon']);
 expect(icons.every(x=>x.libraryItemId?.startsWith('lib-system-symbols-'))).toBe(true);
});
