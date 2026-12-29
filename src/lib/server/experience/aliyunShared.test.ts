import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { experienceConfig } from './config';
import { ALIYUN_SHARED_ACCOUNT, aliyunSharedConfig } from './aliyunShared';
import { ledgerScript } from './ledgerScript';
import { LuaLedgerHarness } from '@/test/luaLedgerHarness';

function configure() {
  vi.stubEnv('EXPERIENCE_ENABLED', 'true');
  vi.stubEnv('EXPERIENCE_PROVIDER', 'openrouter-free');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture-free-key');
  vi.stubEnv('OPENROUTER_DEFAULT_MODEL', '');
  vi.stubEnv('ALIYUN_SHARED_ENABLED', 'true');
  vi.stubEnv('ALIYUN_SHARED_API_KEY', 'fixture-paid-key');
  vi.stubEnv('ALIYUN_SHARED_BASE_URL', 'https://dashscope.aliyuncs.com/compatible-mode/v1');
  vi.stubEnv('ALIYUN_SHARED_DAILY_CALL_LIMIT', '200');
  vi.stubEnv('ALIYUN_SHARED_TOTAL_CALL_LIMIT', '1500');
  vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT', '400');
  vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT', '15');
}
beforeEach(configure);
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('adds only Qwen with one stable lifetime account while preserving free models and routing', () => {
  vi.stubEnv('EXPERIENCE_MODELS', '[{"id":"unapproved-paid-model"}]');
  const config = experienceConfig();
  expect(config.models).toHaveLength(3);
  expect(config.models[1].textCost).toBe(0);
  expect(config.models[0]).toMatchObject({ id: 'qwen3.8-flash', accountIds: [ALIYUN_SHARED_ACCOUNT], supportsThinking: true });
  expect(config.dailyBudget).toBe(0);
  expect(config.accounts[1]).toMatchObject({ id: ALIYUN_SHARED_ACCOUNT, budget: 0, budgetPeriod: 'total', dailyCallLimit: 200, totalCallLimit: 1500, dailyCallTimezone: 'beijing' });
  vi.stubEnv('ALIYUN_SHARED_API_KEY', 'another-fixture-key');
  expect(experienceConfig().accounts[1].id).toBe(ALIYUN_SHARED_ACCOUNT);
});

it('keeps free service usable with no paid key when the add-on is disabled', () => {
  vi.stubEnv('ALIYUN_SHARED_ENABLED', 'false');
  vi.stubEnv('ALIYUN_SHARED_API_KEY', '');
  expect(experienceConfig().models).toHaveLength(2);
  expect(experienceConfig().dailyBudget).toBe(0);
  expect(aliyunSharedConfig(false)).toBeUndefined();
});

it.each(['http://dashscope.aliyuncs.com/compatible-mode/v1', 'https://evil.example/compatible-mode/v1',
  'https://dashscope.aliyuncs.com/compatible-mode/v1?redirect=evil', 'https://user@dashscope.aliyuncs.com/compatible-mode/v1',
  'https://dashscope.aliyuncs.com/not-the-api'])('rejects paid credential forwarding to %s', baseUrl => {
  vi.stubEnv('ALIYUN_SHARED_BASE_URL', baseUrl);
  expect(() => experienceConfig()).toThrow();
});

it.each([['ALIYUN_SHARED_DAILY_CALL_LIMIT', '201'], ['ALIYUN_SHARED_TOTAL_CALL_LIMIT', '1501'],
  ['ALIYUN_SHARED_DAILY_CALL_LIMIT', 'NaN'], ['ALIYUN_SHARED_TOTAL_CALL_LIMIT', '-1']])('rejects unauthorized call limit %s=%s', (name, value) => {
  vi.stubEnv(name, value);
  expect(() => experienceConfig()).toThrow('调用');
});

it('refunds an explicitly failed zero-attempt image once without reopening dispatched reservations', async () => {
  const redis = new LuaLedgerHarness();
  try {
    const config = experienceConfig(), model = config.models[0];
    const run = async (op: string, args = {}) => JSON.parse(await redis.eval(ledgerScript, 1, 'test',
      JSON.stringify({ op, uid: 'user', ip: 'ip', config, id: 'invalid-image', ...args })));
    await run('enqueue', { target: 'image', model }); await run('poll');
    await run('begin', { target: 'image', modelId: model.id });
    expect(Number(await redis.hget('test', `spent:${ALIYUN_SHARED_ACCOUNT}`))).toBe(model.imageCost);
    await run('settle', { outcome: 'failed' }); await run('settle', { outcome: 'failed' });
    expect(Number(await redis.hget('test', `spent:${ALIYUN_SHARED_ACCOUNT}`))).toBe(0);
  } finally { redis.close(); }
});
