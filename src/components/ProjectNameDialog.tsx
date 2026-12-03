"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog';

export default function ProjectNameDialog({ name, disabled, onSave, children }: {
  name: string;
  children?: ReactNode;
  disabled: boolean;
  onSave: (name: string) => Promise<void>;
}) {
  const { locale, t } = useLanguage();
  const en = locale === 'en';
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const [draft, setDraft] = useState(name);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const next = draft.trim();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !next || next === name) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(next);
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return <Dialog open={open} onOpenChange={value => {
    if (saving) return;
    if (value) {
      setDraft(name);
      setFailed(false);
    }
    setOpen(value);
  }}>
    <DialogTrigger disabled={disabled} className={children ? "editor-project-name" : "editor-control p-1"} title={t('editor.rename')} aria-label={children ? `${t('editor.rename')} · ${name}` : t('editor.rename')}>
      {children ?? <Pencil className="size-3" aria-hidden="true"/>}
    </DialogTrigger>
    <DialogContent initialFocus={field} showCloseButton={false}>
      <DialogTitle>{t('editor.rename')}</DialogTitle>
      <form className="editor-dialog-form" onSubmit={submit}>
        <label htmlFor={fieldId}>{en ? 'Project name' : '项目名称'}</label>
        <input ref={field} id={fieldId} value={draft} maxLength={300} disabled={saving}
          onFocus={event => event.target.select()} onChange={event => setDraft(event.target.value)}/>
        {failed && <p role="alert">{en ? 'Could not save the name. Please retry.' : '名称保存失败，请重试。'}</p>}
        <div className="editor-dialog-actions">
          <DialogClose type="button" render={<Button variant="ghost"/>} disabled={saving}>{t('common.cancel')}</DialogClose>
          <Button type="submit" disabled={saving || !next || next === name}>{en ? 'Save name' : '保存名称'}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
