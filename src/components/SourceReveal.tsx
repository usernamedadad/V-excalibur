'use client';
import type { ReactNode } from 'react';
import './SourceReveal.css';

/** Keep intrinsic content height so opening and closing can both interpolate. */
export default function SourceReveal({ open, children }: { open: boolean; children: ReactNode }) {
  return <div className="source-reveal" data-open={open} aria-hidden={!open} inert={!open}>
    <div className="source-reveal-content">{children}</div>
  </div>;
}
