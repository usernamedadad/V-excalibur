import {readFile,writeFile} from 'node:fs/promises';
import {communityPacks,retiredRanges,definitions,aliasesByName,assetFamily,genericCaptionPacks,brandPacks} from './selection.mjs';
const normal=s=>String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function bounds(e){
 const xs=e.points?.length?e.points.map(p=>p[0]):[0,e.width];
 const ys=e.points?.length?e.points.map(p=>p[1]):[0,e.height];
 return {x:e.x+Math.min(...xs),y:e.y+Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
}
function externalCaptions(elements,names){
 const words=new Set(names.map(normal));
 const art=elements.filter(e=>e.type!=='text'&&!e.isDeleted&&e.opacity!==0&&!(e.strokeColor==='transparent'&&e.backgroundColor==='transparent'));
 return elements.filter(e=>{
  if(e.type!=='text'||e.containerId||e.angle||!words.has(normal(e.text)))return false;
  const t=bounds(e);
  return !art.some(part=>{const a=bounds(part);return a.x<t.x+t.w&&a.x+a.w>t.x&&a.y<t.y+t.h&&a.y+a.h>t.y;});
 }).map(e=>e.id);
}
export async function curateCatalog(catalog,destination='public/libraries/selection.json'){
 const retired=new Set(Object.entries(retiredRanges).flatMap(([pack,indices])=>indices.map(i=>`lib-${pack}-${i}`)));
 const selection={version:1,items:{}},sources=new Map();
 for(const item of catalog.items){
  const pack=catalog.packs.find(p=>p.id===item.packId);
  if(!sources.has(pack.id))sources.set(pack.id,JSON.parse(await readFile('public'+pack.url,'utf8')));
  const data=sources.get(pack.id);
  const parts=data.libraryItems[item.itemIndex].elements;
  const community=communityPacks.find(p=>p.id===item.packId);
  const definition=definitions[item.id]||{};
  const branded=brandPacks.has(item.packId)||item.packId==='architecture'&&item.itemIndex<=2||item.packId==='developer-icons'&&item.itemIndex>=40;
  let name=definition.name||item.name;
  if(item.packId==='kubernetes')name='Kubernetes '+name;
  if(item.packId==='azure'&&name!=='Azure logo'&&!name.startsWith('Azure '))name='Azure '+name;
  if(item.packId==='aws')name='AWS '+name;
  if(item.packId==='it'&&item.itemIndex>=28&&item.itemIndex<=43)name='BPMN '+name;
  const active=!retired.has(item.id)&&(!community||community.keep.includes(item.itemIndex));
  const captionNames=[item.name,...(definition.captionNames||[]),...(item.id==='lib-architecture-8'||item.id==='lib-it-22'?['Device']:[]),...(item.id==='lib-it-21'?['Host']:[])];
  const cleanCaption=community?.captions==='external'||!branded&&genericCaptionPacks.has(item.packId);
  const exampleIds=parts.filter(part=>part.type==='text'&&definition.exampleText?.includes(part.text)).map(part=>part.id);
  const captionIds=[...new Set([...(cleanCaption?externalCaptions(parts,captionNames):[]),...exampleIds])];
  const family=assetFamily({...item,name:definition.name||item.name});
  selection.items[item.id]={active,family,...(name!==item.name?{name}:{}),...definition,
    ...(aliasesByName[item.name]?{aliases:[...new Set([...(definition.aliases||[]),...aliasesByName[item.name]])]}:{}),
    ...(captionIds.length?{captionIds,captionText:Object.fromEntries(parts.filter(p=>captionIds.includes(p.id)).map(p=>[p.id,p.text]))}:{}),...(branded?{preserveWordmark:true}:{}),
    ...(!active?{reason:community?'同义版本已满足或辨识/复用增益不足':'基础变体、重复版本或复用增益不足'}:{})};
 }
 const groups=new Map();for(const [id,d]of Object.entries(selection.items))if(d.active)groups.set(d.family,[...(groups.get(d.family)||[]),id]);
 const overflow=[...groups].filter(([,ids])=>ids.length>2);if(overflow.length)throw Error('More than two active variants: '+JSON.stringify(overflow));
 await writeFile(destination,'{\n"version":1,\n"items":{\n'+Object.entries(selection.items).map(([id,d])=>JSON.stringify(id)+':'+JSON.stringify(d)).join(',\n')+'\n}\n}\n');
 return {total:catalog.items.length,active:Object.values(selection.items).filter(i=>i.active).length,retired:Object.values(selection.items).filter(i=>!i.active).length,captionCleaned:Object.values(selection.items).filter(i=>i.captionIds?.length).length};
}
