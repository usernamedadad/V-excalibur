"use client";

import type { ModelThinkingMode } from '@/lib/modelConfig';

export default function ModelThinkingControl({ mode, enabled, en, explanation, name, onChange }: {
  mode: ModelThinkingMode; enabled: boolean; en: boolean; explanation?: string; name?: string;
  onChange: (mode: ModelThinkingMode) => void;
}) {
  const label = en ? 'Thinking mode' : '思考模式';
  return <div className="model-thinking-control" role="group" aria-label={name ? `${name} ${label}` : label}
    aria-disabled={!enabled} aria-description={!enabled ? explanation : undefined} title={enabled ? label : explanation}>
    <span className="model-thinking-label">{en ? 'Thinking' : '思考模式'}</span>
    <div className="model-thinking-pill">
      <button type="button" disabled={!enabled} aria-pressed={mode === 'default'} aria-label={en ? 'Use model default thinking' : '跟随模型默认'}
        title={en ? 'Follow the model’s default behavior' : '跟随模型默认行为'}
        onClick={() => onChange('default')}>{en ? 'Default' : '默认'}</button>
      <button type="button" disabled={!enabled} aria-pressed={mode === 'on'} aria-label={en ? 'Turn thinking on' : '开启思考'}
        onClick={() => onChange('on')}>{en ? 'On' : '开启'}</button>
      <button type="button" disabled={!enabled} aria-pressed={mode === 'none'} aria-label={en ? 'Turn thinking off' : '关闭思考'}
        onClick={() => onChange('none')}>{en ? 'Off' : '关闭'}</button>
    </div>
  </div>;
}
