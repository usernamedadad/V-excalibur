import type { ChatMessage } from '@/lib/shared/types';
import type { PendingAttachment } from './task';
import { imageData } from './run';

export type ImageChatStatus = NonNullable<ChatMessage['attachment']>['status'];
async function previewData(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  try {
    const bitmap = await createImageBitmap(file);
    try {
      signal.throwIfAborted();
      const scale = Math.min(1, 720 / bitmap.width, 540 / bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Preview unavailable');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', .82);
    } finally { bitmap.close(); }
  } catch {
    signal.throwIfAborted();
    return imageData(file, signal);
  }
}
export async function imageChatMessages(items: PendingAttachment[], batchId: string, prompt: string, signal: AbortSignal): Promise<ChatMessage[]> {
  const images = items.filter(item => item.file?.type.startsWith('image/'));
  return Promise.all(images.map(async (item, index) => ({ id: `image-${item.id}`, role: 'user' as const,
    content: index === 0 && prompt.trim() ? prompt.trim() : item.name,
    imageUrl: await previewData(item.file!, signal),
    attachment: { id: item.id, batchId, name: item.name, status: 'processing' as const },
  })));
}
/** Apply attachment-only changes without replacing newer text or generation messages. */
export function mergeImageChat(messages: ChatMessage[], incoming: ChatMessage[], append = false) {
  const updates = new Map(incoming.map(message => [message.attachment?.id, message]));
  const known = new Set(messages.map(message => message.attachment?.id));
  const merged = messages.map(message => {
    const change = message.attachment && updates.get(message.attachment.id);
    return change ? { ...message, imageUrl: change.imageUrl || message.imageUrl, attachment: change.attachment } : message;
  });
  return append ? [...merged, ...incoming.filter(message => !known.has(message.attachment?.id))] : merged;
}
