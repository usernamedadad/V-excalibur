"use client";

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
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
        <Link href="/docs" className="docs-brand"><Logo size={25}/>V-excalibur</Link>
        <div className="docs-top-actions">
          <WorkbenchLanguageToggle/>
          <ThemeToggle/>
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
            <p>{en
              ? 'Choose a canvas, describe the drawing, work with reference material, then edit, export, and back up the result. Read by task, or start with Your first drawing.'
              : '这里说明如何选择画布、描述绘图需求、整理图片与文档，以及编辑、导出和备份结果。可以按任务阅读，第一次使用从「画第一张图」开始。'}</p>
            <nav className="docs-start-links" aria-label={en ? 'Start reading' : '阅读入口'}>
              <a href="#start">{en ? 'First drawing' : '画第一张图'}<ArrowUpRight size={14}/></a>
              <a href="#prompt">{en ? 'Prompt writing' : '提示词写法'}<ArrowUpRight size={14}/></a>
              <a href="#documents">{en ? 'Document layout' : '文档排版'}<ArrowUpRight size={14}/></a>
            </nav>
          </header>
          {sections.map(section => <section id={section.id} key={section.id}>
            {section.aliases.map(alias => <span id={alias} key={alias} className="docs-alias"/>)}
            <h2>{section.title}</h2>
            <GuideBlocks blocks={content[section.id]} title={section.title}/>
            {section.id === 'overview' && <ProductTour en={en}/>}
            {section.id === 'prompt' && <PromptWorkshop en={en}/>}
            {section.id === 'documents' && <DocumentWalkthrough en={en}/>}
          </section>)}
        </article>
      </div>
    </main>
  </div>;
}
