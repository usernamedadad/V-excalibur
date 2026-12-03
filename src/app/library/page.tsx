"use client";
import AppShell from "@/components/AppShell";
import LibraryManager from "@/lib/excalidraw/library/LibraryManager";
import { useLanguage } from '@/components/LanguageProvider';
export default function LibraryPage() {
  const title = useLanguage().t('nav.assets');
  return <AppShell title={title}><div className="page-frame">
    <LibraryManager/>
  </div></AppShell>;
}
