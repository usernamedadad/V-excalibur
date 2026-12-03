"use client";
import { Palette } from 'lucide-react';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { SCENE_STYLES, parseSceneStyle, type SceneStyle } from '@/lib/excalidraw/style/profiles';

export default function ExcalidrawStyleSelector({ value, onChange, disabled, en, protectedScene }: {
  value: SceneStyle; onChange: (style: SceneStyle) => void; disabled: boolean; en: boolean; protectedScene?: boolean;
}) {
  const names = en ? ['Original', 'Bold comic', 'Pop sketch', 'Clean lines', 'Modern cards'] : ['默认手绘', '浓彩漫画', '波普手绘', '简洁制图', '现代卡片'];
  return <span title={protectedScene ? (en ? 'Reference-image scenes preserve their original appearance' : '参考图重绘场景保留原始外观') : undefined}>
    <ChoiceSelect value={value === 'sketch' ? '' : value} onChange={next => onChange(parseSceneStyle(next))} disabled={disabled || protectedScene}
      label={en ? 'Canvas style' : '画布风格'} placeholder={value === 'sketch' ? (en ? 'Saved appearance' : '已保存的外观') : names[0]} className="editor-select" appearance="quiet"
      icon={<Palette className="size-3.5"/>} options={SCENE_STYLES.map((style, index) => ({ value: style, label: names[index] }))}/>
  </span>;
}
