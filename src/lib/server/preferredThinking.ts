import type { LLMRuntimeConfig } from './requestModelConfig';
import { thinkingPreset, thinkingProtocol, type ParameterMap } from '../shared/modelProtocol';
import { createHash } from 'node:crypto';
import type { ReasoningEffort } from '../shared/reasoning';
import { thinkingCapability } from '../shared/thinkingCapabilities';
const defaultEffort=new Map<string,number>();

/** Effort guides reasoning; never reduce the total output-token allocation. */
export function preferredThinking(config:LLMRuntimeConfig) {
  const protocol=thinkingProtocol(config), preset=thinkingPreset(protocol).on;
  if (!thinkingCapability(config).lowEffort) return;
  if(config.thinking?.on!==undefined||protocol==='custom')return;
  if(protocol==='anthropic-legacy')return;
  const low=protocol==='openrouter'?{...preset,reasoning:{enabled:true,effort:'low'}}:
    protocol==='anthropic'?{...preset,output_config:{effort:'low'}}:{...preset,reasoning_effort:'low'};
  return {low,fallback:preset};
}

/** Retry without effort only for an explicit unsupported effort-control error. */
export function rejectedThinkingEffort(detail:string,params:ParameterMap) {
  if(!/unsupported|unrecognized|unknown|unexpected|not supported|not permitted|extra inputs|invalid (?:parameter|argument|value)|must be one of|allowed values|不支持|未知|不允许/i.test(detail))return false;
  let field:unknown;
  try{field=JSON.parse(detail).error?.param;}catch{/* Plain provider errors are also supported. */}
  const keys=['reasoning_effort','output_config','reasoning.effort'];
  if(typeof field==='string'&&field&&!keys.some(key=>field===key||field.startsWith(`${key}.`)))return false;
  return keys.some(key=>detail.toLowerCase().includes(key)&&key.split('.')[0] in params);
}

export async function sendPreferredThinking(config:LLMRuntimeConfig,effort:ReasoningEffort|undefined,initial:ParameterMap,send:(params:ParameterMap)=>Promise<Response>) {
  const preference=effort==='low'?preferredThinking(config):undefined;
  if(!preference)return {response:await send(initial),parameters:initial};
  const fallbackParameters=thinkingProtocol(config)==='reasoning-effort'?{}:preference.fallback;
  const key=createHash('sha256').update(JSON.stringify([config.baseUrl,config.apiKey,config.modelId,config.apiStyle,thinkingProtocol(config)])).digest('hex');
  if((defaultEffort.get(key)||0)>Date.now())return {response:await send(fallbackParameters),parameters:fallbackParameters};
  const response=await send(preference.low);
  if(![400,422].includes(response.status))return {response,parameters:preference.low};
  const detail=await response.clone().text();
  if(!rejectedThinkingEffort(detail,preference.low))return {response,parameters:preference.low};
  await response.body?.cancel();
  const fallback=await send(fallbackParameters);
  if(fallback.ok){
    if(defaultEffort.size>=128)defaultEffort.delete(defaultEffort.keys().next().value!);
    defaultEffort.set(key,Date.now()+1800000);
  }
  return {response:fallback,parameters:fallbackParameters};
}
