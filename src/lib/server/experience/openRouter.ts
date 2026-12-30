import type { ExperienceModel } from './models';
import { PARTICLE_FREE_MODEL, SUPER_VL_FREE_MODEL, currentSharedModelId } from '@/lib/shared/freeModelPresets';

export const OPENROUTER_FREE_MODEL = PARTICLE_FREE_MODEL;
export const OPENROUTER_FAST_MODEL = SUPER_VL_FREE_MODEL;
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_OUTPUT_LIMIT = 32_768;

export function openRouterFreeModel(): ExperienceModel {
  return {id:OPENROUTER_FREE_MODEL,label:'Particle 1',accountIds:['openrouter'],supportsThinking:true,
    textCost:0,inputRate:0,outputRate:0};
}

export function openRouterFreeModels(): ExperienceModel[] {
  const models=[openRouterFreeModel(),{id:OPENROUTER_FAST_MODEL,label:'Nemotron 3.5 Super',
    accountIds:['openrouter'],textCost:0,inputRate:0,outputRate:0}];
  const defaultId=currentSharedModelId(process.env.OPENROUTER_DEFAULT_MODEL || OPENROUTER_FREE_MODEL);
  if (!models.some(model=>model.id===defaultId)) throw new Error('免费默认模型配置无效');
  return [...models.filter(model=>model.id===defaultId),...models.filter(model=>model.id!==defaultId)];
}

/** A free shared key must never inherit client routing, plugins or paid fallbacks. */
export function freeOpenRouterRequest(url: URL, init: RequestInit, modelId: string): RequestInit {
  if (url.href === `${OPENROUTER_BASE_URL}/models` && (!init.method || init.method === 'GET')) return init;
  if (url.href !== `${OPENROUTER_BASE_URL}/chat/completions` || init.method !== 'POST'
    || ![OPENROUTER_FREE_MODEL,OPENROUTER_FAST_MODEL].includes(modelId) || typeof init.body !== 'string') {
    throw new Error('免费模型请求地址或型号无效');
  }
  const body = JSON.parse(init.body);
  if (body.model !== modelId || body.models || body.plugins || body.route) throw new Error('免费模型请求配置无效');
  return {...init,body:JSON.stringify({...body,
    max_tokens:Math.min(body.max_tokens || OPENROUTER_OUTPUT_LIMIT,OPENROUTER_OUTPUT_LIMIT),
    provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}},
  })};
}
