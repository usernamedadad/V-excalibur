import { afterEach, expect, it, vi } from 'vitest';
import { getRequestIp } from './rateLimit';

afterEach(() => vi.unstubAllEnvs());

it('uses the configured ingress identity rather than a caller-supplied forwarded chain', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER', 'cf-connecting-ip');
  const headers = { 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': '1.1.1.1, 9.9.9.9' };
  expect(getRequestIp(new Request('https://app.example/api/context', { headers }))).toBe('8.8.8.8');
  expect(getRequestIp(new Request('https://app.example/api/context', { headers: { 'x-forwarded-for': '1.1.1.1' } }))).toBe('unknown');
});

it('keeps production requests in one bucket when no ingress header is configured', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER', '');
  expect(getRequestIp(new Request('https://app.example/api/context', { headers: { 'x-real-ip': '1.1.1.1' } }))).toBe('unconfigured');
});

it('uses the platform-overwritten header on Vercel', () => {
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER', 'x-real-ip');
  expect(getRequestIp(new Request('https://app.example/api/context', {
    headers: { 'x-forwarded-for': '8.8.8.8', 'x-real-ip': '1.1.1.1' },
  }))).toBe('8.8.8.8');
});
