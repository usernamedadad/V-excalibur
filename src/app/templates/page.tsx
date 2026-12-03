"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Copy, Download, Maximize2 } from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import { useLanguage } from '@/components/LanguageProvider';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import SearchField from '@/components/ui/SearchField';
import { drawingTemplates, templateGroups, type DrawingTemplate } from '@/components/workbench/templates';
import './templates.css';
import ExampleMedia from '@/components/ExampleMedia';
import EditorModeBadge from '@/components/EditorModeBadge';

export default function TemplatesPage() {
  const { locale } = useLanguage();
  const en = locale === 'en';
  const language = en ? 1 : 0;
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<DrawingTemplate>();
  const visible = useMemo(() => drawingTemplates.filter(item => !item.archived&&(category === 'all' || category === item.group)
    && `${item.title.join(' ')} ${item.mode} ${item.prompt[language]}`.toLowerCase().includes(query.trim().toLowerCase())),
  [category, language, query]);
  const copyPrompt = async (item: DrawingTemplate) => {
    try { await navigator.clipboard.writeText(item.prompt[language]); toast.success(en ? 'Prompt copied' : '已复制提示词'); }
    catch { toast.error(en ? 'Clipboard unavailable. Open the prompt and select the text.' : '剪贴板不可用，请打开提示词后选中文字。'); }
  };

  return <AppShell title={en ? 'Templates' : '模板库'}>
    <div className="page-frame template-library">
      <div className="wb-toolbar template-filters">
        <div role="group" aria-label={en ? 'Categories' : '模板分类'}>
          <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>{en ? 'All' : '全部'}</button>
          {templateGroups.map(group => <button type="button" key={group.id} aria-pressed={category === group.id} onClick={() => setCategory(group.id)}>
            {en ? group.en : group.zh}
          </button>)}
        </div>
        <SearchField label={en ? 'Search templates' : '搜索模板'} value={query} onValueChange={setQuery}/>
      </div>
      {visible.length ? <div className="template-grid">{visible.map(item => <article className="template-card" key={item.id}>
        <button type="button" className="template-card-preview" aria-label={`${en ? 'Preview' : '预览'} ${item.title[language]}`} onClick={() => setSelected(item)}>
          <ExampleMedia preview={item.preview} animation={item.animation} alt={item.title[language]}/>
          <span><Maximize2 size={15}/></span>
        </button>
        <div className="template-card-body">
          <header><h2>{item.title[language]}</h2><EditorModeBadge mode={item.mode} compact/></header>
          <button type="button" className="template-card-prompt" onClick={() => setSelected(item)}>{item.prompt[language] || (en?'View this editable drawing':'查看可编辑图稿')}</button>
          <div className="template-card-actions">
            {item.prompt[language]?<>
              <Link href={`/?template=${item.id}`} className="workbench-button is-primary">{en ? 'Use prompt' : '使用提示词'}<ArrowUpRight size={14}/></Link>
              <button type="button" className="workbench-button is-outline" onClick={() => void copyPrompt(item)}><Copy size={14}/>{en ? 'Copy' : '复制'}</button>
            </>:<a href={item.nativeFile} download className="workbench-button is-primary"><Download size={14}/>{en?'Editable file':'下载图稿'}</a>}
          </div>
        </div>
      </article>)}</div> : <p className="template-empty" role="status">{en ? 'No matching templates' : '没有匹配的模板'}</p>}
    </div>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(undefined); }}>
      {selected && <DialogContent className="workbench-dialog template-detail">
        <DialogTitle>{selected.title[language]}</DialogTitle>
        <ExampleMedia className="template-detail-image" preview={selected.preview} animation={selected.animation} alt={selected.title[language]}/>
        <DialogDescription className="template-detail-prompt">{selected.prompt[language] || (en?'Download the native file to continue editing on the canvas.':'下载原生图稿，在画布中继续编辑。')}</DialogDescription>
        <div className="workbench-dialog-actions">
          {selected.nativeFile&&<a href={selected.nativeFile} download className="workbench-button is-outline">{en?'Editable file':'可编辑文件'}</a>}
          {selected.prompt[language]&&<>
            <button type="button" className="workbench-button is-outline" onClick={() => void copyPrompt(selected)}><Copy size={14}/>{en ? 'Copy prompt' : '复制提示词'}</button>
            <Link href={`/?template=${selected.id}`} className="workbench-button is-primary">{en ? 'Use prompt' : '使用提示词'}<ArrowUpRight size={14}/></Link>
          </>}
        </div>
      </DialogContent>}
    </Dialog>
  </AppShell>;
}
