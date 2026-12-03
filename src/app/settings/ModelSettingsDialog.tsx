"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Tabs } from "@base-ui/react/tabs";
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, LoaderCircle, Save, Settings, SlidersHorizontal, X, XCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/components/LanguageProvider";
import { apiKeyFieldValue } from "./savedApiKey";
import { getLocalModelConfig, saveLocalModelConfig, clearLocalModelKey, modelFetch, getModelSelection, saveModelSelection, saveModelThinkingMode, getModelThinkingMode, hasLocalModel, type ModelThinkingMode, type ModelSelection } from "@/lib/modelConfig";
import ExperienceAllowance from "@/components/ExperienceAllowance";
import { isKnownTextOnlyModel } from "@/lib/modelImageCapability";
import { modelApiStyle } from "@/lib/shared/modelProtocol";
import { MAX_CUSTOM_OUTPUT_TOKENS } from '@/lib/shared/outputTokens';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import DrawingPreferencesPanel from './DrawingPreferencesPanel';
import ModelConnectionCard from './ModelConnectionCard';
import '@/app/workbench.css';
import './model-connection.css';

type LLMProvider = "openai" | "anthropic";
type SettingsTab = 'models' | 'drawing';
const providerEndpoints: Record<LLMProvider, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
};

export function ModelSettingsTrigger({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { locale } = useLanguage();
  const label = locale === 'en' ? 'Workspace settings' : '工作台设置';
  return <DialogTrigger className={compact ? "editor-control grid size-8 place-items-center" : `workbench-button is-outline workbench-model-trigger ${className}`}
    aria-label={label} title={label}>
    <Settings className="workbench-model-key" aria-hidden="true" size={17}/>
    {!compact && <><ChevronRight className="workbench-model-arrow" aria-hidden="true" size={14}/><span>{locale === 'en' ? 'Settings' : '设置'}</span></>}
  </DialogTrigger>;
}

export default function ModelSettingsDialog({ open, onOpenChange, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    {children}
    <DialogContent className="workbench-dialog model-settings-dialog" showCloseButton={false}>
      <ModelSettingsPanels/>
    </DialogContent>
  </Dialog>;
}

function ModelSettingsPanels() {
  const { locale } = useLanguage();
  const en = locale === 'en';
  const [selection, setSelection] = useState(getModelSelection);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [localModel, setLocalModel] = useState(getLocalModelConfig);
  const changeThinking=(mode:ModelThinkingMode)=>{
    try { saveModelThinkingMode(localModel,mode);setLocalModel(getLocalModelConfig()); }
    catch(error){const current=getLocalModelConfig();setLocalModel(current);setSelection(getModelSelection(current));toast.error(error instanceof Error?error.message:en?'Could not save thinking mode.':'无法保存思考设置。');}
  };
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{
      if(event.key&&!['autoflow:model','autoflow:modelSelection'].includes(event.key))return;
      const current=getLocalModelConfig();setLocalModel(current);setSelection(getModelSelection(current));
    };
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  const activate = (next: ModelSelection) => {
    saveModelSelection(next);
    setSelection(next);
  };
  const useShared = (modelId: string) => {
    try {
      activate({ source: 'shared', modelId });
    } catch { toast.error(en ? 'Could not save the model selection.' : '无法保存模型选择。'); }
  };

  const [tab, setTab] = useState<SettingsTab>('models');
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)');
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);


  return <Tabs.Root value={tab} onValueChange={value => {
    if (value === 'models' || value === 'drawing') setTab(value);
  }} orientation={narrow ? 'horizontal' : 'vertical'} className="model-settings-console">
    <aside className="model-settings-rail">
      <DialogTitle>{en ? 'Workspace settings' : '工作台设置'}</DialogTitle>
      <Tabs.List aria-label={en ? 'Settings sections' : '设置选项'} className="model-settings-nav">
        <Tabs.Tab value="models"><Settings size={18} aria-hidden="true"/>{en ? 'Models' : '模型'}</Tabs.Tab>
        <Tabs.Tab value="drawing"><SlidersHorizontal size={18} aria-hidden="true"/>{en ? 'Drawing preferences' : '绘图偏好'}</Tabs.Tab>
      </Tabs.List>
    </aside>
    <DialogClose type="button" className="model-settings-close" aria-label={en ? 'Close settings' : '关闭设置'}>
      <X size={20} aria-hidden="true"/>
    </DialogClose>
    <Tabs.Panel value="models" className="model-settings-panel" keepMounted>
      {connectionOpen ? <ModelSettingsForm active={selection.source === 'custom'} onBack={() => setConnectionOpen(false)}
        onUse={() => { activate({ source: 'custom' }); setLocalModel(getLocalModelConfig()); setConnectionOpen(false); }}
        onClear={() => { setLocalModel(getLocalModelConfig()); if (selection.source === 'custom') activate({ source: 'shared' }); }}/>
        : <ExperienceAllowance selection={selection} onUse={useShared} connection={
          <ModelConnectionCard model={localModel} active={selection.source==='custom'} en={en}
            onEdit={()=>setConnectionOpen(true)} onThinkingChange={changeThinking}/>
        }/>}
    </Tabs.Panel>
    <Tabs.Panel value="drawing" className="model-settings-panel" keepMounted>
      <DrawingPreferencesPanel en={en}/>
    </Tabs.Panel>
  </Tabs.Root>;
}

