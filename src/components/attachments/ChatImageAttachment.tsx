"use client";
import { useState } from 'react';
import Image from 'next/image';
import { Check, FileImage, Loader2, RotateCcw } from 'lucide-react';
import type { ChatMessage } from '@/lib/shared/types';

export default function ChatImageAttachment({ message, active, canRetry, disabled, onRetry, en }: {
  message: ChatMessage; active: boolean; canRetry: boolean; disabled: boolean; onRetry: () => void; en: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const attachment = message.attachment!;
  const interrupted = attachment.status === 'processing' && !active;
  const running = attachment.status === 'processing' && active;
  const done = attachment.status === 'done';
  const label = done ? (en ? 'Processed' : '已处理') : running ? (en ? 'Processing image…' : '正在处理图片…')
    : attachment.status === 'cancelled' ? (en ? 'Cancelled' : '已取消') : interrupted ? (en ? 'Interrupted · upload again to continue' : '处理已中断，可重新上传') : (en ? 'Image could not be processed' : '图片处理未完成');
  return <div className="chat-image-attachment" data-attachment-id={attachment.id}>
    {message.imageUrl && !broken ? <Image src={message.imageUrl} alt={attachment.name} width={320} height={220} unoptimized
      onError={() => setBroken(true)} className="chat-image-preview" /> : <div className="chat-image-unavailable"><FileImage size={24}/>{attachment.name}</div>}
    <div className="chat-image-status" role="status">
      {running ? <Loader2 className="size-3 animate-spin"/> : done ? <Check className="size-3"/> : null}<span>{label}</span>
      {!done && !running && canRetry && <button type="button" disabled={disabled} onClick={onRetry}><RotateCcw size={12}/>{en ? 'Retry' : '重试'}</button>}
    </div>
    {attachment.error && !running && <details className="chat-image-error"><summary>{en ? 'Details' : '查看原因'}</summary><p>{attachment.error}</p></details>}
  </div>;
}
