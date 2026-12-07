"use client";

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleHelp, FolderOpen, Heart, LayoutGrid, LibraryBig, Menu, MessageSquare, PanelLeftClose, PanelLeftOpen, Sparkles } from 'lucide-react';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { useLanguage } from '@/components/LanguageProvider';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import NewProject, { NewProjectAction } from '@/components/workbench/NewProject';
import { DocumentationPreview, GithubAction, WorkbenchLanguageToggle } from '@/components/workbench/WorkbenchTopActions';
import ModelSettingsDialog, { ModelSettingsTrigger } from '@/app/settings/ModelSettingsDialog';
import { useWorkbenchSidebar } from './workbench/useWorkbenchSidebar';
import '@/app/workspace.css';
import '@/components/feedback/feedback.css';
import {useQuickGuide} from './quick-guide/useQuickGuide';
import './quick-guide/quick-guide.css';

const FeedbackDialog = dynamic(() => import('./feedback/FeedbackDialog'), { ssr: false });
const QuickGuideDialog = dynamic(() => import('./quick-guide/QuickGuideDialog'), { ssr: false });

export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const en = locale === 'en';
  const { collapsed, toggle } = useWorkbenchSidebar(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackEnabled, setFeedbackEnabled] = useState(false);
  const guide=useQuickGuide(!settingsOpen&&!mobileOpen&&!feedbackOpen);
  const guideLabel=en?'Quick guide':'快速了解';
  const guideTrigger=(mobile=false)=><button type="button" className={mobile?'workbench-icon quick-guide-mobile':'quick-guide-trigger'}
    aria-label={guideLabel} title={guideLabel} onClick={()=>guide.show('guide')}><CircleHelp size={19} aria-hidden="true"/></button>;
  const supportLabel=en?'Support':'赞赏';
  const supportTrigger=(mobile=false)=><button type="button" className={mobile?'workbench-icon quick-guide-mobile':'quick-guide-trigger'}
    aria-label={supportLabel} title={supportLabel} onClick={()=>guide.show('support')}><Heart size={19} aria-hidden="true"/></button>;
  useEffect(() => {
    if (pathname !== '/') return;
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
  ];
  const navLink = ({ href, label, icon: Icon }: typeof links[number]) =>
    <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} title={label}
      onClick={() => setMobileOpen(false)}><Icon aria-hidden="true" size={18}/><span>{label}</span></Link>;
  const brand = (size = 29) => <Link href="/" className="workbench-brand" onClick={() => setMobileOpen(false)} aria-label="V-excalibur">
    <Logo size={size}/><span>V-excalibur</span>
  </Link>;
  const navigation = () => <nav className="workbench-primary" aria-label={en ? 'Workspace navigation' : '工作台导航'}>
    {links.map(navLink)}
  </nav>;
  return <NewProject><ModelSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen}>
    <div className={`workbench-shell workspace-app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <div className="workbench-rail">
        <aside className="workbench-sidebar" id="workbench-sidebar">
          <header>{brand(37)}</header>
          <NewProjectAction className="workbench-rail-create"/>
          {navigation()}
          <footer><div className="workbench-help-actions">{pathname === '/' && feedbackEnabled && <button type="button" className="quick-guide-trigger" aria-label={en?'Feedback':'反馈'} title={en ? 'Feedback' : '反馈'} onClick={() => setFeedbackOpen(true)}><MessageSquare size={19}/></button>}{guideTrigger()}{supportTrigger()}</div><ModelSettingsTrigger/></footer>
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
            <DocumentationPreview/>
          </div>
          <div className="workbench-top-actions">
            {pathname === '/' && feedbackEnabled && <button className="workbench-icon feedback-mobile-trigger" aria-label={en ? 'Feedback' : '反馈'} onClick={() => setFeedbackOpen(true)}><MessageSquare size={18}/></button>}
            {guideTrigger(true)}
            {supportTrigger(true)}
            <GithubAction/>
            <WorkbenchLanguageToggle/>
            <ThemeToggle className="workbench-theme-toggle"/>
            <ModelSettingsTrigger className="workbench-mobile-model"/>
          </div>
        </header>
        <main className={`workbench-main${pathname === '/' ? ' is-creation' : ''}`} aria-label={title}>{children}</main>
      </div>
    </div>
    {feedbackOpen && <FeedbackDialog open onOpenChange={setFeedbackOpen} en={en}/>}
    {guide.open && <QuickGuideDialog open initialView={guide.view} onOpenChange={guide.changeOpen} en={en} onFeedback={feedbackEnabled?()=>setFeedbackOpen(true):undefined} onModels={()=>{guide.changeOpen(false);setSettingsOpen(true);}}/>}
  </ModelSettingsDialog></NewProject>;
}
