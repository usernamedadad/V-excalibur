import type { AttachmentTask } from './task';
import type { ReasoningEffort } from '../shared/reasoning';
import { imageBatchTimeoutMs } from '../shared/imageWorkflow';

export function attachmentTaskTimeoutMs(task: AttachmentTask, effort?: ReasoningEffort) {
  return task.kind === 'auto_image'
    ? imageBatchTimeoutMs((task.items || [task.item]).length, effort, Boolean(task.references?.length)) : 180_000;
}
