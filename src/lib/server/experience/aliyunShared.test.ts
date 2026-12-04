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
  vi.stubEnv('ALIYUN_SHARED_DAILY_BUDGET_CNY', '20');
  vi.stubEnv('ALIYUN_SHARED_TOTAL_BUDGET_CNY', '200');
  vi.stubEnv('EXPERIENCE_DAILY_REQUEST_LIMIT', '400');
  vi.stubEnv('EXPERIENCE_PERSONAL_DAILY_REQUEST_LIMIT', '15');
}
beforeEach(configure);
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('adds only Qwen with one stable lifetime account while preserving free models and routing', () => {
  vi.stubEnv('EXPERIENCE_MODELS', '[{"id":"unapproved-paid-model"}]');
  const config = experienceConfig();
  expect(config.models).toHaveLength(3);
  expect(config.models[0].textCost).toBe(0);
  expect(config.models[2]).toMatchObject({ id: 'qwen3.8-flash', accountIds: [ALIYUN_SHARED_ACCOUNT], supportsThinking: true });
  expect(config.dailyBudget).toBe(20_000_000);
  expect(config.accounts[1]).toMatchObject({ id: ALIYUN_SHARED_ACCOUNT, budget: 200_000_000, budgetPeriod: 'total' });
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

it.each([['ALIYUN_SHARED_DAILY_BUDGET_CNY', '21'], ['ALIYUN_SHARED_TOTAL_BUDGET_CNY', '201'],
  ['ALIYUN_SHARED_DAILY_BUDGET_CNY', 'NaN'], ['ALIYUN_SHARED_TOTAL_BUDGET_CNY', '-1']])('rejects unauthorized budget %s=%s', (name, value) => {
  vi.stubEnv(name, value);
  expect(() => experienceConfig()).toThrow('预算');
});

it.each(['daily', 'total'])('atomically blocks concurrent paid calls at the %s cap while free stays available', async cap => {
  const redis = new LuaLedgerHarness();
  try {
    const config = experienceConfig(), model = config.models[2];
    const day = Math.floor((Date.now() + 28_800_000) / 86_400_000);
    const field = cap === 'daily' ? `daily:${day}` : `spent:${ALIYUN_SHARED_ACCOUNT}`;
    const limit = cap === 'daily' ? config.dailyBudget : config.accounts[1].budget;
    const run = async (op: string, uid: string, args = {}) => JSON.parse(await redis.eval(ledgerScript, 1, 'test',
      JSON.stringify({ op, uid, ip: 'same-network', config, ...args })));
    await redis.eval(`redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]);return '{}'`, 1, 'test', field, String(limit - model.textCost));
    for (const uid of ['first', 'second']) {
      expect(await run('enqueue', uid, { id: uid, target: 'excalidraw', model })).toHaveProperty('state', 'queued');
      expect(await run('poll', uid, { id: uid })).toHaveProperty('state', 'ready');
    }
    const results = await Promise.all(['first', 'second'].map(uid => run('begin', uid,
      { id: uid, target: 'excalidraw', modelId: model.id })));
    expect(results.filter(result => result.state === 'running')).toHaveLength(1);
    expect(results.filter(result => result.error)).toHaveLength(1);
    expect(Number(await redis.hget('test', field))).toBe(limit);
    expect(await run('attempt', 'first', { id: 'first' })).toHaveProperty('state', 'running');
    expect(await run('attempt', 'first', { id: 'first' })).toHaveProperty('error');
    const status = await run('status', 'fresh');
    expect(status.available).toBe(true);
    expect(status.modelAvailability[model.id]).toBe(false);
    expect(status.modelAvailability[config.models[0].id]).toBe(true);
    if (cap === 'total') {
      vi.useFakeTimers(); vi.setSystemTime(Date.now() + 32 * 86_400_000);
      expect((await run('status', 'next-month')).modelAvailability[model.id]).toBe(false);
    }
  } finally { redis.close(); }
});

it('blocks a first paid dispatch that crosses Beijing midnight after its reservation', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-04T15:59:59Z'));
  const redis = new LuaLedgerHarness();
  try {
    const config = experienceConfig(), model = config.models[2];
    const run = async (op: string, args = {}) => JSON.parse(await redis.eval(ledgerScript, 1, 'test',
      JSON.stringify({ op, uid: 'user', ip: 'ip', config, id: 'midnight', ...args })));
    await run('enqueue', { target: 'excalidraw', model }); await run('poll');
    await run('begin', { target: 'excalidraw', modelId: model.id });
    vi.advanceTimersByTime(2000);
    expect(await run('attempt')).toHaveProperty('error', '请求跨日，请重新提交');
    expect(Number(await redis.hget('test', `spent:${ALIYUN_SHARED_ACCOUNT}`))).toBe(model.textCost);
  } finally { redis.close(); }
});

it('refunds an explicitly failed zero-attempt image once without reopening dispatched reservations', async () => {
  const redis = new LuaLedgerHarness();
  try {
    const config = experienceConfig(), model = config.models[2];
    const run = async (op: string, args = {}) => JSON.parse(await redis.eval(ledgerScript, 1, 'test',
      JSON.stringify({ op, uid: 'user', ip: 'ip', config, id: 'invalid-image', ...args })));
    await run('enqueue', { target: 'image', model }); await run('poll');
    await run('begin', { target: 'image', modelId: model.id });
    expect(Number(await redis.hget('test', `spent:${ALIYUN_SHARED_ACCOUNT}`))).toBe(model.imageCost);
    await run('settle', { outcome: 'failed' }); await run('settle', { outcome: 'failed' });
    expect(Number(await redis.hget('test', `spent:${ALIYUN_SHARED_ACCOUNT}`))).toBe(0);
  } finally { redis.close(); }
});
