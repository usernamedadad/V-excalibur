'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useCopyFeedback(value: string) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revision = useRef(0);
  const invalidate = useCallback(() => { revision.current++; clearTimeout(timer.current); }, []);
  const reset = useCallback(() => { invalidate(); setCopied(false); }, [invalidate]);
  useEffect(() => {
    reset();
    return invalidate;
  }, [value, reset, invalidate]);
  const copy = async () => {
    const current = ++revision.current;
    try {
      await navigator.clipboard.writeText(value);
      if (current !== revision.current) return;
      clearTimeout(timer.current); setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 2500);
    } catch { if (current === revision.current) reset(); }
  };
  return { copied, copy, reset };
}
