import type { EditorMode } from "@/lib/shared/types";
import { supportsDocumentLayout } from '../documentCanvas/types';

export interface PendingAttachment {
  id: string;
  name: string;
  file?: File;
  /** Local crop undo only; never uploaded in place of the chosen file. */
  originalFile?: File;
  url?: string;
  documentPurpose?: 'diagram' | 'layout';
}
export type AttachmentTask =
  | { kind: 'document_layout'; items: PendingAttachment[]; prompt: string }
  | { kind: "diagram"; items: PendingAttachment[]; mode: EditorMode; prompt: string }
  | { kind: "auto_image"; item: PendingAttachment; items?:PendingAttachment[]; references?:PendingAttachment[]; mode: EditorMode; prompt: string };

export class AttachmentTaskError extends Error {
  constructor(public readonly code: "choose_purpose" | "reference_required" | "unavailable" | "mixed_tasks" | "unsupported", message: string) {
    super(message);
  }
}

export function recommendDocumentPurpose(prompt: string): 'diagram' | 'layout' {
  const preserve = /保留(?:原文|内容|文档)|原样(?:排版|呈现|放到)|preserve (?:the )?(?:content|text)/i.test(prompt);
  const layoutIntent = /排版|(?:代码|文档).{0,15}(?:放到|放在|铺到)画布|document layout/i.test(prompt);
  const diagram = /流程图|架构图|时序图|思维导图|关系图|可视化|图表|diagram|flowchart/i.test(prompt);
  return preserve || layoutIntent && !diagram ? 'layout' : 'diagram';
}

export function resolveAttachmentTask(items: PendingAttachment[], prompt: string, mode: EditorMode): AttachmentTask {
  const wantsLayout = recommendDocumentPurpose(prompt) === 'layout';
  const layout = items.some(item => item.documentPurpose === 'layout'
    || (!item.documentPurpose && !item.file?.type.startsWith('image/') && wantsLayout));
  if (layout) {
    if (items.some(item => !item.file || !supportsDocumentLayout(item.name))) {
      throw new AttachmentTaskError('mixed_tasks', '原文手绘排版请单独上传 Markdown、TXT、源码或 DOCX；图片、PDF、链接可另作参考资料发送。');
    }
    if (items.some(item => (item.documentPurpose || recommendDocumentPurpose(prompt)) !== 'layout')) {
      throw new AttachmentTaskError('mixed_tasks', '同次发送的文档请统一选择「原文手绘排版」，或将转成图表的文档分开发送。');
    }
    return { kind: 'document_layout', items, prompt: prompt.trim() };
  }
  const images = items.filter(item => item.file?.type.startsWith("image/"));
  if (images.length) return {kind:'auto_image',item:images[0],items:images,references:items.filter(item=>!images.includes(item)),mode,prompt:prompt.trim()};
  return { kind:'diagram',items,mode,prompt:prompt.trim() || (items.length ? '根据附件中的实际内容生成可编辑图表，不添加原资料没有的关系。' : '') };
}
