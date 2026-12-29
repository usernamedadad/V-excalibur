import type { ExperienceAccount } from './config';
import { DEFAULT_EXPERIENCE_MODEL, DEFAULT_EXPERIENCE_PRICING, type ExperienceModel } from './models';

// Stable account identity: rotating a key must never reset the lifetime ledger.
export const ALIYUN_SHARED_ACCOUNT = 'aliyun-shared';
export const ALIYUN_SHARED_OUTPUT_LIMIT = 36_000;

export function aliyunSharedConfig(enabled: boolean) {
  if (!enabled || process.env.ALIYUN_SHARED_ENABLED !== 'true') return undefined;
  const apiKey = process.env.ALIYUN_SHARED_API_KEY?.trim();
  const baseUrl = process.env.ALIYUN_SHARED_BASE_URL?.trim() || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  const url = new URL(baseUrl);
  if (!apiKey || apiKey.length < 10 || apiKey.length > 4096) throw new Error('请配置阿里云共享专用 API Key');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
    || !(url.hostname === 'dashscope.aliyuncs.com' || /^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(url.hostname))
    || url.pathname !== '/compatible-mode/v1') throw new Error('阿里云共享仅支持北京百炼固定接入地址');
  const daily = Number(process.env.ALIYUN_SHARED_DAILY_CALL_LIMIT || 200);
  const total = Number(process.env.ALIYUN_SHARED_TOTAL_CALL_LIMIT || 1500);
  if (![daily, total].every(value => Number.isSafeInteger(value) && value > 0)
    || daily > 200 || total > 1500) throw new Error('阿里云共享调用不能超过每日200次、累计1500次');
  const account: ExperienceAccount = {
    id: ALIYUN_SHARED_ACCOUNT, apiKey, baseUrl: url.href, budget: 0,
    budgetPeriod: 'total', accountGroup: ALIYUN_SHARED_ACCOUNT, dailyCallLimit: daily, totalCallLimit: total, dailyCallTimezone: 'beijing', expiresAt: Date.parse('2099-01-01T00:00:00Z'),
  };
  const model: ExperienceModel = {
    id: DEFAULT_EXPERIENCE_MODEL, label: 'Qwen3.8-Flash', accountIds: [ALIYUN_SHARED_ACCOUNT],
    supportsThinking: true, fixedThinking: 'low', ...DEFAULT_EXPERIENCE_PRICING, textCost: 0, imageCost: 0,
  };
  return { account, model };
}
