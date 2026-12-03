import { z } from "zod";
import { workspace } from "./database";
import { localId } from "./repository";
import type { ProjectRecord, ProjectVersionRecord, AssetRecord } from "../shared/types";
import type { LocalImage, LocalLibraryItem } from "./database";
import { libraryMetadataMapSchema, parseLibraryMetadata } from "../excalidraw/library/metadata";
import {withLibraryOwnership} from '../excalidraw/library/ownership';
const projectSchema=z.object({id:z.string().min(1).max(120),name:z.string().max(120),lastMode:z.enum(["excalidraw","drawio","mermaid"]),
  direction:z.enum(["TD","LR","BT","RL"]),createdAt:z.string(),updatedAt:z.string()}).passthrough();
const backupSchema=z.object({version:z.literal(1),exportedAt:z.string(),projects:z.array(projectSchema).max(1000),
  versions:z.array(z.object({id:z.string(),projectId:z.string(),versionNumber:z.number().int().positive(),snapshot:projectSchema,
    source:z.enum(["ai","user","autosave","restore"]),createdAt:z.string(),label:z.string().nullable().optional()})).max(10000),
  assets:z.array(z.object({id:z.string(),type:z.enum(["file","link"]),name:z.string(),content:z.string(),url:z.string().nullable().optional(),createdAt:z.string(),updatedAt:z.string()})).max(1000),
  images:z.array(z.object({id:z.string(),projectId:z.string(),sourceId:z.string(),filename:z.string(),mimeType:z.string(),contentHash:z.string(),
    dataURL:z.string().regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/),createdAt:z.string()})).max(1000),
  libraryItems:z.array(z.object({id:z.string(),elements:z.array(z.record(z.string(), z.unknown()))}).passthrough()).max(5000),libraryInitialized:z.boolean().optional(),
  librarySeedVersion:z.number().int().nonnegative().optional(),libraryMetadata:libraryMetadataMapSchema.optional()}).strict();
export async function exportWorkspace() {
  return workspace.transaction("r",[workspace.projects,workspace.versions,workspace.assets,workspace.images,workspace.libraryItems,workspace.settings],async()=>{
    const seed=await workspace.settings.get("library-seed-version");
    const libraryMetadata=parseLibraryMetadata((await workspace.settings.get("library-metadata"))?.value);
    return {
    version:1,exportedAt:new Date().toISOString(),projects:await workspace.projects.toArray(),versions:await workspace.versions.toArray(),
    assets:await workspace.assets.toArray(),images:await workspace.images.toArray(),libraryItems:(await workspace.libraryItems.toArray()).map(withLibraryOwnership),
    libraryMetadata,libraryInitialized:!!await workspace.settings.get("library-initialized"),librarySeedVersion:typeof seed?.value==="number"?seed.value:undefined};
  });
}
export async function importWorkspace(text:string) {
  if(new TextEncoder().encode(text).length>64*1024*1024)throw new Error("备份文件超过64MB");
  const parsed=backupSchema.parse(JSON.parse(text));
  const projects=parsed.projects as ProjectRecord[],versions=parsed.versions as ProjectVersionRecord[],images=parsed.images as LocalImage[];
  const ids=new Set(projects.map(p=>p.id));
  if(ids.size!==projects.length||versions.some(v=>!ids.has(v.projectId)||v.snapshot.id!==v.projectId)||images.some(i=>!ids.has(i.projectId)))throw new Error("备份引用无效，未导入");
  return workspace.transaction("rw",[workspace.projects,workspace.versions,workspace.assets,workspace.images,workspace.libraryItems,workspace.settings],async()=>{
    const projectIds=new Map<string,string>(),assetIds=new Map<string,string>();
    for(const p of projects)projectIds.set(p.id,await workspace.projects.get(p.id)?localId("proj"):p.id);
    for(const image of images)assetIds.set(image.id,await workspace.images.get(image.id)?localId("asset"):image.id);
    const remap=(p:ProjectRecord):ProjectRecord=>{
      const copy=structuredClone(p);copy.id=projectIds.get(p.id)!;
      copy.visualDocument?.sources?.forEach(s=>{if(s.assetId)s.assetId=assetIds.get(s.assetId)||s.assetId;});return copy;
    };
    await workspace.projects.bulkAdd(projects.map(remap));
    await workspace.versions.bulkAdd(versions.map(v=>({...v,id:localId("ver"),projectId:projectIds.get(v.projectId)!,snapshot:remap(v.snapshot)})));
    await workspace.images.bulkAdd(images.map(i=>({...i,id:assetIds.get(i.id)!,projectId:projectIds.get(i.projectId)!})));
    for(const asset of parsed.assets)if(!await workspace.assets.get(asset.id))await workspace.assets.add({...asset,url:asset.url||undefined} as AssetRecord);
    for(const item of parsed.libraryItems)if(!await workspace.libraryItems.get(item.id))await workspace.libraryItems.add(withLibraryOwnership(item) as LocalLibraryItem);
    if(parsed.libraryMetadata){
      const metadata=parseLibraryMetadata((await workspace.settings.get("library-metadata"))?.value);
      for(const [id,value] of Object.entries(parsed.libraryMetadata))if(!metadata[id]&&await workspace.libraryItems.get(id))metadata[id]=value;
      await workspace.settings.put({id:"library-metadata",value:metadata});
    }
    if(parsed.libraryItems.length||parsed.libraryInitialized)await workspace.settings.put({id:"library-initialized",value:true});
    if(parsed.librarySeedVersion!==undefined){
      const current=await workspace.settings.get("library-seed-version");
      await workspace.settings.put({id:"library-seed-version",value:Math.max(parsed.librarySeedVersion,typeof current?.value==="number"?current.value:0)});
    }
    return projects.length;
  });
}
