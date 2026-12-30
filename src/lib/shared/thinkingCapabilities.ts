import type { ModelProtocolConfig, ThinkingProtocol } from './modelProtocol';

type Protocol = Exclude<ThinkingProtocol, 'auto' | 'custom'>;
export interface ThinkingCapability {
  source: 'known' | 'explicit' | 'unknown';
  protocol?: Protocol | 'custom';
  canEnable: boolean;
  canDisable: boolean;
  /** Only these combinations have a documented low-effort parameter. */
  lowEffort: boolean;
}
const unknown: ThinkingCapability = { source: 'unknown', canEnable: false, canDisable: false, lowEffort: false };
const known = (protocol: Protocol, canDisable = true, lowEffort = false): ThinkingCapability =>
  ({ source: 'known', protocol, canEnable: true, canDisable, lowEffort });
const snapshot = '(?:-(?:latest|\\d{8}|\\d{4}(?:-\\d{2}-\\d{2})?))?';
const matches = (id: string, pattern: string) => new RegExp(`^(?:${pattern})${snapshot}$`).test(id);

// Keep these rules narrow. Unlisted models still draw using provider defaults.
// Vendor contracts: api-docs.deepseek.com/guides/thinking_mode/
// alibabacloud.com/help/en/model-studio/deep-thinking
// platform.claude.com/docs/en/build-with-claude/thinking
function deepseek(id: string) {
  return matches(id, 'deepseek-(?:v3\\.[12](?:-exp)?|v4(?:\\.1)?-(?:pro|flash)|flash|chat)');
}
function qwen(id: string) {
  return matches(id, 'qwen(?:3(?:\\.[5-8])?|4)-(?:max|plus|flash|omni-flash|omni-plus|vl-plus|vl-max)')
    || matches(id, 'qwen3(?:\\.[5-8])?-(?:\\d+(?:\\.\\d+)?[bt])(?:-a\\d+[bt])?');
}
function kimi(id: string) {
  return matches(id, 'kimi-k(?:2\\.[56]|3\\.1-pro)');
}
function glm(id: string) {
  return matches(id, 'glm-4\\.[567](?:-air|h|v)?');
}
function openai(id: string): ThinkingCapability | undefined {
  if (matches(id, 'gpt-6-(?:sol|luna)|gpt-5\\.[1-6](?:-mini|-nano)?')) return known('reasoning-effort', true, true);
  if (matches(id, 'gpt-5(?:-mini|-nano)?|o[134](?:-mini)?')) return known('reasoning-effort', false);
}
function claude(id: string): ThinkingCapability | undefined {
  if (matches(id, 'claude-3-7-sonnet|claude-(?:opus|sonnet|haiku)-4(?:-[015])?')) return known('anthropic-legacy');
  if (matches(id, 'claude-(?:opus|sonnet|haiku)-4-[678]|claude-(?:opus|sonnet)-5|claude-haiku-5-5')) return known('anthropic', true, true);
  if (matches(id, 'claude-(?:opus|sonnet)-5-5|claude-(?:mythos|fable)(?:-5|-preview)')) return known('anthropic', false, true);
}

/** Capability belongs to an endpoint, model and wire protocol together.
 * A family name on an unknown proxy does not establish a control contract. */
export function thinkingCapability(config: ModelProtocolConfig): ThinkingCapability {
  const explicit = config.thinking?.protocol;
  if (explicit && explicit !== 'auto') return {
    source: 'explicit', protocol: explicit, canEnable: true, canDisable: true, lowEffort: false,
  };
  const detected = detectedCapability(config);
  if (config.thinking?.on !== undefined || config.thinking?.off !== undefined) return {
    ...detected, source: 'explicit', protocol: detected.protocol ?? 'custom',
    canEnable: config.thinking.on !== undefined || detected.canEnable,
    canDisable: config.thinking.off !== undefined || detected.canDisable, lowEffort: false,
  };
  return detected;
}

function detectedCapability(config: ModelProtocolConfig): ThinkingCapability {
  let host: string, path: string;
  try { const url = new URL(config.baseUrl); host = url.hostname; path = url.pathname; }
  catch { return unknown; }
  const id = config.modelId?.toLowerCase() ?? '';
  const family = id.split('/').at(-1) ?? '';
  const anthropic = config.apiStyle === 'anthropic' || !config.apiStyle && host === 'api.anthropic.com';
  if (anthropic) {
    // apiStyle explicitly establishes the Messages wire format, including proxies.
    if (host === 'api.anthropic.com' || config.apiStyle === 'anthropic') return claude(family) ?? unknown;
    return unknown;
  }
  if (host === 'openrouter.ai' && /^\/api\/v1\/?$/.test(path)) {
    const original = id.startsWith('openai/') ? openai(family)
      : id.startsWith('anthropic/') ? claude(family)
        : id.startsWith('deepseek/') && deepseek(family) ? known('deepseek') : undefined;
    if (original) return { ...original, protocol: 'openrouter', lowEffort: false };
    if (['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free',
      'nvidia/nemotron-3.5-lightning:free', 'nvidia/nemotron-3.5-super-vl:free',
      'nvidia/nemotron-3-ultra-550b-a55b:free', 'particle-ai/particle-1:free'].includes(id)) return known('openrouter');
    return unknown;
  }
  if (host === 'api.openai.com' && /^\/v1\/?$/.test(path)) return openai(id) ?? unknown;
  if (host === 'api.deepseek.com') return deepseek(id) ? known('deepseek', true, /v4|^deepseek-(?:flash|chat)$/.test(id)) : unknown;
  const dashscope = ['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'].includes(host)
    || host.endsWith('.maas.aliyuncs.com');
  if (dashscope) {
    if (family === 'qwen3.7-max-2026-05-17') return known('enable-thinking', false);
    if (matches(family, 'qwen3-max-thinking|qwen3-\\d+b-a\\d+b-thinking-2507|kimi-k2\\.7-code')) return known('enable-thinking', false);
    const datedQwen = /^qwen.*-\d{4}(?:-\d{2}-\d{2})?$/.test(family);
    const verifiedSnapshot = ['qwen3.8-max-0902', 'qwen3.7-max-2026-05-20', 'qwen3.7-plus-2026-05-26',
      'qwen3.6-plus-2026-04-02', 'qwen3.7-flash-2026-07-15', 'qwen3.6-flash-2026-04-16'].includes(family);
    if (datedQwen && !verifiedSnapshot) return unknown;
    if (qwen(family) || deepseek(family) || kimi(family) || glm(family)) return known('enable-thinking', true,
      /^deepseek-v4\.1-flash-1214$|^qwen3\.8-|^qwen4-max(?:-|$)|^kimi-k3\.1-pro$/.test(family));
    return unknown;
  }
  if (['api.siliconflow.cn', 'api.siliconflow.com'].includes(host)) {
    if (qwen(family) || matches(family, 'deepseek-v3\.[12]')) return known('enable-thinking');
    return unknown;
  }
  if (['api.moonshot.cn', 'api.moonshot.ai', 'api.kimi.com'].includes(host)) {
    if (kimi(family)) return known('deepseek');
    if (matches(family, 'kimi-k2-thinking|kimi-k2\.7-code')) return known('deepseek', false);
    return unknown;
  }
  if (['open.bigmodel.cn', 'api.z.ai'].includes(host)) return glm(family) ? known('deepseek') : unknown;
  return unknown;
}
