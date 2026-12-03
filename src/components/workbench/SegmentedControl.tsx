"use client";

import type { CSSProperties, ReactNode } from 'react';

export default function SegmentedControl<Value extends string>({ label, value, options, onChange, disabled, className = '' }: {
  label: string; value: Value; options: ReadonlyArray<{ value: Value; label: ReactNode }>;
  onChange: (value: Value) => void; disabled?: boolean; className?: string;
}) {
  const index = options.findIndex(option => option.value === value);
  return <div role="group" aria-label={label} className={`wb-segments ${className}`}
    style={{ '--segment-count': options.length, '--segment-index': Math.max(index, 0) } as CSSProperties}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value}
      onClick={() => onChange(option.value)} disabled={disabled}>{option.label}</button>)}
  </div>;
}
