import { experienceFetch } from './experienceClient';
import { z } from 'zod';
import type { ModelProtocolConfig } from './shared/modelProtocol';
import { optionalOutputTokens } from './shared/outputTokens';
import { modelApiStyle } from './shared/modelProtocol';
import { thinkingCapability } from './shared/thinkingCapabilities';
import { currentSharedModelId } from './shared/freeModelPresets';
export type ModelThinkingMode = 'default' | 'on' | 'none';
export interface LocalModelConfig extends ModelProtocolConfig {modelId:string;apiKey:string;maxOutputTokens?:number;thinkingMode?:ModelThinkingMode}
const thinkingModeSchema = z.enum(['default', 'on', 'none']);
const protocolSchema = z.object({apiStyle:z.enum(['openai','anthropic']).optional(),maxOutputTokens:optionalOutputTokens});
// Thinking parameters are implementation details; discard the former manual UI's saved overrides.
const MODEL_KEY="autoflow:model";
const generationEndpoints = new Set(['/api/excalidraw/stream', '/api/mermaid/stream', '/api/visual/prepare']);
function readLocalRecord(): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem(MODEL_KEY) || '{}') || {}; } catch { return {}; }
}
function thinkingIdentity(config: ModelProtocolConfig) {
  return JSON.stringify([modelApiStyle(config), config.baseUrl.trim().replace(/\/+$/, ''), config.modelId?.trim()]);
}
export function canControlModelThinking(config: ModelProtocolConfig) {
  const capability = thinkingCapability(config);
  return capability.source === 'known' && capability.canEnable && capability.canDisable;
}
function readThinkingMode(config: ModelProtocolConfig, record: Record<string, unknown>): ModelThinkingMode {
  if (!canControlModelThinking(config)) return 'default';
  const modes = record.thinkingModes as Record<string, unknown> | undefined;
  const parsed = thinkingModeSchema.safeParse(modes?.[thinkingIdentity(config)]);
  return parsed.success ? parsed.data : 'default';
}
export function getModelThinkingMode(config: ModelProtocolConfig): ModelThinkingMode {
  return readThinkingMode(config, readLocalRecord());
}
export function getLocalModelConfig():LocalModelConfig {
  try {
    const v=readLocalRecord(), parsed=protocolSchema.safeParse(v);
    const config={baseUrl:String(v.baseUrl||""),modelId:String(v.modelId||""),apiKey:String(v.apiKey||""),...(parsed.success?parsed.data:{})};
    const thinkingMode=readThinkingMode(config,v);
    return {...config,...(thinkingMode==='default'?{}:{thinkingMode})};
  }
  catch{return{baseUrl:"",modelId:"",apiKey:""};}
}
export function saveLocalModelConfig(config:LocalModelConfig,options:{activate?:boolean}={}){
  const protocol=protocolSchema.parse(config);
  const mode=thinkingModeSchema.optional().parse(config.thinkingMode);
  const saved={baseUrl:config.baseUrl,modelId:config.modelId,apiKey:config.apiKey,...protocol};
  const previous=readLocalRecord().thinkingModes;
  const entries=previous&&typeof previous==='object'&&!Array.isArray(previous)?Object.entries(previous):[];
  const identity=thinkingIdentity(saved);
  const modes=Object.fromEntries(entries.filter(([key,value])=>(key!==identity||mode===undefined)&&(value==='on'||value==='none')));
  if(mode&&mode!=='default'&&canControlModelThinking(saved))modes[identity]=mode;
  const retained=Object.fromEntries(Object.entries(modes).slice(-64));
  localStorage.setItem(MODEL_KEY,JSON.stringify({...saved,...(Object.keys(retained).length?{thinkingModes:retained}:{})}));
  if (hasLocalModel(config)&&options.activate!==false) saveModelSelection({ source: 'custom' });
  else notifyModelChange();
}
export function saveModelThinkingMode(config:ModelProtocolConfig,mode:ModelThinkingMode) {
  const current=getLocalModelConfig();
  if(thinkingIdentity(current)!==thinkingIdentity(config))throw new Error('连接已更改，请重新打开模型设置');
  if(!hasLocalModel(current)||!canControlModelThinking(current))throw new Error('当前连接不支持思考开关');
  saveLocalModelConfig({...current,thinkingMode:mode},{activate:false});
}
export function clearLocalModelKey(){saveLocalModelConfig({...getLocalModelConfig(),apiKey:""});}
export type ModelSelection = { source: 'shared'; modelId?: string } | { source: 'custom' };
const SELECTION_KEY = 'autoflow:modelSelection';
export const MODEL_CHANGE_EVENT = 'autoflow:model-change';

function notifyModelChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(MODEL_CHANGE_EVENT));
}

export function hasLocalModel(config: LocalModelConfig) {
  return Boolean(config.baseUrl.trim() && config.modelId.trim() && config.apiKey.trim());
}

export function getModelSelection(config = getLocalModelConfig()): ModelSelection {
  try {
    const saved = JSON.parse(localStorage.getItem(SELECTION_KEY) || 'null');
    if (saved?.source === 'shared') {
      if (hasLocalModel(config) && saved.explicit !== true) return { source: 'custom' };
      return { source: 'shared', modelId: typeof saved.modelId === 'string' ? currentSharedModelId(saved.modelId) : undefined };
    }
    if (saved?.source === 'custom') return { source: 'custom' };
  } catch { /* Fall back to the source in use before source selection was added. */ }
  return hasLocalModel(config) ? { source: 'custom' } : { source: 'shared' };
}

export function saveModelSelection(selection: ModelSelection) {
  localStorage.setItem(SELECTION_KEY, JSON.stringify({ ...selection, explicit: true }));
  notifyModelChange();
}

export function modelFetch(url: string, init: RequestInit = {}, override?: LocalModelConfig) {
  const config = override ?? getLocalModelConfig();
  const selection = override ? { source: 'custom' } as const : getModelSelection(config);
  if (selection.source === 'shared') {
    if (url === '/api/excalidraw/stream') return experienceFetch('excalidraw', init, selection.modelId);
    if (url === '/api/mermaid/stream') return experienceFetch('mermaid', init, selection.modelId);
    if (url === '/api/visual/prepare') return experienceFetch('image', init, selection.modelId);
  }
  if (selection.source !== 'custom' || !hasLocalModel(config)) {
    throw new Error('请先配置 API 地址、模型和 Key / Configure your model first');
  }
  const headers = new Headers(init.headers);
  headers.set('x-autoflow-model', encodeURIComponent(JSON.stringify({
    baseUrl: config.baseUrl, modelId: config.modelId, apiKey: config.apiKey, ...protocolSchema.parse(config),
  })));
  const mode=config.thinkingMode??'default';
  let body=init.body;
  if(mode!=='default'&&canControlModelThinking(config)&&generationEndpoints.has(url)) {
    if(typeof body==='string')body=JSON.stringify({...JSON.parse(body),reasoningEffort:mode});
    else if(body instanceof FormData) {
      const form=new FormData();body.forEach((value,key)=>form.append(key,value));
      form.set('reasoningEffort',mode);body=form;
      headers.delete('Content-Type');
    }
  }
  return fetch(url, { ...init, body, headers, cache: 'no-store' });
}
