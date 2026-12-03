"use client";
import { RectangleHorizontal } from 'lucide-react';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { CORNER_OPTIONS, parseRectCorners, type RectCorners } from '@/lib/excalidraw/style/corners';

export default function ExcalidrawCornersSelector({ value, onChange, disabled, en, protectedScene }: {
  value: RectCorners; onChange: (value: RectCorners) => void; disabled: boolean; en: boolean; protectedScene?: boolean;
}) {
  const labels = en ? ['Follow original', 'Rounded', 'Square'] : ['跟随原图', '圆角', '直角'];
  return <span title={protectedScene ? (en ? 'Reference-image scenes preserve their original geometry' : '参考图重绘场景保留原始几何') : undefined}>
    <ChoiceSelect value={value} onChange={next => onChange(parseRectCorners(next))} disabled={disabled || protectedScene}
      label={en ? 'Shape corners' : '框形'} placeholder={labels[0]} className="editor-select" appearance="quiet"
      displayValue={value === 'original' ? (en ? 'Shape' : '框形') : undefined}
      icon={<RectangleHorizontal className="size-3.5"/>} options={CORNER_OPTIONS.map((corner, index) => ({ value: corner, label: labels[index] }))}/>
  </span>;
}
