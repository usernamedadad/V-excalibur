"use client";
import { useState } from 'react';
import { Check, ImagePlus, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import './feedback.css';

export default function FeedbackDialog({ open, onOpenChange, en }: { open: boolean; onOpenChange: (open: boolean) => void; en: boolean }) {
  const [content, setContent] = useState(''), [contact, setContact] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState('');
  const text = (zh: string, english: string) => en ? english : zh;
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(''); setBusy(true);
    try {
      const form = new FormData(); form.set('content', content); form.set('contact', contact); form.set('page', window.location.pathname);
      if (image) form.set('screenshot', image);
      const response = await fetch('/api/feedback', { method: 'POST', body: form, signal: AbortSignal.timeout(25000) });
      const result = await response.json();
      if (!response.ok) throw Error(result.message || text('提交失败，请稍后再试', 'Could not send feedback.'));
      setSent(true); setContent(''); setContact(''); setImage(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : text('提交失败，请稍后再试', 'Could not send feedback.')); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={value => { onOpenChange(value); if (!value && sent) setSent(false); }}>
    <DialogContent className="feedback-dialog">
      <DialogTitle>{text('反馈', 'Feedback')}</DialogTitle>
      <DialogDescription className="feedback-muted">{text('您的反馈仅作者可见，不会公开。', 'Your feedback is only visible to the author and will not be made public.')}</DialogDescription>
      {sent ? <div className="feedback-success" role="status"><Check size={30}/><p>{text('已收到你的反馈，谢谢。', 'Feedback received. Thank you.')}</p>
        <button className="feedback-primary" onClick={() => { onOpenChange(false); setSent(false); }}>{text('完成', 'Done')}</button></div>
        : <form onSubmit={submit} className="feedback-form">
          <label>{text('反馈内容', 'Your feedback')}<textarea autoFocus required minLength={5} maxLength={5000} rows={5} value={content}
            onChange={event => setContent(event.target.value)} placeholder={text('遇到了什么问题，或有什么建议？', 'What went wrong, or what would you improve?')}/></label>
          <label>{text('联系方式（选填）', 'Contact (optional)')}<input maxLength={200} value={contact} onChange={event => setContact(event.target.value)}
            placeholder={text('邮箱或其他方便联系你的方式', 'Email or another way to reach you')}/></label>
          <div className="feedback-attachment">
            <label className="feedback-file"><ImagePlus size={17}/>{image ? text('更换截图', 'Replace screenshot') : text('添加截图', 'Add screenshot')}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
                const file = event.target.files?.[0]; if (!file) return;
                if (file.size > 4 * 1024 * 1024) { setError(text('截图不能超过 4MB', 'Screenshot must be smaller than 4MB.')); return; }
                setImage(file); setError(''); event.target.value = '';
              }}/></label>
            {image && <span className="feedback-filename">{image.name}<button type="button" aria-label={text('移除截图', 'Remove screenshot')} onClick={() => setImage(null)}><X size={14}/></button></span>}
          </div>
          {error && <p className="feedback-error" role="alert">{error}</p>}
          <div className="feedback-actions"><button type="submit" className="feedback-primary" disabled={busy || content.trim().length < 5}>{busy ? text('正在提交…', 'Sending…') : text('提交反馈', 'Send feedback')}</button></div>
        </form>}
    </DialogContent>
  </Dialog>;
}
