"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type Sidebar = 'expanded' | 'manual' | 'scroll';
const manualKey = 'vex.sidebar';
const scrollKey = 'vex.sidebar.scroll';
const collapseAt = 128;
const expandAt = 16;

function storedSidebar(): Sidebar {
  try {
    if (localStorage.getItem(manualKey) === 'collapsed') return 'manual';
    if (sessionStorage.getItem(scrollKey) === 'collapsed') return 'scroll';
  } catch { /* Storage can be unavailable in private contexts. */ }
  return 'expanded';
}

function persistSidebar(state: Sidebar) {
  try {
    if (state === 'manual') localStorage.setItem(manualKey, 'collapsed');
    else localStorage.removeItem(manualKey);
    if (state === 'scroll') sessionStorage.setItem(scrollKey, 'collapsed');
    else sessionStorage.removeItem(scrollKey);
  } catch { /* The current page can still update its sidebar. */ }
}

export function useWorkbenchSidebar(pathname: string) {
  const [state, setState] = useState<Sidebar>('expanded');
  const current = useRef<Sidebar>('expanded');
  const update = useCallback((next: Sidebar) => {
    current.current = next;
    if (next === 'expanded') delete document.documentElement.dataset.workbenchSidebar;
    else document.documentElement.dataset.workbenchSidebar = 'collapsed';
    setState(next);
  }, []);

  useLayoutEffect(() => { update(storedSidebar()); }, [update]);

  useEffect(() => {
    if (pathname === '/') return;

    const desktop = window.matchMedia('(min-width: 761px)');
    let previousY = window.scrollY;
    let scrolledHere = false;
    const onScroll = () => {
      const y = window.scrollY;
      const movedDown = y > previousY;
      previousY = y;
      if (!desktop.matches || current.current === 'manual') return;
      if (movedDown && y >= collapseAt) {
        scrolledHere = true;
        if (current.current === 'scroll') return;
        persistSidebar('scroll');
        update('scroll');
      } else if (scrolledHere && y <= expandAt && current.current === 'scroll') {
        scrolledHere = false;
        persistSidebar('expanded');
        update('expanded');
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname, update]);

  const toggle = () => {
    const next = current.current === 'expanded' ? 'manual' : 'expanded';
    persistSidebar(next);
    update(next);
  };

  return { collapsed: state !== 'expanded', toggle };
}
