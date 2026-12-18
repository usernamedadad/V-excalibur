"use client";

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { AssetSteps, ChapterLink, FirstDrawing, TaskLinks } from './VisualGuide';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { WorkbenchLanguageToggle } from '@/components/workbench/WorkbenchTopActions';
import { useLanguage } from '@/components/LanguageProvider';
import { guideSections } from '../help/content';
import DocumentWalkthrough from './DocumentWalkthrough';
import ProductTour from './ProductTour';
import DocsIndex from './DocsIndex';
import GuideBlocks from './GuideBlocks';
import PromptWorkshop from './PromptWorkshop';
import { chineseGuide } from './content.zh';
import { englishGuide } from './content.en';
import '../workbench.css';
import './docs.css';

export default function DocumentationPage() {
  const { locale } = useLanguage();
  const en = locale === 'en';
  const sections = guideSections(en);
  const content = en ? englishGuide : chineseGuide;

  return <div className="docs-shell">
    <header className="docs-topbar">
      <div>
        <Link href="/overview" className="docs-brand"><Logo size={25}/>V-Excalibur</Link>
        <div className="docs-top-actions">
          <ThemeToggle/>
          <WorkbenchLanguageToggle/>
          <Link href="/" className="workbench-button is-outline">
            {en ? 'Open workspace' : '打开工作台'}<ArrowUpRight size={14} aria-hidden="true"/>
          </Link>
        </div>
      </div>
    </header>
    <main className="workbench-docs">
      <div className="docs-layout">
        <DocsIndex sections={sections} en={en}/>
        <article className="docs-article">
          <header className="docs-intro">
            <h1>{en ? 'User guide' : '使用指南'}</h1>
            <p>{en?'Pick a starting point, then follow the drawing through to export.':'从第一次起稿到导出分享，选一个你现在要做的任务。'}</p>
            <TaskLinks en={en}/>
          </header>
          {sections.map(section => <section id={section.id} key={section.id}>
            {section.aliases.map(alias => <span id={alias} key={alias} className="docs-alias"/>)}
            <h2>{section.title}</h2>
            {section.id === 'start' && <FirstDrawing en={en}/>}
            {section.id === 'materials' && <AssetSteps en={en}/>}
            {['editing','appearance'].includes(section.id) && <ChapterLink en={en} edit={section.id==='editing'}/>}
            {section.id === 'overview' && <ProductTour en={en}/>}
            {section.id === 'prompt' && <PromptWorkshop en={en}/>}
            {section.id === 'documents' && <DocumentWalkthrough en={en}/>}
            {['overview','start','prompt','documents','materials','editing','appearance'].includes(section.id)
              ? <details className="docs-more">
                  <summary>{en?'Steps and tips':'查看步骤与注意事项'}</summary>
                  <GuideBlocks blocks={content[section.id]} title={section.title}/>
                </details>
              : <GuideBlocks blocks={content[section.id]} title={section.title}/>}
          </section>)}
        </article>
      </div>
    </main>
  </div>;
}
