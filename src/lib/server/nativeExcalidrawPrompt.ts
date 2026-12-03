import {nativeEditContract,nativeSceneContract} from './nativeSceneContract';

/** Shared native drawing protocol. Diagram knowledge is selected per request by
 * nativeCompositionGuidance rather than concatenating every historical rule. */
export const nativeExcalidrawPrompt=nativeSceneContract;
export const nativePromptForMode=(mode:'generate'|'edit')=>nativeSceneContract
  +(mode==='edit'?'\n\n'+nativeEditContract:'');
