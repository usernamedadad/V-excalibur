"use client";

import { useId, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { EditorMode } from '@/lib/shared/types';
import { drawingTemplates, templateGroups } from './templates';
import { featuredExamples, type ComposerExample } from './featuredExamples';
import ExampleMedia from '@/components/ExampleMedia';

const homeGroups = templateGroups.filter(group => group.id !== 'data').map(group => group.id === 'process'
  ? { ...group, zh: '流程与结构', en: 'Flows and structures' } : group);
type HomeGroup = typeof homeGroups[number]['id'];
const flowsAndStructures = ['review-process', 'folder-tree', 'library-er'].map(id => drawingTemplates.find(item => item.id === id)!);

export default function QuickStarts({ en, mode, disabled, onChoose }: {
  en: boolean; mode: EditorMode; disabled: boolean; onChoose: (example: ComposerExample) => void;
}) {
  const id = useId();
  const [group, setGroup] = useState<HomeGroup>();
  const selected = homeGroups.find(item => item.id === group);
  const title = selected ? (en ? selected.en : selected.zh) : (en ? 'Quick start' : '快速开始');
  const examples = (!group ? featuredExamples : group === 'process' ? flowsAndStructures
    : drawingTemplates.filter(item => item.group === group && !item.archived)).filter(item=>item.prompt[en?1:0]).slice(0,group?3:4);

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
        return <button type="button" key={item.id}
          style={{ '--case-delay': `${index * 36}ms` } as CSSProperties}
          aria-label={en ? `Use example: ${title}` : `使用案例：${title}`} disabled={disabled}
          onClick={() => onChoose(item)}>
          <span className="quick-start-thumb"><ExampleMedia preview={item.preview} animation={item.animation} alt={title}/></span>
          <span className="quick-start-name"><strong title={title}>{title}</strong>
            {group && item.mode !== mode && <small>{engine}</small>}
            <ArrowUpRight aria-hidden="true" size={14}/>
          </span>
        </button>;
      })}
    </div>
  </section>;
}
