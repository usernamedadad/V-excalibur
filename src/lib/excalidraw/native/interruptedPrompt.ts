import {projectDraftSession} from '@/lib/projectDrafts';
import type {ProjectRecord} from '@/lib/shared/types';

type PromptStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export interface NativePendingPrompt {version:1;runId:string;prompt:string;draftSession:string|null}
type PromptProject=Pick<ProjectRecord,'id'|'draftId'|'draftSessionId'|'messages'>;
const storageKey=(id:string)=>'vex:native-pending-prompt:'+id;

function get(storage:PromptStorage|undefined,id:string):NativePendingPrompt|null {
  try{
    const data=JSON.parse(storage?.getItem(storageKey(id)) || 'null');
    if(data?.version!==1||typeof data.runId!=='string'||typeof data.prompt!=='string'||!data.prompt.trim()
      ||(data.draftSession!==null&&typeof data.draftSession!=='string'))return null;
    return data;
  }catch{return null;}
}
export function rememberNativePrompt(storage:PromptStorage|undefined,project:PromptProject,runId:string,prompt:string){
  const record:NativePendingPrompt={version:1,runId,prompt,draftSession:projectDraftSession(project)};
  try{storage?.setItem(storageKey(project.id),JSON.stringify(record));}catch{/* storage may be unavailable */}
}
export function clearNativePrompt(storage:PromptStorage|undefined,projectId:string,runId:string){
  if(get(storage,projectId)?.runId!==runId)return;
  try{storage?.removeItem(storageKey(projectId));}catch{/* unavailable */}
}
/** A marker belongs to the browser tab and a specific draft session only.
 * Durable terminal replies take precedence over a marker left by a late reload. */
export function interruptedNativePrompt(storage:PromptStorage|undefined,project:PromptProject):NativePendingPrompt|null {
  const record=get(storage,project.id);if(!record)return null;
  if(record.draftSession!==projectDraftSession(project)||project.messages?.some(message=>
    message.id===record.runId+':assistant'&&message.role==='assistant'&&!message.pending)){
    clearNativePrompt(storage,project.id,record.runId);return null;
  }
  return record;
}
export function nativePromptSessionStorage(){
  try{return typeof window==='undefined'?undefined:window.sessionStorage;}catch{return undefined;}
}
