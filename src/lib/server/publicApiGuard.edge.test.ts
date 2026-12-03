import { expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { EdgeRuntime } = require('next/dist/compiled/edge-runtime');
const compile = (name: string) => ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

it('runs the production Redis guard in the actual Edge runtime without AbortSignal.any', async () => {
  const runtime = new EdgeRuntime();
  runtime.evaluate(`
    globalThis.process = { env: { NODE_ENV: 'production', PUBLIC_API_PROTECTION: 'redis',
      UPSTASH_REDIS_REST_URL: 'https://test.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'dummy',
      PUBLIC_API_TRUSTED_IP_HEADER: 'x-real-ip' } };
    globalThis.exports = {};
    globalThis.fetchCount = 0;
    globalThis.redisResult = [1, 0];
    globalThis.fetch = async () => { fetchCount++; return Response.json({ result: redisResult }); };
  `);
  runtime.evaluate(compile('./requestLifetime.ts'));
  runtime.evaluate(`globalThis.lifetimeModule = exports; globalThis.exports = {};
    globalThis.require = () => lifetimeModule;`);
  runtime.evaluate(compile('./publicApiGuard.ts'));
  const invoke = `exports.publicApiGuard(new Request('https://app.example/api/context', {
    method: 'POST', headers: { 'x-real-ip': '203.0.113.8' }
  }))`;
  expect(runtime.evaluate('typeof AbortSignal.any')).toBe('undefined');
  expect(await runtime.evaluate(invoke)).toBeUndefined();
  expect(runtime.evaluate('fetchCount')).toBe(1);
  runtime.evaluate('redisResult = [0, 60]');
  const blocked = await runtime.evaluate(invoke);
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get('retry-after')).toBe('60');
  runtime.evaluate("fetch = async () => { throw new Error('offline'); }");
  expect((await runtime.evaluate(invoke)).status).toBe(503);
});
