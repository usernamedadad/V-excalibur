"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleHelp, Heart, Menu, MessageSquare, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Cable, FolderOpen, LayoutGrid, LibraryBig, Sparkles } from '@/components/ui/SketchIcons';
import dynamic from 'next/dynamic';
import { useQuickGuide } from './quick-guide/useQuickGuide';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { useLanguage } from '@/components/LanguageProvider';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import NewProject, { NewProjectAction } from '@/components/workbench/NewProject';
import { DocumentationPreview, GithubAction, ProductOverviewPreview, WorkbenchLanguageToggle } from '@/components/workbench/WorkbenchTopActions';
import ModelSettingsDialog, { ModelSettingsTrigger } from '@/app/settings/ModelSettingsDialog';
import { useWorkbenchSidebar } from './workbench/useWorkbenchSidebar';
import '@/app/workspace.css';
import '@/components/feedback/feedback.css';
import './quick-guide/quick-guide.css';

const FeedbackDialog = dynamic(() => import('./feedback/FeedbackDialog'), { ssr: false });
const QuickGuideDialog = dynamic(() => import('./quick-guide/QuickGuideDialog'), { ssr: false });

export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const pathname = usePathname();
  const overviewTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (window.location.hash !== '#workspace-return') return;
    const frame = requestAnimationFrame(() => overviewTrigger.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  const { t, locale } = useLanguage();
  const en = locale === 'en';
  const { collapsed, toggle } = useWorkbenchSidebar(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackEnabled, setFeedbackEnabled] = useState(false);
  const [guide, setGuide] = useQuickGuide(pathname==='/');
  const openFeedback=()=>{setGuide(null);setFeedbackOpen(true);};
  const guideLabel=en?'Quick guide':'快速了解';
  const guideTrigger=(mobile=false)=><button type="button" className={mobile?'workbench-icon quick-guide-mobile':'quick-guide-trigger'}
    aria-label={guideLabel} title={guideLabel} onClick={()=>setGuide('guide')}><CircleHelp size={19} aria-hidden="true"/></button>;
  const supportLabel=en?'Support':'赞赏';
  const supportTrigger=(mobile=false)=><button type="button" className={mobile?'workbench-icon quick-guide-mobile':'quick-guide-trigger'}
    aria-label={supportLabel} title={supportLabel} onClick={()=>setGuide('support')}><Heart size={19} aria-hidden="true"/></button>;
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/feedback', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null).then(result => setFeedbackEnabled(result?.enabled === true)).catch(() => {});
    return () => controller.abort();
  }, [pathname]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('settings') !== 'model') return;
    url.searchParams.delete('settings');
    window.history.replaceState(window.history.state, '', url);
    setSettingsOpen(true);
  }, [pathname]);
  const links = [
    { href: '/', label: en ? 'Create' : '开始创作', icon: Sparkles },
    { href: '/projects', label: t('nav.projects'), icon: FolderOpen },
    { href: '/templates', label: en ? 'Templates' : '模板库', icon: LayoutGrid },
    { href: '/library', label: en ? 'Asset library' : '素材库', icon: LibraryBig },
    { href: '/mcp', label: en ? 'MCP for agents' : 'MCP 接入', icon: Cable },
  ];
  const navLink = ({ href, label, icon: Icon }: typeof links[number]) =>
    <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} title={label}
      onClick={() => setMobileOpen(false)}><Icon aria-hidden="true" size={18}/><span>{label}</span></Link>;
  const brand = (size = 29) => <Link href="/" className="workbench-brand" onClick={() => setMobileOpen(false)} aria-label="V-Excalibur">
    <Logo size={size}/><span>V-Excalibur</span>
  </Link>;
  const navigation = () => <nav className="workbench-primary" aria-label={en ? 'Workspace navigation' : '工作台导航'}>
    {links.map(navLink)}
  </nav>;
  return <NewProject><ModelSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen}>
    <div className={`workbench-shell workspace-app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <div className="workbench-rail">
        <aside className="workbench-sidebar" id="workbench-sidebar">
          <header>{brand(45)}</header>
          <NewProjectAction className="workbench-rail-create"/>
          {navigation()}
          <footer><div className="workbench-help-actions">{feedbackEnabled && <button type="button" className="quick-guide-trigger" aria-label={en?'Feedback':'反馈'} title={en ? 'Feedback' : '反馈'} onClick={openFeedback}><MessageSquare size={19}/></button>}{guideTrigger()}{supportTrigger()}</div><ModelSettingsTrigger/></footer>
        </aside>
      </div>
      <div className="workbench-surface">
        <header className="workbench-topbar">
          <div className="workbench-top-leading">
            <button type="button" onClick={toggle} aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
              title={collapsed ? t('nav.expand') : t('nav.collapse')} aria-expanded={!collapsed}
              aria-controls="workbench-sidebar" className="workbench-icon workbench-rail-toggle">
              {collapsed ? <PanelLeftOpen size={19} aria-hidden="true"/> : <PanelLeftClose size={19} aria-hidden="true"/>}
            </button>
            <div className="workbench-mobile-brand">
              <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
                <DialogTrigger className="workbench-icon" aria-label={t('nav.open')}><Menu size={20}/></DialogTrigger>
                <DialogContent className="workbench-drawer">
                  <DialogTitle className="sr-only">{en ? 'Workspace navigation' : '工作台导航'}</DialogTitle>
                  {brand()}<NewProjectAction className="workbench-rail-create" onClick={() => setMobileOpen(false)}/>{navigation()}
                </DialogContent>
              </Dialog>
              {brand()}
            </div>
            <ProductOverviewPreview triggerRef={overviewTrigger}/>
            <DocumentationPreview/>
          </div>
          <div className="workbench-top-actions">
            {feedbackEnabled && <button className="workbench-icon feedback-mobile-trigger" aria-label={en ? 'Feedback' : '反馈'} onClick={openFeedback}><MessageSquare size={18}/></button>}
            {guideTrigger(true)}
            {supportTrigger(true)}
            <GithubAction/>
            <ThemeToggle className="workbench-theme-toggle"/>
            <WorkbenchLanguageToggle/>
            <ModelSettingsTrigger className="workbench-mobile-model"/>
          </div>
        </header>
        <main id="workspace-return" className={`workbench-main${pathname === '/' ? ' is-creation' : ''}`} aria-label={title}>
          {['/projects','/templates','/library'].includes(pathname) && <header className="section-intro">
            <h1>{title}</h1>
            <p>{pathname==='/projects'?(en?'Saved in this browser. Back up your work before switching devices.':'作品保存在此浏览器，换设备前请先备份。'):
              pathname==='/templates'?(en?'Open an editable copy or adapt a prompt.':'打开副本直接编辑，或借用提示词重新创作。'):
              (en?'Find an icon or component, or select assets to download as a pack.':'搜索图标和组件，也可以多选并下载素材包。')}</p>
          </header>}
          {children}</main>
      </div>
    </div>
    {feedbackOpen && <FeedbackDialog open onOpenChange={setFeedbackOpen} en={en}/>}
    {guide && !feedbackOpen && <QuickGuideDialog open initialView={guide} onOpenChange={open => { if (!open) setGuide(null); }} en={en} onFeedback={feedbackEnabled?openFeedback:undefined} onModels={()=>{setGuide(null);setSettingsOpen(true);}}/>}
  </ModelSettingsDialog></NewProject>;
}
