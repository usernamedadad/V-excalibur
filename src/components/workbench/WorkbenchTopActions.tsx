"use client";

import { Menu } from '@base-ui/react/menu';
import { ArrowUpRight, BookOpen, ChevronDown, Github } from 'lucide-react';
import type { ReactNode } from 'react';
import { guideSections } from '@/app/help/content';
import { useLanguage } from '@/components/LanguageProvider';

const repositoryUrl = process.env.NEXT_PUBLIC_GITHUB_REPOSITORY_URL?.trim()
  || 'https://github.com/search?q=V-excalibur&type=repositories';

function DocsMenu({ children }: { children: ReactNode }) {
  return <Menu.Portal>
    <Menu.Positioner align="start" sideOffset={8} collisionPadding={12} className="workbench-menu-positioner">
      <Menu.Popup className="studio-menu workbench-top-menu workbench-docs-menu">{children}</Menu.Popup>
    </Menu.Positioner>
  </Menu.Portal>;
}

export function DocumentationPreview() {
  const { locale } = useLanguage();
  const en = locale === 'en';
  const label = en ? 'Documentation' : '使用文档';
  const sections = guideSections(en).filter(section => ['start', 'prompt', 'editing', 'attachments'].includes(section.id));

  return <Menu.Root modal={false}>
    <Menu.Trigger openOnHover delay={150} closeDelay={160} aria-label={label}
      className="workbench-button workbench-docs-link">
      <BookOpen aria-hidden="true" size={17}/><span>{label}</span>
      <ChevronDown aria-hidden="true" size={13} className="workbench-docs-chevron"/>
    </Menu.Trigger>
    <DocsMenu>
      {sections.map(({ id, title, icon: Icon }) => <Menu.LinkItem key={id} href={`/docs#${id}`}
        target="_blank" rel="noopener" closeOnClick className="studio-menu-item workbench-menu-row">
        <Icon aria-hidden="true" size={16}/><span>{title}</span>
        <ArrowUpRight aria-hidden="true" size={14} className="workbench-menu-arrow"/>
      </Menu.LinkItem>)}
      <Menu.Separator className="studio-menu-separator"/>
      <Menu.LinkItem href="/docs" target="_blank" rel="noopener" closeOnClick
        className="studio-menu-item workbench-menu-row workbench-docs-all">
        <BookOpen aria-hidden="true" size={16}/><span>{en ? 'Open full guide' : '打开完整文档'}</span>
        <ArrowUpRight aria-hidden="true" size={14} className="workbench-menu-arrow"/>
      </Menu.LinkItem>
    </DocsMenu>
  </Menu.Root>;
}

export function GithubAction() {
  return <a href={repositoryUrl} target="_blank" rel="noopener" aria-label="GitHub" title="GitHub"
    className="workbench-icon workbench-github"><Github aria-hidden="true" size={18}/></a>;
}

export function WorkbenchLanguageToggle() {
  const { locale, setLocale } = useLanguage();
  const en = locale === 'en';
  const label = en ? 'Switch to Chinese' : '切换到英文';
  return <button type="button" className="workbench-button workbench-language"
    aria-label={label} title={label} onClick={() => setLocale(en ? 'zh-CN' : 'en')}>
    <span className="workbench-language-name" lang={en ? 'zh-CN' : 'en'}>{en ? '中文' : 'English'}</span>
    <span className="workbench-language-short" aria-hidden="true">{en ? '中' : 'EN'}</span>
  </button>;
}
