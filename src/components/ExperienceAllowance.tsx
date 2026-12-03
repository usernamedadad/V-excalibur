"use client";

import { useEffect, useState, type ReactNode } from 'react';
import { Check, LoaderCircle, Server } from 'lucide-react';
import { useLanguage } from '@/components/LanguageProvider';
import type { ModelSelection } from '@/lib/modelConfig';
import type { SharedModelStatus } from '@/lib/shared/experienceModels';
import { getSharedThinkingModes, saveSharedModelThinkingMode, SHARED_THINKING_KEY } from '@/lib/sharedModelThinking';
import type { ModelThinkingMode } from '@/lib/modelConfig';
import ModelThinkingControl from './ModelThinkingControl';
import { toast } from 'sonner';
import Link from 'next/link';

export default function ExperienceAllowance({ selection, onUse, connection }: {
  selection: ModelSelection; onUse: (modelId: string) => void; connection?: ReactNode;
}) {
  const en = useLanguage().locale === 'en';
  const [status, setStatus] = useState<SharedModelStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [candidate, setCandidate] = useState<string>();
  const [thinkingModes, setThinkingModes] = useState(getSharedThinkingModes);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === SHARED_THINKING_KEY) setThinkingModes(getSharedThinkingModes());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const changeThinking = (modelId: string, mode: ModelThinkingMode) => {
    try { saveSharedModelThinkingMode(modelId, mode); setThinkingModes(getSharedThinkingModes()); }
    catch { toast.error(en ? 'Could not save thinking mode.' : '无法保存思考设置。'); }
  };
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/experience', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('unavailable');
        setStatus(await response.json() as SharedModelStatus);
      } catch {
        if (!controller.signal.aborted) setStatus(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void refresh();
    window.addEventListener('autoflow:experience-refresh', refresh);
    return () => { controller.abort(); window.removeEventListener('autoflow:experience-refresh', refresh); };
  }, []);

  const models = status?.models ?? [];
  const defaultModel = models.find(model => model.isDefault);
  const activeId = selection.source === 'shared' ? selection.modelId ?? defaultModel?.id : undefined;
  const chosen = models.find(model => model.id === candidate) ?? models.find(model => model.id === activeId);
  const empty = en ? 'No built-in models are available.' : '暂无可用的内置模型。';
  return <>
    <header className="model-settings-panel-header"><h2>{en ? 'Models' : '模型'}</h2>
      <p className="model-settings-model-note">{en
        ? <>Built-in models have usage and capability limits. For better results, connect your own model. Compare Qwen4-Max examples in the <Link href="/templates">gallery</Link>.</>
        : <>内置模型有用量限制，能力有限，推荐连接自己的模型；也可在<Link href="/templates">图库</Link>参考 Qwen4-Max 案例的效果。</>}</p>
    </header>
    <div className="model-settings-body model-settings-available">
      {connection}
      <h3 className="model-settings-group-title">{en ? 'Built-in models' : '内置模型'}</h3>
      {loading && <p className="model-settings-loading" role="status"><LoaderCircle size={17} className="animate-spin" aria-hidden="true"/>{en ? 'Loading…' : '正在读取…'}</p>}
      {!loading && !models.length && <p className="shared-model-state" role="status">{empty}</p>}
      {!!models.length &&
      <div className="shared-model-list" role="group" aria-label={en ? 'Available models' : '可选模型'}>
        {models.map(model => <div className="shared-model-option" key={model.id}>
          <button type="button" aria-pressed={model.id === chosen?.id}
          className="shared-model-row" onClick={() => setCandidate(model.id)}>
          <Server size={17} aria-hidden="true"/>
          <span className="shared-model-name">{model.label}
            <small>{model.supportsImage ? (en ? 'Text and images' : '文字和图片') : (en ? 'Text only' : '仅文字')}</small>
          </span>
          {model.isDefault && <span className="shared-model-tag">{en ? 'Default' : '默认'}</span>}
          {!model.available && <span className="shared-model-tag">{en ? 'Unavailable' : '暂不可用'}</span>}
          {model.id === activeId && <span className="shared-model-tag is-active">{en ? 'In use' : '使用中'}</span>}
          {model.id === activeId && <Check size={16} aria-hidden="true"/>}
          </button>
          <ModelThinkingControl mode={thinkingModes[model.id] ?? 'default'} enabled={Boolean(model.supportsThinking)} en={en}
            name={model.label} explanation={en ? 'Thinking controls have not been confirmed for this built-in model; provider defaults apply'
              : '尚未确认此内置模型支持思考开关，按模型默认行为运行'}
            onChange={mode => changeThinking(model.id, mode)}/>
        </div>)}
      </div>}
    </div>
    {!!models.length && <footer className="model-settings-footer">
        <p className="shared-model-state" role="status">
          {status?.available ? (en ? `${status.remaining} of ${status.personalDailyLimit} requests left today`
            : `今日剩余 ${status.remaining} / ${status.personalDailyLimit} 次`)
            : (en ? 'Shared allowance is temporarily unavailable.' : '当前共享额度不可用。')}
        </p>
        <button type="button" className="workbench-button is-primary" disabled={!chosen?.available || chosen.id === activeId}
          onClick={() => { if (chosen) onUse(chosen.id); }}>{en ? 'Use this model' : '使用此模型'}</button>
    </footer>}
  </>;
}
