import type { ChatMessage } from '@/lib/shared/types';
import { mergeImageChat, type ImageChatStatus } from '../attachments/chat';
import { workspace } from './database';
import { requireProject } from './repository';

/** Chat writes finish before image capture, or after preparation has fully settled. */
export async function writeImageChat(projectId: string, expectedDraft: string | null, change:
  { messages: ChatMessage[] } | { batchId: string; status: ImageChatStatus; error?: string }) {
  return workspace.transaction('rw', workspace.projects, async () => {
    const project = await requireProject(projectId);
    if ((project.draftSessionId || project.draftId || null) !== expectedDraft) throw new Error('图稿已切换，图片消息未覆盖当前对话。');
    const before = project.messages || [];
    const messages = 'messages' in change ? mergeImageChat(before, change.messages, true) : before.map(message =>
      message.attachment?.batchId === change.batchId ? { ...message, attachment: { ...message.attachment,
        status: change.status, ...(change.error ? { error: change.error } : { error: undefined }) } } : message);
    if (JSON.stringify(messages) !== JSON.stringify(before)) await workspace.projects.put({ ...project, messages, updatedAt: new Date().toISOString() });
    return messages.filter(message => 'messages' in change
      ? change.messages.some(item => item.attachment?.id === message.attachment?.id) : message.attachment?.batchId === change.batchId);
  });
}
