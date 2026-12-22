import type { ProjectRecord } from '@/lib/shared/types';
import { projectDraftId, projectDraftSession } from '@/lib/projectDrafts';
import { storedSceneRevision } from '@/lib/diagram/planning/draftScene';
import type { SceneElement } from './design';
import { advanceNativeChatEdit, createNativeChatEdit, equalNativeSceneContent, nativeSceneContentSignature, NativeChatEditError, type NativeChatEdit } from './chatEditAction';

type ProposalIdentity={version:1;projectId:string;draftId:string;draftSession:string|null;expectedSceneRevision:string;removedCount:number;lossKind?:'delete'|'hide'|'mixed'};
export type NativeChatEditProposal=ProposalIdentity & (
  {state:'pending';edit:NativeChatEdit;expectedSceneContent:string}|{state:'cancelled'|'expired';edit?:never;expectedSceneContent?:never}
);
// Imported or hand-drawn native geometry may predate the source marker.
// Structured projections must not be converted to native merely because the
// model proposed destroying their render output.
function isNativeProposalScene(project:ProjectRecord):boolean {
  return project.lastMode==='excalidraw'&&(project.excalidrawSource==='native'
    ||(!project.excalidrawSource&&!project.diagramDocument&&!project.visualDocument));
}
export function createNativeChatProposal(original:SceneElement[],candidate:SceneElement[],snapshot:ProjectRecord,removedCount:number):NativeChatEditProposal {
  if(!isNativeProposalScene(snapshot))throw new NativeChatEditError('unsupported','This drawing is not an editable native scene. The drawing was not changed. / 当前不是原生可编辑图稿，画布未更改。');
  if(!Number.isSafeInteger(removedCount)||removedCount<1)throw new NativeChatEditError('invalid','A deletion proposal needs a positive count.');
  if(!equalNativeSceneContent(original,(snapshot.excalidrawData?.elements||[]) as SceneElement[]))
    throw new NativeChatEditError('conflict','Drawing changed while preparing proposal.');
  const edit=createNativeChatEdit(original,candidate,projectDraftId(snapshot));
  const deletes=edit.changes.some(change=>change.before&&!change.after);
  const hides=edit.changes.some(change=>change.before&&change.after&&change.before.opacity!==0&&change.after.opacity===0);
  if(!deletes&&!hides)throw new NativeChatEditError('invalid','The proposal does not remove or hide existing items.');
  const lossKind=deletes&&hides?'mixed':hides?'hide':'delete';
  return {version:1,state:'pending',projectId:snapshot.id,draftId:projectDraftId(snapshot),
    draftSession:projectDraftSession(snapshot),expectedSceneRevision:storedSceneRevision(snapshot),removedCount,lossKind,edit,expectedSceneContent:nativeSceneContentSignature(original)};
}

export function closeNativeChatProposal(proposal:NativeChatEditProposal,state:'expired'|'cancelled'):NativeChatEditProposal {
  return {version:proposal.version,projectId:proposal.projectId,draftId:proposal.draftId,
    draftSession:proposal.draftSession,expectedSceneRevision:proposal.expectedSceneRevision,
    removedCount:proposal.removedCount,lossKind:proposal.lossKind,state};
}

export function applyNativeChatProposal(current:ProjectRecord,live:NonNullable<ProjectRecord['excalidrawData']>,proposal:NativeChatEditProposal) {
  if(proposal.state!=='pending'||proposal.version!==1||proposal.projectId!==current.id
    ||proposal.draftId!==projectDraftId(current)||proposal.draftSession!==projectDraftSession(current)
    ||!isNativeProposalScene(current)
    ||proposal.expectedSceneRevision!==storedSceneRevision(current)
    ||proposal.expectedSceneContent!==nativeSceneContentSignature((current.excalidrawData?.elements||[]) as SceneElement[])
    ||(live.appState?.viewBackgroundColor??'#ffffff')!==(current.excalidrawData?.appState?.viewBackgroundColor??'#ffffff')
    ||!equalNativeSceneContent((current.excalidrawData?.elements||[]) as SceneElement[],(live.elements||[]) as SceneElement[]))
    throw new NativeChatEditError('conflict','This proposal has expired.');
  // The stored delta is an applied edit viewed from its original state.
  // Reuse its inverse engine to apply and perform dependency/lock checks.
  return advanceNativeChatEdit((live.elements||[]) as SceneElement[],{...proposal.edit,state:'undone'},proposal.draftId);
}
