"use client";
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import { imageChatMessages, mergeImageChat, type ImageChatStatus } from '@/lib/attachments/chat';
import type { PendingAttachment } from '@/lib/attachments/task';
import { writeImageChat } from '@/lib/local/attachmentChat';
import { getProject } from '@/lib/projectApi';
import type { ChatMessage } from '@/lib/shared/types';

export function useImageAttachmentChat(projectId: string,
  update: (updater: (messages: ChatMessage[]) => ChatMessage[]) => void,
  consumePrompt: (prompt: string) => void) {
  const live = useRef(false), scope = useRef(projectId), batches = useRef(new Map<string, ChatMessage[]>());
  const versions = useRef(new Map<string, number>());
  const latest = useRef({ update, consumePrompt }); latest.current = { update, consumePrompt }; scope.current = projectId;
  useEffect(() => { live.current = true; batches.current.clear(); versions.current.clear(); return () => { live.current = false; }; }, [projectId]);
  const current = () => live.current && scope.current === projectId;
  const submitted = async (items: PendingAttachment[], batchId: string, prompt: string, signal: AbortSignal) => {
    versions.current.set(batchId, (versions.current.get(batchId) || 0) + 1);
    const project = await getProject(projectId, { signal });
    const messages = await imageChatMessages(items, batchId, prompt, signal);
    signal.throwIfAborted(); if (!current()) throw new DOMException('Project changed', 'AbortError');
    batches.current.set(batchId, messages);
    flushSync(() => { latest.current.update(before => mergeImageChat(before, messages, true)); latest.current.consumePrompt(prompt); });
    await writeImageChat(projectId, project.draftSessionId || project.draftId || null, { messages });
    signal.throwIfAborted();
  };
  const settled = async (batchId: string, status: ImageChatStatus, error?: string) => {
    if (!current()) return;
    const version = versions.current.get(batchId);
    const updates = (batches.current.get(batchId) || []).map(message => ({ ...message,
      attachment: { ...message.attachment!, status, ...(error ? { error } : { error: undefined }) } }));
    flushSync(() => latest.current.update(before => mergeImageChat(before, updates)));
    try {
      const project = await getProject(projectId);
      if (!current() || versions.current.get(batchId) !== version) return;
      await writeImageChat(projectId, project.draftSessionId || project.draftId || null, { batchId, status, error });
    } catch { if (current()) toast.error('图片处理状态未保存，请导出备份或重新打开项目核对。'); }
  };
  return { submitted, settled };
}
