import { workspace } from "./database";
import { recordVersion, requireProject } from "./repository";
import { attachmentContextRevision, mergeAttachmentContext, serializeAttachmentContext, type AttachmentContext } from "../attachments/context";
export async function commitLocalContext(id:string,expected:string,incoming:AttachmentContext,signal:AbortSignal) {
  const baseline=await requireProject(id);
  if(await attachmentContextRevision(baseline)!==expected)throw new Error("参考资料已改变，未覆盖");
  const serialized=serializeAttachmentContext(baseline);
  return workspace.transaction("rw",workspace.projects,workspace.versions,async()=>{
    signal.throwIfAborted();const current=await requireProject(id);
    if(serializeAttachmentContext(current)!==serialized)throw new Error("参考资料已改变，未覆盖");
    const context=mergeAttachmentContext({contextSources:current.contextSources||[],referenceImages:current.referenceImages||[]},incoming);
    const updated={...current,...context,updatedAt:new Date().toISOString()};
    await workspace.projects.put(updated);await recordVersion(updated,"user","添加参考资料");signal.throwIfAborted();return context;
  });
}