function ModelSettingsForm({ active, onUse, onClear, onBack }: { active: boolean; onUse: () => void; onClear: () => void; onBack: () => void }) {
  const { t, locale } = useLanguage();
  const [config, setConfig] = useState({ provider: "openai" as LLMProvider, baseUrl: "", modelId: "", apiKey: "", outputLimit: "" });
  const changeConnection=(patch:Partial<typeof config>)=>{
    const next={...config,...patch};
    setConfig(next);
    setTestResult(null);
  };
  const [savedKey, setSavedKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const keyRevisionRef = useRef(0);
  const testRequest = useRef<AbortController>(null);
  const complete = Boolean(config.baseUrl.trim() && config.modelId.trim() && (editingKey ? config.apiKey.trim() : config.apiKey.trim() || savedKey));
  const outputLimit = config.outputLimit.trim() ? Number(config.outputLimit) : undefined;
  const validOutputLimit = outputLimit === undefined || Number.isSafeInteger(outputLimit) && outputLimit > 0 && outputLimit <= MAX_CUSTOM_OUTPUT_TOKENS;

  useEffect(() => {
    void loadConfig();
    return () => testRequest.current?.abort();
  }, []);

  const loadConfig = async () => {
    try {
      const local = getLocalModelConfig();
      setSavedKey(Boolean(local.apiKey));
      setShowKey(false);
      setEditingKey(false);
      setConfig({
        provider: modelApiStyle(local),
        baseUrl: local.baseUrl,
        modelId: local.modelId,
        apiKey: "",
        outputLimit: local.maxOutputTokens === undefined ? "" : String(local.maxOutputTokens),
      });
    } catch (error) { toast.error(error instanceof Error ? error.message : "读取配置失败"); } finally { setLoading(false); }
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const apiKey = editingKey ? config.apiKey.trim() : config.apiKey.trim() || getLocalModelConfig().apiKey;
      const next = { baseUrl:config.baseUrl.trim(), modelId:config.modelId.trim(), apiKey, apiStyle:config.provider, maxOutputTokens:outputLimit,
        thinkingMode:getModelThinkingMode({baseUrl:config.baseUrl.trim(),modelId:config.modelId.trim(),apiStyle:config.provider}) };
      if (!hasLocalModel(next)) return;
      saveLocalModelConfig(next);
      onUse();
      setSavedKey(true);
      keyRevisionRef.current += 1;
      setEditingKey(false);
      if (!apiKey.trim()) setShowKey(false);
      toast.success(locale === 'en' ? "Model saved and activated" : "已保存并使用此模型");
    } catch (error) { toast.error(error instanceof Error ? error.message : "保存配置失败"); } finally { setSaving(false); }
  };

  const toggleKeyVisibility = async () => {
    if (showKey) {
      setShowKey(false);
      return;
    }
    if (config.apiKey) {
      setShowKey(true);
      return;
    }
    if (!savedKey) {
      toast.error(t("settings.systemKeyHidden"));
      return;
    }

    setRevealing(true);
    const revision = keyRevisionRef.current;
    try {
      const result = {data:{apiKey:getLocalModelConfig().apiKey}};
      if (revision !== keyRevisionRef.current) return;
      setConfig((value) => ({ ...value, apiKey: result.data.apiKey }));
      setShowKey(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法读取已保存的密钥");
    } finally {
      setRevealing(false);
    }
  };

  const testConfig = async () => {
    const controller = new AbortController();
    testRequest.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const response = await modelFetch("/api/config/llm/test", { method:"POST", signal: controller.signal, headers:{"Content-Type":"application/json"}, body:JSON.stringify({baseUrl:config.baseUrl,modelId:config.modelId}) },
        {baseUrl:config.baseUrl,modelId:config.modelId,apiKey:config.apiKey.trim()||getLocalModelConfig().apiKey,apiStyle:config.provider,maxOutputTokens:outputLimit});
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "模型连接测试失败");
      const elapsedSeconds = (Number(result.data?.elapsedMs || 0) / 1000).toFixed(1);
      const message = t("settings.testSuccess")
        .replace("{model}", String(result.data?.modelId || config.modelId))
        .replace("{time}", elapsedSeconds);
      setTestResult({ success: true, message });
    } catch (error) {
      if (!controller.signal.aborted) setTestResult({ success: false, message: error instanceof Error ? error.message : "模型连接测试失败" });
    } finally {
      if (!controller.signal.aborted) setTesting(false);
    }
  };

  return <>
    <header className="model-settings-panel-header">
      <button type="button" className="model-connection-back" onClick={onBack} aria-label={locale === 'en' ? 'Back to models' : '返回模型列表'}><ChevronLeft size={20}/></button>
      <h2>{locale === 'en' ? 'API connection' : 'API 连接'}</h2>
      {active && <span className="shared-model-tag is-active">{locale === 'en' ? 'In use' : '使用中'}</span>}
    </header>
    <div className="model-settings-body">
      {loading ? (
        <div className="model-settings-loading" role="status"><LoaderCircle size={17} className="animate-spin" aria-hidden="true"/>{t("common.loading")}</div>
      ) : (
        <div className="model-connection-fields">
          <Field label={t("settings.provider")}>
            <ChoiceSelect label={t('settings.provider')} placeholder={t('settings.provider')}
              options={[{ value: 'openai', label: t('settings.openai') }, { value: 'anthropic', label: t('settings.anthropic') }]}
              value={config.provider}
              onChange={(value) => {
                const provider = value as LLMProvider;
                changeConnection({provider,baseUrl:providerEndpoints[provider]});
              }}
              className="setting-input"
            />
          </Field>
          <Field label={t("settings.modelName")} htmlFor="model-name">
            <input id="model-name" value={config.modelId} onChange={event=>changeConnection({modelId:event.target.value})} placeholder={config.provider === "anthropic" ? "claude-sonnet-4-5" : "gpt-4o-mini"} className="setting-input" />
            {isKnownTextOnlyModel(config.modelId) && <span role="status" className="block text-xs leading-5 text-amber-700">
              {locale === "en" ? "This model supports text only. Choose a vision model to redraw an uploaded image." : "此模型仅支持文本；如需识别并重绘上传的图片，请选择支持图片输入的模型。"}
            </span>}
          </Field>
          <Field label="API URL" htmlFor="model-url">
            <input id="model-url" value={config.baseUrl} onChange={event=>changeConnection({baseUrl:event.target.value})} placeholder={providerEndpoints[config.provider]} className="setting-input" />
          </Field>
          <Field label={t("settings.apiKey")} htmlFor="model-key">
            <div className="relative">
              <input
                id="model-key"
                type={showKey ? "text" : "password"}
                value={apiKeyFieldValue(config.apiKey, savedKey, editingKey)}
                disabled={saving || testing}
                autoComplete="off"
                spellCheck={false}
                onFocus={(event) => { if (savedKey && !config.apiKey) event.target.select(); }}
                onChange={(event) => {
                  keyRevisionRef.current += 1;
                  setEditingKey(true);
                  setConfig((current) => ({ ...current, apiKey: event.target.value.replace(/•/g, "") }));
                  setTestResult(null);
                }}
                onBlur={() => { if (!config.apiKey) setEditingKey(false); }}
                placeholder={savedKey ? "••••••••" : "sk-..."}
                className="setting-input pr-10"
              />
              <button
                type="button"
                onClick={() => void toggleKeyVisibility()}
                disabled={revealing || saving || (!config.apiKey && (editingKey || !savedKey))}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/10"
                aria-label={showKey ? t("settings.hideKey") : t("settings.revealKey")}
              >
                {revealing ? <LoaderCircle className="size-4 animate-spin" /> : showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
          <Field label={locale === 'en' ? 'Output limit (optional)' : '输出上限（可选）'} htmlFor="model-output-limit">
            <input id="model-output-limit" type="number" inputMode="numeric" min={1} max={MAX_CUSTOM_OUTPUT_TOKENS} step={1}
              value={config.outputLimit} placeholder={locale === 'en' ? 'Use default' : '留空使用默认值'}
              onChange={event => { setConfig(current => ({ ...current, outputLimit: event.target.value })); setTestResult(null); }}
              aria-invalid={!validOutputLimit} aria-describedby={!validOutputLimit ? 'model-output-limit-error' : undefined}
              className="setting-input" />
            {!validOutputLimit && <span id="model-output-limit-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300">
              {locale === 'en' ? 'Enter a whole number from 1 to 200000.' : '请输入 1 至 200000 的整数。'}
            </span>}
          </Field>
        </div>
      )}
    </div>
    <footer className="model-settings-footer">
      <div className="model-connection-feedback">
        {savedKey && <button type="button" onClick={() => setClearOpen(true)} disabled={saving || testing}
          className="model-key-remove">{locale === "en" ? "Remove saved key" : "清除已保存的密钥"}</button>}
        <div aria-live="polite">
          {testResult && <span className={`inline-flex items-center gap-1.5 ${testResult.success ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
            {testResult.success ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}{testResult.message}
          </span>}
        </div>
      </div>
      <div className="model-settings-actions">
        <Button variant="outline" onClick={testConfig} disabled={saving || testing || !complete || !validOutputLimit} title={t("settings.testHint")}>
          {testing ? <LoaderCircle className="size-4 animate-spin" /> : <Zap className="size-4" />}{testing ? t("settings.testing") : t("settings.test")}
        </Button>
        <Button onClick={saveConfig} disabled={saving || testing || !complete || !validOutputLimit} className="model-save-button">
          {saving ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}{locale === 'en' ? 'Save and use' : '保存并使用'}
        </Button>
      </div>
    </footer>
    <Dialog open={clearOpen} onOpenChange={setClearOpen}>
      <DialogContent className="workbench-dialog">
        <DialogTitle>{locale === 'en' ? 'Remove the saved API key?' : '清除已保存的密钥？'}</DialogTitle>
        <DialogDescription>{locale === 'en'
          ? 'The key will be removed from this browser. To use this connection again, enter a key.'
          : '密钥将从当前浏览器移除。要继续使用此连接，需要重新填写密钥。'}</DialogDescription>
        <div className="workbench-dialog-actions">
          <button type="button" className="workbench-button" onClick={() => setClearOpen(false)}>{t('common.cancel')}</button>
          <button type="button" className="workbench-button is-primary" onClick={() => {
            clearLocalModelKey(); onClear(); setConfig(v => ({...v,apiKey:""})); setSavedKey(false); setShowKey(false); setEditingKey(false);
            setTestResult(null); setClearOpen(false); toast.success(locale === 'en' ? 'Saved key removed' : '已清除本地密钥');
          }}>{locale === 'en' ? 'Remove key' : '确认清除'}</button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return <div className="model-connection-field">
    {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
    <div className="model-field-control">{children}</div>
  </div>;
}
