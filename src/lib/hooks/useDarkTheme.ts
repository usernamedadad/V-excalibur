"use client";

import { useSyncExternalStore } from 'react';

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

const isDark = () => document.documentElement.classList.contains('dark');
const onServer = () => false;

export function useDarkTheme() {
  return useSyncExternalStore(subscribe, isDark, onServer);
}
