import { z } from 'zod';
import { configuredExperienceModels, DEFAULT_EXPERIENCE_PRICING } from './models';
import { OPENROUTER_BASE_URL, openRouterFreeModels } from './openRouter';
import { aliyunSharedConfig } from './aliyunShared';

const accountSchema = z.object({id:z.string().regex(/^[a-z0-9_-]{1,32}$/),apiKey:z.string().min(10),
  baseUrl:z.string().url(), verifiedBudgetCny:z.number().positive().max(10000),expiresAt:z.string().datetime(),
  budgetPeriod:z.enum(['monthly','total']).default('monthly'),accountGroup:z.string().regex(/^[a-z0-9_-]{1,32}$/).optional()}).strict();
export const CALL_COST_MICRO = DEFAULT_EXPERIENCE_PRICING.textCost;
export const IMAGE_CALL_COST_MICRO = DEFAULT_EXPERIENCE_PRICING.imageCost;
export interface ExperienceAccount {id:string;apiKey:string;baseUrl:string;budget:number;expiresAt:number;budgetPeriod:'monthly'|'total';accountGroup:string;dailyCallLimit?:number;minuteCallLimit?:number;totalCallLimit?:number;dailyCallTimezone?:'beijing'}

export function experienceConfig() {
  const enabled = process.env.EXPERIENCE_ENABLED === 'true';
  const provider = process.env.EXPERIENCE_PROVIDER || 'bailian';
  if (!['bailian','openrouter-free'].includes(provider)) throw new Error('共享模型服务商配置无效');
  const free = provider === 'openrouter-free';
  const accounts: ExperienceAccount[] = [];
  if (enabled && free) {
    const apiKey=process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey || apiKey.length<10) throw new Error('请配置服务端 OpenRouter API Key');
    accounts.push({id:'openrouter',apiKey,baseUrl:OPENROUTER_BASE_URL,budget:0,
      expiresAt:Date.parse('2099-01-01T00:00:00Z'),budgetPeriod:'total',accountGroup:'openrouter-free',
      dailyCallLimit:50,minuteCallLimit:20});
  }
  if (enabled && !free) {
    if (process.env.EXPERIENCE_BILLING_VERIFIED !== 'true') throw new Error('体验计费尚未核实');
    const parsed = z.array(accountSchema).min(1).max(8).parse(JSON.parse(process.env.EXPERIENCE_ACCOUNTS || '[]'));
    if (new Set(parsed.map(account=>account.id)).size !== parsed.length || new Set(parsed.map(account=>account.apiKey)).size !== parsed.length) throw new Error('体验账户必须独立配置');
    for (const account of parsed) {
      const url = new URL(account.baseUrl);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
        || !(url.hostname === 'dashscope.aliyuncs.com' || /^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(url.hostname))
        || url.pathname !== '/compatible-mode/v1') throw new Error('体验仅支持北京百炼固定接入地址');
      accounts.push({...account,accountGroup:account.accountGroup || account.id,baseUrl:url.href,budget:Math.floor(account.verifiedBudgetCny * 1_000_000),expiresAt:Date.parse(account.expiresAt)});
    }
  }
  const aliyun = free ? aliyunSharedConfig(enabled) : undefined;
  if (aliyun) accounts.push(aliyun.account);
  const rawDaily = free ? 0 : Number(process.env.EXPERIENCE_DAILY_BUDGET_CNY || 50);
  const dailyRequests = Number(process.env.EXPERIENCE_DAILY_REQUEST_LIMIT || 400);
  const personalDailyRequests = Number(process.env.EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT || 15);
  const accountConcurrency = Number(process.env.EXPERIENCE_ACCOUNT_CONCURRENCY || 4);
  // Shared exits are common on campus/company networks. Network quotas are opt-in.
  const ipDailyRequests = Number(process.env.EXPERIENCE_IP_DAILY_REQUEST_LIMIT || 0);
  const ipConcurrency = Number(process.env.EXPERIENCE_IP_CONCURRENCY || 0);
  const requestTimeoutMs = 1_800_000;
  if (!Number.isFinite(rawDaily) || (free ? rawDaily < 0 : rawDaily <= 0) || rawDaily > 1000
    || !Number.isSafeInteger(dailyRequests) || dailyRequests < 0 || dailyRequests > 10000
    || !Number.isSafeInteger(personalDailyRequests) || personalDailyRequests < 0 || personalDailyRequests > 1000
    || !Number.isSafeInteger(accountConcurrency) || accountConcurrency < 1 || accountConcurrency > 8
    || !Number.isSafeInteger(ipDailyRequests) || ipDailyRequests < 0 || ipDailyRequests > 10000
    || !Number.isSafeInteger(ipConcurrency) || ipConcurrency < 0 || ipConcurrency > 8) throw new Error('体验预算配置无效');
  const groups=new Set(accounts.map(account=>account.accountGroup));
  const models = free ? [...(aliyun ? [aliyun.model] : []), ...openRouterFreeModels()]
    : configuredExperienceModels(enabled, accounts.map(account => account.id));
  return {enabled,accounts,models,dailyRequests,personalDailyRequests,accountConcurrency,ipDailyRequests,ipConcurrency,requestTimeoutMs,globalConcurrency:groups.size*accountConcurrency,
    dailyBudget:Math.floor(rawDaily * 1_000_000),cost:free ? 0 : CALL_COST_MICRO,imageCost:free ? 0 : IMAGE_CALL_COST_MICRO};
}
