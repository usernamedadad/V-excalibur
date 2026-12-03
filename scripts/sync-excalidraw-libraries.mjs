import {mkdir,writeFile} from 'node:fs/promises';
import {appendGenericIllustrations} from './library/generic-illustrations.mjs';
import {appendCommunityLibraries} from './library/community.mjs';
import {curateCatalog} from './library/curate.mjs';
import {appendSystemSymbols} from './library/system-symbols.mjs';
const revision='297a349eaff859e678f78d4dbc8e68df5fce42e5';
const root=`https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/${revision}/`;
const packs=[['architecture','anna-pastushko/architecture-diagram-components.excalidrawlib',1],['logos','pclainchard/it-logos.excalidrawlib',1],
  ['it','mateuszbaransanok/it-icons.excalidrawlib',1],
  ['more-logos','esteevens/logos.excalidrawlib',2],
  ['people','youritjang/stick-figures.excalidrawlib',3],
  ['developer-icons','xxxdeveloper/icons.excalidrawlib',3],
  ['network','dwelle/network-topology-icons.excalidrawlib',3],
  ['data-sources','kvchitrapu/data-sources.excalidrawlib',3],
  ['tool-logos','selanas/it-logos.excalidrawlib',3],
  ['wireframe','gabrielamacakova/basic-ux-wireframing-elements.excalidrawlib',3]];
async function read(url){const response=await fetch(url);if(!response.ok)throw Error(`Library fetch failed (${response.status})`);return response.text();}
const index=JSON.parse(await read(root+'libraries.json'));
const stats=JSON.parse(await read('https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/stats.json'));
await mkdir('public/libraries',{recursive:true});
const manifest={revision,packs:[],items:[]};
for(const [id,source,seedVersion] of packs){
  const entry=index.find(item=>item.source===source),text=await read(root+'libraries/'+source),data=JSON.parse(text);
  if(data.type!=='excalidrawlib'||data.version!==2)throw Error('Unsupported library version');
  if(!entry?.itemNames||entry.itemNames.length!==data.libraryItems.length||entry.itemNames.some(name=>!name?.trim()))throw Error('Missing official item names');
  await writeFile(`public/libraries/${id}.excalidrawlib`,text);
  const statsId=source.toLowerCase().replaceAll('/','-').replace('.excalidrawlib','');
  manifest.packs.push({id,name:entry.name,url:`/libraries/${id}.excalidrawlib`,source:root+'libraries/'+source,authors:entry.authors,seedVersion,
    downloads:stats[statsId]?.total??0,downloadsCheckedAt:new Date().toISOString().slice(0,10)});
  data.libraryItems.forEach((item,i)=>{
    if(item.elements.some(e=>!['rectangle','ellipse','diamond','line','arrow','text','freedraw'].includes(e.type)))throw Error('Non-native builtin item');
    const x=Math.min(...item.elements.map(e=>e.x)),y=Math.min(...item.elements.map(e=>e.y));
    const width=Math.max(...item.elements.map(e=>e.x+e.width))-x,height=Math.max(...item.elements.map(e=>e.y+e.height))-y;
    manifest.items.push({id:`lib-${id}-${i}`,packId:id,itemIndex:i,name:entry.itemNames[i],width,height});
  });
}
await writeFile('public/libraries/generic-illustrations.excalidrawlib',JSON.stringify(appendGenericIllustrations(manifest)));
await appendCommunityLibraries(manifest,root,read);
await appendSystemSymbols(manifest);
await curateCatalog(manifest);
await writeFile('public/libraries/catalog.json',JSON.stringify(manifest));
await writeFile('public/libraries/LICENSE',await read(root+'LICENSE'));
console.log(JSON.stringify({packs:manifest.packs.length,items:manifest.items.length,revision}));
