"use client";

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FolderOpen, LayoutGrid, LibraryBig, Menu, PanelLeftClose, PanelLeftOpen, Sparkles } from 'lucide-react';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { useLanguage } from '@/components/LanguageProvider';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import NewProject, { NewProjectAction } from '@/components/workbench/NewProject';
import { DocumentationPreview, GithubAction, WorkbenchLanguageToggle } from '@/components/workbench/WorkbenchTopActions';
import ModelSettingsDialog, { ModelSettingsTrigger } from '@/app/settings/ModelSettingsDialog';
import { useWorkbenchSidebar } from './workbench/useWorkbenchSidebar';
import '@/app/workspace.css';

export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const en = locale === 'en';
  const { collapsed, toggle } = useWorkbenchSidebar(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
          <footer><ModelSettingsTrigger/></footer>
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
            <GithubAction/>
            <WorkbenchLanguageToggle/>
            <ThemeToggle className="workbench-theme-toggle"/>
            <ModelSettingsTrigger className="workbench-mobile-model"/>
          </div>
        </header>
        <main className={`workbench-main${pathname === '/' ? ' is-creation' : ''}`} aria-label={title}>{children}</main>
      </div>
    </div>
  </ModelSettingsDialog></NewProject>;
}
