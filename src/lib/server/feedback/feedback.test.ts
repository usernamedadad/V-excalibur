import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scryptSync } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
const cache = vi.hoisted(() => new Map<string, string>());
const mocks = vi.hoisted(() => ({ eval: vi.fn() }));
vi.mock('@/lib/redis', () => ({ getRedisClient: () => ({
  eval: mocks.eval, get: async (key: string) => cache.get(key),
  set: async (key: string, value: string) => { cache.set(key, value); },
  del: async (key: string) => { cache.delete(key); },
}) }));
import { POST as submit, GET as config } from '@/app/api/feedback/route';
import { POST as login, DELETE as logout } from '@/app/api/feedback/admin/session/route';
import { GET as list, PATCH as update } from '@/app/api/feedback/admin/items/route';
import { GET as image } from '@/app/api/feedback/admin/image/route';
import { ADMIN_COOKIE, createAdminSession, requireAdmin } from './security';

let directory: string;
const password = 'test-only-password-not-a-real-credential';
const base = 'https://example.com';
const headers = { origin: base, 'x-real-ip': '203.0.113.12' };
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'vex-feedback-'));
  vi.stubEnv('FEEDBACK_STORAGE_DIR', directory); vi.stubEnv('FEEDBACK_ENABLED', 'true');
  vi.stubEnv('FEEDBACK_SESSION_SECRET', 'fixture-secret-at-least-thirty-two-characters');
  const salt = 'ab'.repeat(16); vi.stubEnv('FEEDBACK_PASSWORD_HASH', salt + ':' + scryptSync(password, salt, 64).toString('hex'));
  vi.stubEnv('PUBLIC_API_TRUSTED_IP_HEADER', 'x-real-ip'); vi.stubEnv('NODE_ENV', 'production');
  cache.clear(); mocks.eval.mockResolvedValue(1);
});
afterEach(async () => { vi.unstubAllEnvs(); vi.clearAllMocks(); await rm(directory, { recursive: true, force: true }); });
async function adminHeaders() { return { ...headers, cookie: ADMIN_COOKIE + '=' + await createAdminSession() }; }

it('never exposes content or screenshots through public endpoints and denies unauthenticated reads', async () => {
  expect(await (await config()).json()).toEqual({ enabled: true });
  expect((await list(new Request(base + '/api/feedback/admin/items'))).status).toBe(401);
  expect((await image(new Request(base + '/api/feedback/admin/image?id=../../app.env'))).status).toBe(401);
  expect(await readdir(directory)).toEqual([]);
});

it('logs in with a secure expiring cookie, rejects incorrect passwords and revokes logout sessions', async () => {
  const request = (value: string) => new Request(base + '/api/feedback/admin/session', { method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ password: value }) });
  expect((await login(request('wrong'))).status).toBe(401);
  const response = await login(request(password)); expect(response.status).toBe(200);
  const cookie = response.headers.get('set-cookie')!;
  expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('Secure'); expect(cookie).toContain('SameSite=Strict');
  expect(cookie).not.toContain(password);
  const req = new Request(base + '/api/feedback/admin/session', { headers: { ...headers, cookie: cookie.split(';')[0] } });
  await expect(requireAdmin(req)).resolves.toBeUndefined();
  await logout(new Request(req, { method: 'DELETE' }));
  await expect(requireAdmin(req)).rejects.toMatchObject({ status: 401 });
});

it('privately persists text and sanitized screenshots, and saves processing status', async () => {
  const form = new FormData(); form.set('content', '<script>test</script>：按钮点不动'); form.set('contact', 'test@example.com'); form.set('page', '/');
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#3355ff' } }).png().toBuffer();
  form.set('screenshot', new File([new Uint8Array(png)], 'screenshot.png', { type: 'image/png' }));
  const response = await submit(new Request(base + '/api/feedback', { method: 'POST', headers, body: form }));
  expect(response.status).toBe(201); expect(await response.json()).toEqual({ success: true });
  const auth = await adminHeaders();
  const result = await (await list(new Request(base + '/api/feedback/admin/items', { headers: auth }))).json();
  expect(result.items).toHaveLength(1); const item = result.items[0];
  expect(item).toMatchObject({ state: 'pending', screenshot: true, contact: 'test@example.com' });
  const picture = await image(new Request(base + '/api/feedback/admin/image?id=' + item.id, { headers: auth }));
  expect(picture.headers.get('cache-control')).toBe('private, no-store');
  expect((await sharp(Buffer.from(await picture.arrayBuffer())).metadata()).format).toBe('jpeg');
  expect((await update(new Request(base + '/api/feedback/admin/items', { method: 'PATCH', headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ id: item.id, state: 'done' }) }))).status).toBe(200);
  expect((await (await list(new Request(base + '/api/feedback/admin/items', { headers: auth }))).json()).items[0].state).toBe('done');
});

it('rejects cross-site writes, script images and excessive submissions without storing records', async () => {
  const form = () => { const f = new FormData(); f.set('content', 'a valid feedback message'); f.set('screenshot', new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' })); return f; };
  expect((await submit(new Request(base + '/api/feedback', { method: 'POST', headers: { ...headers, origin: 'https://evil.example' }, body: form() }))).status).toBe(403);
  expect((await submit(new Request(base + '/api/feedback', { method: 'POST', headers, body: form() }))).status).toBe(422);
  mocks.eval.mockResolvedValueOnce(0);
  expect((await submit(new Request(base + '/api/feedback', { method: 'POST', headers, body: form() }))).status).toBe(429);
  expect(await readdir(directory)).toEqual([]);
});

it('fails closed when feedback is disabled, Redis fails or a screenshot path is forged', async () => {
  const auth = await adminHeaders();
  expect((await image(new Request(base + '/api/feedback/admin/image?id=../../app.env', { headers: auth }))).status).toBe(404);
  mocks.eval.mockRejectedValueOnce(Error('offline'));
  expect((await list(new Request(base + '/api/feedback/admin/items', { headers: auth }))).status).toBe(503);
  vi.stubEnv('FEEDBACK_ENABLED', 'false');
  expect(await (await config()).json()).toEqual({ enabled: false });
  expect((await list(new Request(base + '/api/feedback/admin/items', { headers: auth }))).status).toBe(503);
});
