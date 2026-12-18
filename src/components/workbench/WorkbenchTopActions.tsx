"use client";

import { Menu } from '@base-ui/react/menu';
import { ArrowUpRight, BookOpen, Cable, ChevronDown, Compass, Github, Globe, LayoutGrid, LibraryBig, Play, type LucideIcon } from 'lucide-react';
import type { Ref } from 'react';
import { guideSections } from '@/app/help/content';
import { useLanguage } from '@/components/LanguageProvider';

export const repositoryUrl = process.env.NEXT_PUBLIC_GITHUB_REPOSITORY_URL?.trim()
  || 'https://github.com/usernamedadad/V-excalibur';

type PreviewItem = { href: string; title: string; icon: LucideIcon };

function PreviewLink({ item, primary = false }: { item: PreviewItem; primary?: boolean }) {
  const { href, title, icon: Icon } = item;
  return <Menu.LinkItem href={href} target="_blank" rel="noopener" closeOnClick
    className={'studio-menu-item workbench-menu-row' + (primary ? ' workbench-preview-all' : '')}>
    <Icon aria-hidden="true" size={16}/><span>{title}</span>
    <ArrowUpRight aria-hidden="true" size={14} className="workbench-menu-arrow"/>
  </Menu.LinkItem>;
}

function WorkbenchPreview({ label, icon: Icon, items, fullPage, triggerRef }: {
  label: string;
  icon: LucideIcon;
  items: PreviewItem[];
  fullPage: PreviewItem;
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  return <Menu.Root modal={false}>
    <Menu.Trigger ref={triggerRef} openOnHover delay={150} closeDelay={160} aria-label={label}
      className="workbench-button workbench-preview-trigger">
      <Icon aria-hidden="true" size={17}/><span>{label}</span>
      <ChevronDown aria-hidden="true" size={13} className="workbench-preview-chevron"/>
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="start" sideOffset={8} collisionPadding={12} className="workbench-menu-positioner">
        <Menu.Popup className="studio-menu workbench-top-menu workbench-preview-menu">
          {items.map(item => <PreviewLink key={item.href} item={item}/>)}
          <Menu.Separator className="studio-menu-separator"/>
          <PreviewLink item={fullPage} primary/>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}

export function DocumentationPreview() {
  const en = useLanguage().locale === 'en';
  const items = guideSections(en)
    .filter(section => ['start', 'prompt', 'editing', 'attachments'].includes(section.id))
    .map(section => ({ href: '/docs#' + section.id, title: section.title, icon: section.icon }));
  return <WorkbenchPreview label={en ? 'Documentation' : '使用文档'} icon={BookOpen} items={items}
    fullPage={{ href: '/docs', title: en ? 'Open full guide' : '打开完整文档', icon: BookOpen }}/>;
}

export function ProductOverviewPreview({ triggerRef }: { triggerRef?: Ref<HTMLButtonElement> }) {
  const en = useLanguage().locale === 'en';
  const items = [
    { href: '/overview#examples', title: en ? 'See drawing examples' : '查看绘图案例', icon: LayoutGrid },
    { href: '/overview#demo', title: en ? 'Watch the product demo' : '观看产品演示', icon: Play },
    { href: '/overview#assets', title: en ? 'Explore drawing assets' : '浏览绘图素材', icon: LibraryBig },
    { href: '/overview#agents', title: en ? 'Draw with a coding agent' : '用代理画图', icon: Cable },
  ];
  return <WorkbenchPreview label={en ? 'Overview' : '产品介绍'} icon={Compass} items={items} triggerRef={triggerRef}
    fullPage={{ href: '/overview', title: en ? 'Open full overview' : '打开完整介绍', icon: Compass }}/>;
}

export function GithubAction() {
  return <a href={repositoryUrl} target="_blank" rel="noopener" aria-label="GitHub" title="GitHub"
    className="workbench-icon workbench-github"><Github aria-hidden="true" size={18}/></a>;
}

export function WorkbenchLanguageToggle() {
  const { locale, setLocale } = useLanguage();
  const target = locale === 'en' ? 'zh-CN' : 'en';
  const label = target === 'en' ? '切换到英文' : 'Switch to Chinese';

  return <button type="button" className="workbench-button workbench-language" aria-label={label} title={label}
    onClick={() => setLocale(target)}>
    <Globe aria-hidden="true" size={17} strokeWidth={1.7}/>
    <span lang={target}>{target === 'en' ? 'EN' : '中'}</span>
  </button>;
}
