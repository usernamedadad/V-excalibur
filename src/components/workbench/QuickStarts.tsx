"use client";

import { useId, useState, type CSSProperties } from 'react';
import { Dialog,DialogContent,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import Link from 'next/link';
import { ArrowUpRight, Pencil } from 'lucide-react';
import type { EditorMode } from '@/lib/shared/types';
import { workbenchTemplates, templateGroups } from './templates';
import { featuredExamples, type ComposerExample } from './featuredExamples';
import ExampleMedia from '@/components/ExampleMedia';

const homeGroups = templateGroups.filter(group => group.id !== 'data').map(group => group.id === 'process'
  ? { ...group, zh: '流程与结构', en: 'Flows and structures' } : group);
type HomeGroup = typeof homeGroups[number]['id'];
const flowsAndStructures = ['registration-login-flow', 'review-process', 'library-model', 'library-er'].map(id => workbenchTemplates.find(item => item.id === id)!);

export default function QuickStarts({ en, mode, disabled, onChoose, onEdit, opening, hasDraft }: {
  hasDraft:boolean; onEdit: (id: string) => void; opening?: string;
  en: boolean; mode: EditorMode; disabled: boolean; onChoose: (example: ComposerExample) => void;
}) {
  const id = useId();
  const [preview,setPreview]=useState<ComposerExample>();
  const lang=en?1:0;
  const [group, setGroup] = useState<HomeGroup>();
  const selected = homeGroups.find(item => item.id === group);
  const title = selected ? (en ? selected.en : selected.zh) : (en ? 'Quick start' : '快速开始');
  const examples = (!group ? featuredExamples : group === 'process' ? flowsAndStructures
    : workbenchTemplates.filter(item => item.group === group)).filter(item=>item.prompt[en?1:0]).slice(0,group && group!=='process'?3:4);

  return <section className="quick-start" aria-labelledby={`${id}-title`}>
    <div className="quick-start-categories" role="group" aria-label={en ? 'Example categories' : '案例分类'}>
        {homeGroups.map(({ id: key, icon: Glyph, en: english, zh }) => <button
          key={key} id={`${id}-${key}`} type="button" data-category={key} aria-pressed={group === key} aria-controls={id}
          onClick={() => setGroup(current => current === key ? undefined : key)}>
          <Glyph aria-hidden="true" size={15}/>{en ? english : zh}
        </button>)}
    </div>
    <div className="quick-start-header">
      <h2 id={`${id}-title`}>{title}</h2>
      <Link href="/templates">{en ? 'Browse templates' : '浏览模板库'}<ArrowUpRight aria-hidden="true" size={14}/></Link>
    </div>
    <div id={id} className="quick-start-gallery" data-featured={!group} aria-label={en ? 'Example previews' : '案例预览'}>
      {examples.map((item, index) => {
        const title = item.title[en ? 1 : 0];
        const engine = item.mode === 'mermaid' ? 'Mermaid' : 'Excalidraw';
        return <div className="quick-start-case" key={item.id}
          style={{ '--case-delay': `${index * 36}ms` } as CSSProperties}>
          <button type="button" className="quick-start-prompt"
            aria-label={en ? `Preview: ${title}` : `预览案例：${title}`} disabled={disabled}
            onClick={() => setPreview(item)}>
            <span className="quick-start-thumb"><ExampleMedia preview={item.preview} animation={item.animation} alt={title}/></span>
            <span className="quick-start-name"><strong title={title}>{title}</strong>
              {group && item.mode !== mode && <small>{engine}</small>}
              {!item.nativeFile && <ArrowUpRight aria-hidden="true" size={14}/>}
            </span>
          </button>
          {item.nativeFile && <button type="button" className="quick-start-edit" disabled={disabled}
            aria-label={en ? `Edit a copy of ${title}` : `编辑副本：${title}`} onClick={() => onEdit(item.id)}>
            <Pencil size={12} aria-hidden="true"/>
            {opening === item.id ? (en ? 'Opening…' : '打开中…') : (en ? 'Edit' : '编辑')}
          </button>}
        </div>;
      })}
    </div>
    <Dialog open={!!preview} onOpenChange={value=>{if(!value)setPreview(undefined);}}>
      {preview&&<DialogContent className="workbench-dialog case-preview">
        <DialogTitle>{preview.title[lang]}</DialogTitle>
        <ExampleMedia preview={preview.preview} animation={preview.animation} alt={preview.title[lang]}/>
        <DialogDescription>{preview.prompt[lang]}</DialogDescription>
        <div className="case-actions">
          {preview.nativeFile&&<button className="workbench-button is-outline" disabled={disabled} onClick={()=>{setPreview(undefined);onEdit(preview.id);}}>
            <Pencil size={15}/>{en?'Edit a copy':'编辑副本'}
          </button>}
          <button className="workbench-button is-primary" disabled={disabled} onClick={()=>{setPreview(undefined);onChoose(preview);}}>
            {hasDraft?(en?'Replace draft':'替换当前草稿'):(en?'Use prompt':'使用提示词')}<ArrowUpRight size={15}/>
          </button>
        </div>
      </DialogContent>}
    </Dialog>
  </section>;
}
