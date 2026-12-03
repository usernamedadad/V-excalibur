import type { LLMRuntimeConfig } from './requestModelConfig';
import type { ReasoningEffort } from '../shared/reasoning';
import { thinkingPreset, thinkingProtocol, type ParameterMap } from '../shared/modelProtocol';
import { thinkingCapability } from '../shared/thinkingCapabilities';

/** Default never injects a control. Explicit modes require an established contract. */
export function reasoningOptions(config: LLMRuntimeConfig, effort?: ReasoningEffort): ParameterMap {
  if (!effort || effort === 'default') return {};
  const capability = thinkingCapability(config);
  if (effort === 'none' && !capability.canDisable) throw new Error(capability.source !== 'known'
    ? '当前模型接口的思考开关尚未确认，请使用服务商默认模式'
    : '该模型不支持关闭思考，请使用服务商默认模式');
  if (capability.source === 'unknown') return {};
  const protocol = thinkingProtocol(config);
  const preset = thinkingPreset(protocol);
  const mode = effort === 'none' ? 'off' : 'on';
  const override = config.thinking?.[mode];
  if (override !== undefined) return override;
  // Keep old shared links working; new controls use on/off without forcing low.
  if (effort === 'low' && capability.lowEffort && ['reasoning-effort', 'enable-thinking', 'deepseek'].includes(protocol)) {
    return { ...preset.on, reasoning_effort: 'low' };
  }
  return preset[mode];
}
