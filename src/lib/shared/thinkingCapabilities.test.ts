import { expect, it } from 'vitest';
import { thinkingCapability } from './thinkingCapabilities';
import { reasoningOptions } from '../server/reasoningOptions';
import type { ModelProtocolConfig } from './modelProtocol';

const runtime = (config: ModelProtocolConfig) => ({ ...config, modelId: config.modelId!, apiKey: 'fixture', maxTokens: 16000 });
it.each([
  ['https://api.openai.com/v1', 'gpt-6-luna', 'reasoning-effort', true],
  ['https://api.openai.com/v1', 'gpt-5.6', 'reasoning-effort', true],
  ['https://api.openai.com/v1', 'o3', 'reasoning-effort', false],
  ['https://api.openai.com/v1', 'gpt-5', 'reasoning-effort', false],
  ['https://api.deepseek.com/v1', 'deepseek-v4-pro', 'deepseek', true],
  ['https://api.deepseek.com/v1', 'deepseek-v4.1-flash-1017', 'deepseek', true],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'deepseek-v4.1-flash-1017', 'enable-thinking', true],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.8-max-0902', 'enable-thinking', true],
  ['https://ws-example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', 'qwen4-max', 'enable-thinking', true],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3-max-thinking', 'enable-thinking', false],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.7-max-2026-05-17', 'enable-thinking', false],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.7-max-2026-05-20', 'enable-thinking', true],
  ['https://api.anthropic.com/v1', 'claude-3-7-sonnet-20250219', 'anthropic-legacy', true],
  ['https://api.anthropic.com/v1', 'claude-sonnet-4-5-20250929', 'anthropic-legacy', true],
  ['https://api.anthropic.com/v1', 'claude-sonnet-4-6', 'anthropic', true],
  ['https://api.anthropic.com/v1', 'claude-sonnet-5-5', 'anthropic', false],
  ['https://api.anthropic.com/v1', 'claude-opus-5-5', 'anthropic', false],
  ['https://openrouter.ai/api/v1', 'google/gemma-4-26b-a4b-it:free', 'openrouter', true],
  ['https://openrouter.ai/api/v1', 'nvidia/nemotron-3.5-lightning:free', 'openrouter', true],
  ['https://openrouter.ai/api/v1', 'openai/gpt-6-luna', 'openrouter', true],
  ['https://openrouter.ai/api/v1', 'anthropic/claude-opus-5-5', 'openrouter', false],
] as const)('recognizes the endpoint and model contract %s / %s', (baseUrl, modelId, protocol, canDisable) => {
  const config = runtime({ baseUrl, modelId });
  expect(thinkingCapability(config)).toMatchObject({ source: 'known', protocol, canDisable });
  expect(reasoningOptions(config, 'default')).toEqual({});
  if (!canDisable) expect(() => reasoningOptions(config, 'none')).toThrow('不支持关闭');
});

it.each([
  ['https://api.openai.com/v1', 'future-snapshot'],
  ['https://api.openai.com/v1', 'gpt-6.1-sol'],
  ['https://api.openai.com/v1', 'gpt-5.6-pro'],
  ['https://proxy.example/v1', 'gpt-6-luna'],
  ['https://proxy.example/v1', 'qwen3.8-max'],
  ['https://api.openai.com.attacker.example/v1', 'gpt-6-luna'],
  ['https://dashscope.aliyuncs.com.attacker.example/v1', 'qwen3.8-max'],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'future-model-thinking'],
  ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.7-max-2099-05-20'],
  ['https://api.anthropic.com/v1', 'claude-future'],
  ['https://openrouter.ai/api/v1', 'unlisted/arbitrary-model'],
] as const)('preserves defaults and does not guess an off switch for %s / %s', (baseUrl, modelId) => {
  const config = runtime({ baseUrl, modelId });
  expect(thinkingCapability(config).source).toBe('unknown');
  expect(reasoningOptions(config, 'default')).toEqual({});
  expect(reasoningOptions(config, 'on')).toEqual({});
  expect(() => reasoningOptions(config, 'none')).toThrow('尚未确认');
});

it('honors explicit parameters on an unknown proxy but never sends them in default mode', () => {
  const config = runtime({ baseUrl: 'https://proxy.example/v1', modelId: 'private-alias',
    thinking: { protocol: 'auto', on: { vendor_think: true }, off: { vendor_think: false } } });
  expect(thinkingCapability(config).source).toBe('explicit');
  expect(reasoningOptions(config, 'on')).toEqual({ vendor_think: true });
  expect(reasoningOptions(config, 'none')).toEqual({ vendor_think: false });
  expect(reasoningOptions(config, 'default')).toEqual({});
});
it('keeps Messages transport separate from an OpenAI-compatible endpoint contract', () => {
  expect(thinkingCapability({ baseUrl: 'https://proxy.example/v1', apiStyle: 'anthropic', modelId: 'claude-sonnet-4-5' }).protocol)
    .toBe('anthropic-legacy');
  expect(thinkingCapability({ baseUrl: 'https://api.anthropic.com/v1', apiStyle: 'openai', modelId: 'claude-sonnet-4-5' }).source)
    .toBe('unknown');
});
it('applies a single-direction override without losing the other known direction', () => {
  const config = runtime({ baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelId: 'qwen3.8-max' });
  expect(reasoningOptions({ ...config, thinking: { protocol: 'auto', on: { enable_thinking: true, vendor_flag: 1 } } }, 'none'))
    .toEqual({ enable_thinking: false });
  expect(reasoningOptions({ ...config, thinking: { protocol: 'auto', off: { enable_thinking: false, vendor_flag: 2 } } }, 'on'))
    .toEqual({ enable_thinking: true });
  expect(reasoningOptions(config, 'low')).toEqual({ enable_thinking: true, reasoning_effort: 'low' });
  expect(reasoningOptions(config, 'on')).toEqual({ enable_thinking: true });
});
