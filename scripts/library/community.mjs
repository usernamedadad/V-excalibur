import {writeFile} from 'node:fs/promises';
import {communityPacks} from './selection.mjs';
export async function appendCommunityLibraries(catalog,root,read,packs=communityPacks){
 for(const pack of packs){
  const raw=JSON.parse(await read(root+'libraries/'+pack.source));
 const all=raw.libraryItems||raw.library;
 const source=pack.sourceIndices?pack.sourceIndices.map(index=>{if(!all[index])throw Error('Missing selected source item: '+index);return all[index]}):all;
  if(source.length!==pack.names.length)throw Error('Community item order changed: '+pack.source);
  const items=source.map((item,index)=>{
   const prepared=pack.prepareItem?pack.prepareItem(item,index):item;
   return {...(Array.isArray(prepared)?{elements:prepared}:prepared),id:`community-${pack.id}-${index}`,status:'unpublished',created:1,
    elements:(Array.isArray(prepared)?prepared:prepared.elements).map(e=>({...e,type:e.type==='draw'?'line':e.type}))};
  });
  if(items.some(i=>i.elements.some(e=>!['rectangle','ellipse','diamond','line','arrow','text','freedraw'].includes(e.type))))throw Error('Non-native community artwork');
  await writeFile(`public/libraries/${pack.id}.excalidrawlib`,JSON.stringify({type:'excalidrawlib',version:2,source:'https://excalidraw.com',libraryItems:items}));
  catalog.packs.push({id:pack.id,name:pack.name||pack.id.replaceAll('-',' '),url:`/libraries/${pack.id}.excalidrawlib`,source:root+'libraries/'+pack.source,authors:pack.authors,seedVersion:pack.seedVersion||5});
  items.forEach((item,i)=>{
   const xs=item.elements.flatMap(e=>[e.x,e.x+e.width]),ys=item.elements.flatMap(e=>[e.y,e.y+e.height]);
   catalog.items.push({id:`lib-${pack.id}-${i}`,packId:pack.id,itemIndex:i,name:pack.names[i],width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)});
  });
 }
}
