"use client";
import { useEffect, useState } from 'react';
import { Bookmark, Check, ChevronLeft, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { useLanguage } from '../LanguageProvider';
import { builtinInstructions, INSTRUCTION_LIMIT, SAVED_INSTRUCTIONS_KEY, type SavedInstruction } from '@/lib/savedInstructions';
import { useInstructionStore } from '@/lib/stores/instructionStore';
import type { EditorMode } from '@/lib/shared/types';
import './instructions.css';

type Props = { scope: string; mode: EditorMode; disabled?: boolean };
const inspectInstruction = 'vex:inspect-instruction';
export default function InstructionPicker({ scope, mode, disabled }: Props) {
  const { locale } = useLanguage(), en = locale === 'en';
  const saved = useInstructionStore(state => state.saved);
  const selected = useInstructionStore(state => state.selections[scope]);
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<SavedInstruction>();
  const [error, setError] = useState(''), [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { useInstructionStore.getState().load(); }, []);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === SAVED_INSTRUCTIONS_KEY || event.key === null) useInstructionStore.getState().refresh(); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useEffect(() => {
    const inspect = (event: Event) => {
      if (disabled || (event as CustomEvent).detail !== scope) return;
      const item = useInstructionStore.getState().selections[scope];
      if (item) { setDraft({ ...item }); setOpen(true); setError(''); setDeleting(false); }
    };
    window.addEventListener(inspectInstruction, inspect);
    return () => window.removeEventListener(inspectInstruction, inspect);
  }, [scope, disabled]);
  useEffect(() => {
    if (selected?.mode && selected.mode !== mode) useInstructionStore.getState().choose(scope);
  }, [mode, scope, selected]);
  const edit = (item: SavedInstruction) => { setDraft({ ...item }); setError(''); setDeleting(false); };
  const select = (item: SavedInstruction) => {
    if (disabled || item.mode && item.mode !== mode || !item.text.trim() || !item.name.trim()) return;
    useInstructionStore.getState().choose(scope, item); setOpen(false);
  };
  const persist = async () => {
    if (!draft) return;
    try {
      setSaving(true);
      await useInstructionStore.getState().save({ ...draft, id: draft.id.startsWith('builtin:') ? `user:${crypto.randomUUID()}` : draft.id });
      setDraft(undefined); setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : (en ? 'Could not save.' : '保存失败。')); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!draft) return;
    try { setSaving(true); await useInstructionStore.getState().remove(draft.id); setDraft(undefined); setDeleting(false); }
    catch { setError(en ? 'Could not delete.' : '删除失败。'); }
    finally { setSaving(false); }
  };
  const row = (item: SavedInstruction) => {
    const unavailable = Boolean(item.mode && item.mode !== mode);
    return <div className="instruction-row" key={item.id}>
      <button type="button" className="instruction-choice" disabled={disabled || unavailable} onClick={() => select(item)}
        aria-label={`${en ? 'Use' : '使用'} ${item.name}`} title={unavailable ? 'Excalidraw' : undefined}>
        <span className="instruction-symbol"><Bookmark size={18}/></span>
        <span className="instruction-copy"><span className="instruction-name">{item.name}{item.mode && <small>{item.mode === 'excalidraw' ? 'Excalidraw' : 'Mermaid'}</small>}</span>
          {item.description && <span className="instruction-description">{item.description}</span>}</span>
        {selected?.id === item.id && <Check size={16} className="instruction-check"/>}
      </button>
      <Button type="button" variant="ghost" size="icon" aria-label={`${en ? 'View or edit' : '查看或编辑'} ${item.name}`} onClick={() => edit(item)}><Pencil size={15}/></Button>
    </div>;
  };
  return <>
    <button type="button" className="attachment-tool composer-icon-tool" aria-label={en ? 'Saved instructions' : '常用指令'}
      title={en ? 'Saved instructions' : '常用指令'} disabled={disabled} onClick={() => { setOpen(true); setDraft(undefined); setError(''); }}><Bookmark size={18}/></button>
    <Dialog open={open} onOpenChange={value => { if (!saving) setOpen(value); }}>
      <DialogContent className="instruction-dialog">
        <header className="instruction-header">
          {draft && <Button type="button" disabled={saving} variant="ghost" size="icon" aria-label={en ? 'Back to instructions' : '返回指令列表'} onClick={() => setDraft(undefined)}><ChevronLeft size={18}/></Button>}
          <div><DialogTitle>{draft ? (en ? 'Drawing instruction' : '绘图指令') : (en ? 'Saved instructions' : '常用指令')}</DialogTitle>
            <DialogDescription>{draft ? (en ? 'Use once, or save for later.' : '用于本次生成，也可以保存后复用。')
              : (en ? 'Choose an instruction for your next drawing.' : '按需要选择一条，用于接下来这次生成。')}</DialogDescription></div>
          {!draft && <Button type="button" variant="outline" size="xs" onClick={() => edit({ id: `user:${crypto.randomUUID()}`, name: '', description: '', text: '' })}><Plus size={15}/>{en ? 'New' : '新增'}</Button>}
        </header>
        {draft ? <fieldset className="instruction-editor" disabled={saving}>
          <label>{en ? 'Name' : '名称'}<input aria-label={en ? 'Name' : '名称'} value={draft.name} maxLength={80} onChange={event => setDraft({ ...draft, name: event.target.value })}/></label>
          <label>{en ? 'Short description (optional)' : '简短介绍（可选）'}<input aria-label={en ? 'Short description (optional)' : '简短介绍（可选）'} value={draft.description} maxLength={200} onChange={event => setDraft({ ...draft, description: event.target.value })}/></label>
          <label>{en ? 'Instruction' : '指令内容'}<textarea aria-label={en ? 'Instruction' : '指令内容'} value={draft.text} maxLength={INSTRUCTION_LIMIT} rows={8} onChange={event => setDraft({ ...draft, text: event.target.value })}/></label>
          {error && <p role="alert" className="instruction-error">{error}</p>}
          {deleting && <div className="instruction-delete-confirm"><span>{en ? 'Delete this saved instruction?' : '删除这条指令？此操作无法撤销。'}</span>
            <Button type="button" variant="ghost" size="xs" onClick={() => setDeleting(false)}>{en ? 'Cancel' : '取消'}</Button>
            <Button type="button" variant="destructive" size="xs" onClick={remove}>{en ? 'Delete' : '删除'}</Button></div>}
          <footer className="instruction-actions">
            {!draft.id.startsWith('builtin:') && saved.some(item => item.id === draft.id) && <Button type="button" variant="ghost" size="icon" aria-label={en ? 'Delete instruction' : '删除指令'} onClick={() => setDeleting(true)}><Trash2 size={16}/></Button>}
            <Button type="button" variant="outline" onClick={persist}>{draft.id.startsWith('builtin:') ? (en ? 'Save a copy' : '另存为我的指令') : (en ? 'Save' : '保存')}</Button>
            <Button type="button" disabled={!draft.name.trim() || !draft.text.trim() || Boolean(draft.mode && draft.mode !== mode)} onClick={() => select(draft)}>{en ? 'Use once' : '用于本次'}</Button>
          </footer>
        </fieldset> : <div className="instruction-list">
          <p className="instruction-section">{en ? 'Built-in' : '内置'}</p>{builtinInstructions(en).map(row)}
          {!!saved.length && <><p className="instruction-section">{en ? 'My instructions' : '我的指令'}</p>{saved.map(row)}</>}
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}

export function InstructionChip({ scope, mode, disabled }: Props) {
  const { locale } = useLanguage();
  const instruction = useInstructionStore(state => state.selections[scope]);
  if (!instruction || instruction.mode && instruction.mode !== mode) return null;
  return <div className="instruction-selected"><button type="button" className="instruction-selected-name" disabled={disabled}
    title={locale === 'en' ? 'View this instruction' : '查看本次指令'} onClick={() => window.dispatchEvent(new CustomEvent(inspectInstruction, { detail: scope }))}><Bookmark size={13}/><span>{instruction.name}</span></button>
    <button type="button" disabled={disabled} aria-label={locale === 'en' ? 'Remove selected instruction' : '移除本次指令'} onClick={() => useInstructionStore.getState().choose(scope)}><X size={13}/></button></div>;
}
