import type { ProjectRecord } from '@/lib/shared/types';
import { projectDraftId, projectDraftSession } from '@/lib/projectDrafts';
import { storedSceneRevision } from '@/lib/diagram/planning/draftScene';
import type { SceneElement } from './design';
import { advanceNativeChatEdit, createNativeChatEdit, equalNativeSceneContent, NativeChatEditError, type NativeChatEdit } from './chatEditAction';

type ProposalIdentity={version:1;projectId:string;draftId:string;draftSession:string|null;expectedSceneRevision:string;removedCount:number};
export type NativeChatEditProposal=ProposalIdentity & (
  {state:'pending';edit:NativeChatEdit}|{state:'cancelled'|'expired';edit?:never}
);
export function createNativeChatProposal(original:SceneElement[],candidate:SceneElement[],snapshot:ProjectRecord,removedCount:number):NativeChatEditProposal {
  if(!Number.isSafeInteger(removedCount)||removedCount<1)throw new NativeChatEditError('invalid','A deletion proposal needs a positive count.');
  if(!equalNativeSceneContent(original,(snapshot.excalidrawData?.elements||[]) as SceneElement[]))
    throw new NativeChatEditError('conflict','Drawing changed while preparing proposal.');
  const edit=createNativeChatEdit(original,candidate,projectDraftId(snapshot));
  if(!edit.changes.some(change=>change.before&&!change.after))throw new NativeChatEditError('invalid','The proposal does not delete existing items.');
  return {version:1,state:'pending',projectId:snapshot.id,draftId:projectDraftId(snapshot),
    draftSession:projectDraftSession(snapshot),expectedSceneRevision:storedSceneRevision(snapshot),removedCount,edit};
}

export function closeNativeChatProposal(proposal:NativeChatEditProposal,state:'expired'|'cancelled'):NativeChatEditProposal {
  const {edit:_, ...identity}=proposal;
  return {...identity,state};
}

export function applyNativeChatProposal(current:ProjectRecord,live:NonNullable<ProjectRecord['excalidrawData']>,proposal:NativeChatEditProposal) {
  if(proposal.state!=='pending'||proposal.version!==1||proposal.projectId!==current.id
    ||proposal.draftId!==projectDraftId(current)||proposal.draftSession!==projectDraftSession(current)
    ||current.excalidrawSource!=='native'||current.lastMode!=='excalidraw'
    ||proposal.expectedSceneRevision!==storedSceneRevision(current)
    ||(live.appState?.viewBackgroundColor??'#ffffff')!==(current.excalidrawData?.appState?.viewBackgroundColor??'#ffffff')
    ||!equalNativeSceneContent((current.excalidrawData?.elements||[]) as SceneElement[],(live.elements||[]) as SceneElement[]))
    throw new NativeChatEditError('conflict','This proposal has expired.');
  // The stored delta is an applied edit viewed from its original state.
  // Reuse its inverse engine to apply and perform dependency/lock checks.
  return advanceNativeChatEdit((live.elements||[]) as SceneElement[],{...proposal.edit,state:'undone'},proposal.draftId);
}
