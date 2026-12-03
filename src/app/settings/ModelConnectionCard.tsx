"use client";

import { ChevronRight, KeyRound } from 'lucide-react';
import { canControlModelThinking, hasLocalModel, type LocalModelConfig, type ModelThinkingMode } from '@/lib/modelConfig';
import { thinkingCapability } from '@/lib/shared/thinkingCapabilities';
import ModelThinkingControl from '@/components/ModelThinkingControl';

export default function ModelConnectionCard({ model, active, en, onEdit, onThinkingChange }: {
  model: LocalModelConfig; active: boolean; en: boolean; onEdit: () => void;
  onThinkingChange: (mode: ModelThinkingMode) => void;
}) {
  const controls = hasLocalModel(model) && canControlModelThinking(model);
  const mode = model.thinkingMode ?? 'default';
  const capability = thinkingCapability(model);
  const explanation = !hasLocalModel(model) ? (en ? 'Configure and save a model connection first' : '请先配置并保存模型连接')
    : capability.source === 'known' ? (en ? 'This model does not support switching thinking mode; provider defaults apply' : '此模型不支持切换思考模式，按模型默认行为运行')
      : (en ? 'Thinking controls have not been confirmed for this model and endpoint; provider defaults apply' : '尚未确认此模型与接口支持思考开关，按模型默认行为运行');
  return <div className="model-custom-connection has-thinking-control">
    <button type="button" className="model-custom-connection-open" onClick={onEdit}>
      <KeyRound size={19} aria-hidden="true"/>
      <span className="model-custom-connection-name"><strong>{en ? 'Custom API' : '自定义 API'}</strong>
        <small>{hasLocalModel(model) ? model.modelId : en ? 'Connect your own model' : '连接你自己的模型'}</small></span>
      {active && hasLocalModel(model) && <span className="shared-model-tag is-active">{en ? 'In use' : '使用中'}</span>}
      <ChevronRight className="model-custom-connection-chevron" size={17} aria-hidden="true"/>
    </button>
    <ModelThinkingControl mode={mode} enabled={controls} en={en} explanation={explanation} onChange={onThinkingChange}/>
  </div>;
}
