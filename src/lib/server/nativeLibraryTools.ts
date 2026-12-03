import {z} from 'zod';
import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {normalizeLibraryName as norm} from '@/lib/excalidraw/library/metadata';
import {matchesLibraryTerm} from '@/lib/excalidraw/library/matchTerm';
import {ecosystemMaterialNames,productCandidateInScope} from '@/lib/excalidraw/library/productScope';
import {nativeLibraryGroups,nativeLibraryGroup} from './nativeRequestLibrary';
import type {ModelTool} from './modelTools';
import type {LibraryToolEvent} from '@/lib/shared/libraryActivity';

const queries=z.object({
  queries:z.array(z.string().trim().min(1).max(80)).min(1).max(6),
  library:z.enum(nativeLibraryGroups).optional(),
}).strict();
const ids=z.object({ids:z.array(z.string().min(1).max(120)).min(1).max(6)}).strict();
const catalogue=z.object({library:z.enum(nativeLibraryGroups),offset:z.number().int().min(0).max(2000).default(0),
  limit:z.number().int().min(1).max(40).default(24)}).strict();
export const nativeLibraryTools:ModelTool[]=[
  {type:'function',function:{name:'read_library',description:'Read a known category from libraryDirectory, including programming languages, devices, people and platform products. Prefer this to guessing search words when the object category is known. Returns exact request-local IDs, names, dimensions and appearance. Paginated; do not read unrelated categories.',
    parameters:{type:'object',additionalProperties:false,required:['library'],properties:{library:{type:'string',enum:nativeLibraryGroups},
      offset:{type:'integer',minimum:0,maximum:2000},limit:{type:'integer',minimum:1,maximum:40}}}}},
  {type:'function',function:{name:'search_library',description:'Search enabled editable Excalidraw assets by identity, in Chinese or English. Use library for platform products so short names resolve inside that catalogue. Omit it for generic objects. Send at most six queries per call.',
    parameters:{type:'object',additionalProperties:false,required:['queries'],properties:{
      library:{type:'string',enum:nativeLibraryGroups},queries:{type:'array',minItems:1,maxItems:6,items:{type:'string',maxLength:80}},
    }}}},
  {type:'function',function:{name:'get_library_items',description:'Inspect up to six current library IDs for identity, appearance and native editable dimensions. Only enabled request-local IDs are accessible; no external files or URLs.',
    parameters:{type:'object',additionalProperties:false,required:['ids'],properties:{ids:{type:'array',minItems:1,maxItems:6,items:{type:'string',maxLength:120}}}}}},
];

/** Discovery uses real names and aliases; pack/source prose is not identity. */
export function executeNativeLibraryTool(name:string,args:unknown,pool:DesignLibraryItem[],intent=''){
  if(name==='read_library'){
    const {library,offset,limit}=catalogue.parse(args),items=pool.filter(item=>nativeLibraryGroup(item)===library);
    return {library,total:items.length,items:items.slice(offset,offset+limit),nextOffset:offset+limit<items.length?offset+limit:null};
  }
  if(name==='get_library_items'){
    const requested=ids.parse(args).ids;
    return {items:requested.flatMap(id=>pool.filter(item=>item.libraryItemId===id)),
      missing:requested.filter(id=>!pool.some(item=>item.libraryItemId===id))};
  }
  if(name!=='search_library')throw Error('未知素材工具');
  const {queries:requested,library}=queries.parse(args);
  const candidates=library?pool.filter(item=>nativeLibraryGroup(item)===library):pool;
  const results=requested.map(query=>{
    // Chinese/English alternatives in a single query are aliases, not one
    // impossible literal identity. Keep English multiword identities intact.
    const bilingual=query.match(/^(.+[\p{Script=Han}])\s+([A-Za-z][A-Za-z0-9 .+-]*)$/u);
    const alternatives=[query,...query.split(/[,，、;；/|]+/u),...bilingual?.slice(1)||[],
      ...query.match(/[\p{Script=Han}]+|[A-Za-z][A-Za-z0-9 .+-]*/gu)||[]]
      .map(term=>term.trim()).filter(Boolean);
    const items=candidates.map((item,index)=>{
      const terms=library||intent?ecosystemMaterialNames(item):[item.name,...item.aliases||[]];
      const wholeExact=terms.some(term=>norm(query)===norm(term));
      const wholePartial=terms.some(term=>matchesLibraryTerm(term,norm(query)));
      const exact=terms.some(term=>alternatives.some(part=>norm(part)===norm(term)));
      const partial=terms.some(term=>alternatives.some(part=>matchesLibraryTerm(term,norm(part))));
      const inScope=library||productCandidateInScope(item,`${intent} ${query}`)!==false;
      const score=wholeExact?200:wholePartial&&inScope?120:exact?100:partial&&inScope?50:0;
      return {item,index,score};
    }).filter(entry=>entry.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,8).map(entry=>entry.item);
    return {query,items};
  });
  return {results};
}

/** Report actual executions. A search hit does not mean the drawing used it. */
export function trackedLibraryTool(name:string,args:unknown,pool:DesignLibraryItem[],notify?:(event:LibraryToolEvent)=>void,intent=''){
 if(!notify||!['search_library','get_library_items','read_library'].includes(name))return executeNativeLibraryTool(name,args,pool,intent);
 const parsed=queries.safeParse(args);
 const group=catalogue.safeParse(args);
 const call:LibraryToolEvent['call']={id:crypto.randomUUID(),tool:name as LibraryToolEvent['call']['tool'],state:'running',
  queries:name==='search_library'&&parsed.success?parsed.data.queries:group.success?[group.data.library]:[],
  ...(parsed.success&&parsed.data.library?{library:parsed.data.library}:group.success?{library:group.data.library}:{}),matches:[]};
 notify({type:'library-tool',call});
 try{
  const output=executeNativeLibraryTool(name,args,pool,intent);
  const items=output.results?.flatMap(row=>row.items)??output.items??[];
  const matches=[...new Map(items.map(item=>[item.libraryItemId,{id:item.libraryItemId,name:item.name}])).values()];
  notify({type:'library-tool',call:{...call,state:'complete',matches}});return output;
 }catch(error){notify({type:'library-tool',call:{...call,state:'error'}});throw error;}
}
