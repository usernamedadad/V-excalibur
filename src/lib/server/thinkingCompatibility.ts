import { createHash } from 'node:crypto';
import type { LLMRuntimeConfig } from './requestModelConfig';
import type { ReasoningEffort } from '../shared/reasoning';
import { modelApiStyle, thinkingProtocol, type ParameterMap, type ThinkingProtocol } from '../shared/modelProtocol';
import { reasoningOptions } from './reasoningOptions';
import { createRequestLifetime } from './requestLifetime';
import { inspectThinkingOff, ThinkingCompatibilityError } from './thinkingResponse';
export { ThinkingCompatibilityError } from './thinkingResponse';
import { readBoundedBody } from './boundedBody';
import { modelFetch } from './modelFetch';
import { sendPreferredThinking } from './preferredThinking';
import { thinkingCapability } from '../shared/thinkingCapabilities';
import {experienceFixedThinking} from './experience/modelPolicy';

type Protocol = Exclude<ThinkingProtocol, 'auto' | 'custom'>;
const learned = new Map<string, { protocol: Protocol; expires: number }>();
const controls = ['reasoning_effort', 'enable_thinking', 'thinking', 'reasoning'];
const unsupported = /unsupported|unrecognized|unknown|unexpected|not supported|not permitted|extra inputs|invalid (?:parameter|argument|value)|must be one of|allowed values|不支持|未知|无法识别|未识别|不允许/i;
const mandatory = /(?:thinking|reasoning).{0,80}(?:cannot be disabled|can not be disabled|always enabled|always on|must be enabled)|only supports (?:thinking|reasoning) mode|(?:不能|无法|不允许)关闭(?:思考|推理)|(?:思考|推理).{0,12}(?:不可|不能|无法)关闭/i;

function cacheKey(config: LLMRuntimeConfig) {
  return createHash('sha256').update(JSON.stringify([config.baseUrl, config.apiStyle, config.modelId, config.apiKey])).digest('hex');
}
function rejectedControl(detail: string, params: ParameterMap): boolean {
  if (mandatory.test(detail) || !unsupported.test(detail)) return false;
  let field: unknown;
  try { field = JSON.parse(detail).error?.param; } catch { /* Providers may use a plain text error. */ }
  if (typeof field === 'string' && field && !controls.some(key => field === key || field.startsWith(`${key}.`))) return false;
  return controls.some(key => key in params && detail.toLowerCase().includes(key));
}
function parameters(config: LLMRuntimeConfig, effort: ReasoningEffort, protocol: Protocol, maxTokens: number): ParameterMap {
  const params = reasoningOptions({ ...config, thinking: { protocol } }, effort);
  if (protocol === 'anthropic-legacy' && effort !== 'none') {
    if (maxTokens <= 1024) throw new ThinkingCompatibilityError('当前输出上限不足以开启该模型的思考模式，请将上限提高至至少 1025');
    return { thinking: { type: 'enabled', budget_tokens: Math.min(4096, maxTokens - 1) } };
  }
  return params;
}

/** Only queried after an explicit parameter rejection or observable ignored off request. */
async function advertisedProtocol(config: LLMRuntimeConfig, signal?: AbortSignal): Promise<Protocol | undefined> {
  const lifetime = createRequestLifetime(signal, 1500);
  try {
    const anthropic = modelApiStyle(config) === 'anthropic';
    const headers: Record<string, string> = anthropic
      ? { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${config.apiKey}` };
    const response = await modelFetch(`${config.baseUrl.replace(/\/$/, '')}/models`, { headers, signal: lifetime.signal });
    if (!response.ok) { await response.body?.cancel(); return; }
    const bytes = await readBoundedBody(response.body, 2097152, lifetime.signal);
    const value = JSON.parse(new TextDecoder().decode(bytes));
    const models: unknown[] = Array.isArray(value.data) ? value.data : [];
    const model = models.find(item => item && typeof item === 'object' && (item as { id?: unknown }).id === config.modelId) as
      { supported_parameters?: unknown } | undefined;
    const fields = model?.supported_parameters;
    if (!Array.isArray(fields)) return;
    if (fields.includes('enable_thinking')) return 'enable-thinking';
    if (fields.includes('reasoning')) return 'openrouter';
    if (fields.includes('thinking')) return anthropic ? 'anthropic' : 'deepseek';
    if (fields.includes('reasoning_effort')) return 'reasoning-effort';
  } catch { /* Model listing is optional; it must never gate generation. */ }
  finally { lifetime.dispose(); }
}

export async function sendWithThinkingCompatibility(config: LLMRuntimeConfig, options: {
  effort?: ReasoningEffort; initial: ParameterMap; signal?: AbortSignal; maxTokens: number; stream: boolean;
  send: (parameters: ParameterMap) => Promise<Response>;
}): Promise<{ response: Response; parameters: ParameterMap }> {
  const effort = options.effort;
  const fixedThinking=experienceFixedThinking();
  if(fixedThinking){
    const parameters={enable_thinking:true,reasoning_effort:fixedThinking};
    return {response:await options.send(parameters),parameters};
  }
  const capability = thinkingCapability(config);
  if (!effort || effort === 'default' || capability.source === 'unknown') {
    return sendPreferredThinking(config,effort,options.initial,options.send);
  }
  const validate = async (response: Response, params: ParameterMap) => {
    if (!response.ok || effort !== 'none') return { response, parameters: params };
    const checked = await inspectThinkingOff(response, options.stream, options.signal);
    if (checked.reasoning) {
      await checked.response.body?.cancel();
      throw new ThinkingCompatibilityError('模型服务仍返回思考内容，未能确认关闭思考；已停止重复请求');
    }
    return { response: checked.response, parameters: params };
  };
  if (capability.source === 'explicit') {
    const initial = capability.protocol === 'anthropic-legacy' && config.thinking?.on === undefined
      ? parameters(config, effort, 'anthropic-legacy', options.maxTokens) : options.initial;
    const sent = await sendPreferredThinking(config, effort, initial, options.send);
    return validate(sent.response, sent.parameters);
  }
  const key = cacheKey(config), saved = learned.get(key);
  const first = saved && saved.expires > Date.now() ? saved.protocol : thinkingProtocol(config) as Protocol;
  options.signal?.throwIfAborted();
  const initial = first === capability.protocol && first !== 'anthropic-legacy'
    ? options.initial : parameters(config, effort, first, options.maxTokens);
  const selected = first === capability.protocol ? config : { ...config, thinking: { protocol: first } };
  const sent = await sendPreferredThinking(selected, effort, initial, options.send);
  if (![400, 422].includes(sent.response.status)) return validate(sent.response, sent.parameters);
  const detail = await sent.response.text();
  const rejected = new Response(detail, { status: sent.response.status });
  if (effort === 'none' && mandatory.test(detail)) {
    throw new ThinkingCompatibilityError('服务商明确要求该模型开启思考，无法关闭；原图未更改');
  }
  if (!rejectedControl(detail, sent.parameters)) return { response: rejected, parameters: sent.parameters };
  // Retry only a different contract advertised for this exact model by this
  // endpoint. A rejection never justifies cycling through other vendors' knobs.
  const advertised = await advertisedProtocol(config, options.signal);
  if (!advertised || advertised === first) return { response: rejected, parameters: sent.parameters };
  const params = parameters(config, effort, advertised, options.maxTokens);
  options.signal?.throwIfAborted();
  const result = await validate(await options.send(params), params);
  if (result.response.ok) {
    if (learned.size >= 128) learned.delete(learned.keys().next().value!);
    learned.set(key, { protocol: advertised, expires: Date.now() + 1800000 });
  }
  return result;
}
