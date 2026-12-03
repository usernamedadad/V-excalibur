import Dexie, { type Table } from "dexie";
import type { AssetRecord, ProjectRecord, ProjectVersionRecord } from "../shared/types";
export interface LocalImage { id:string; projectId:string; sourceId:string; filename:string; mimeType:string;
  contentHash:string; dataURL:string; createdAt:string }
export interface LocalSetting { id:string; value:unknown }
export interface LocalLibraryItem { id:string; [key:string]:unknown }
export class WorkspaceDatabase extends Dexie {
  projects!:Table<ProjectRecord,string>; versions!:Table<ProjectVersionRecord,string>;
  assets!:Table<AssetRecord,string>; images!:Table<LocalImage,string>;
  libraryItems!:Table<LocalLibraryItem,string>; settings!:Table<LocalSetting,string>;
  constructor(name="AutoFlowWorkspace") {
    super(name);
    this.version(1).stores({projects:"id,updatedAt",versions:"id,projectId,[projectId+versionNumber]",
      assets:"id,updatedAt",images:"id,projectId",libraryItems:"id",settings:"id"});
  }
}
export const workspace=new WorkspaceDatabase();
export function requestPersistentStorage() {
  return typeof navigator!=="undefined" && navigator.storage?.persist ? navigator.storage.persist().catch(()=>false):Promise.resolve(false);
}
