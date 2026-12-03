import { validateHomeFile, type HomeAttachment } from '@/lib/homeDraft';

export const MAX_HOME_ATTACHMENTS = 6;

/** Picker, drop and clipboard share limits and validation. */
export function appendAttachmentFiles(items: HomeAttachment[], files: File[], en: boolean, editor = false, imagesOnly = false): HomeAttachment[] {
  if (!files.length) return items;
  if (items.length + files.length > MAX_HOME_ATTACHMENTS) throw new Error(en ? 'Up to 6 attachments.' : '最多添加 6 个附件。');
  if (imagesOnly && files.some(file => !file.type.startsWith('image/'))) throw new Error(en ? 'Choose an image.' : '请选择图片。');
  files.forEach(file => validateHomeFile(file, en, editor));
  return [...items, ...files.map(file => ({ id: crypto.randomUUID(), name: file.name || 'image.png', file }))];
}

export function clipboardImages(data: DataTransfer): File[] {
  return Array.from(data.items).filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .flatMap(item => { const file = item.getAsFile(); return file ? [file] : []; });
}
