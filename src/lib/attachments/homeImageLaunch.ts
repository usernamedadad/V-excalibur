import { homeDrafts, type HomeDraft } from '../homeDraft';
import { createProject, deleteProject } from '../projectApi';
import { carryInstruction } from '../stores/instructionStore';
import type { SavedInstruction } from '../savedInstructions';

export const homeImageLaunchId = (projectId: string) => `image-launch:${projectId}`;

/** Persist the handoff before navigation. No image/model request runs on the homepage. */
export async function queueHomeImageLaunch(draft: HomeDraft, signal: AbortSignal, instruction?: SavedInstruction) {
  const filename=draft.attachments.find(item=>item.file?.type.startsWith('image/'))?.name || '';
  const project = await createProject({ name:draft.mode==='mermaid'?filename:filename.replace(/\.[^.]+$/,''),lastMode: draft.mode, direction: draft.direction }, { signal });
  try {
    signal.throwIfAborted();
    await homeDrafts.put({ ...draft, id: homeImageLaunchId(project.id), imageLaunchState: 'queued' });
    signal.throwIfAborted();
    carryInstruction(project.id, instruction);
    return `/canvas/${draft.mode}?project=${encodeURIComponent(project.id)}`;
  } catch (error) {
    await homeDrafts.delete(homeImageLaunchId(project.id)).catch(() => {});
    await deleteProject(project.id).catch(() => {});
    throw error;
  }
}

/** Claim once across Strict Mode/remounts. Started tasks restore attachments without auto-spending again. */
export async function claimHomeImageLaunch(projectId: string, signal?: AbortSignal) {
  return homeDrafts.db.transaction('rw', homeDrafts, async () => {
    signal?.throwIfAborted();
    const draft = await homeDrafts.get(homeImageLaunchId(projectId));
    signal?.throwIfAborted();
    if (!draft) return;
    if (draft.imageLaunchState === 'queued') await homeDrafts.update(draft.id, { imageLaunchState: 'started' });
    signal?.throwIfAborted();
    return draft;
  });
}
