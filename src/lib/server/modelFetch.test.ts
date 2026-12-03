import { afterEach, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns';
import { modelFetch, modelLookup } from './modelFetch';
import { validateLlmBaseUrl } from './validation';

vi.mock('node:dns', () => ({ lookup: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

it.each(['https://[::1]/v1', 'https://[fd00::1]/v1', 'https://[fe90::1]/v1',
  'https://[::ffff:7f00:1]/v1', 'https://100.64.0.1/v1', 'https://0.1.2.3/v1',
  'https://127.1/v1', 'https://service.localhost/v1', 'https://198.18.0.1/v1'])('blocks private target %s before sending credentials', async address => {
  vi.stubEnv('NODE_ENV', 'production'); const send = vi.fn(); vi.stubGlobal('fetch', send);
  expect(validateLlmBaseUrl(address)).toBeNull();
  await expect(modelFetch(address, { headers: { Authorization: 'Bearer user-key' } })).rejects.toThrow('INVALID_MODEL_CONFIG');
  expect(send).not.toHaveBeenCalled();
});

it('keeps arbitrary public model hosts and applies the guarded dispatcher to discovery and streams', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const send = vi.fn().mockResolvedValue(new Response('ok')); vi.stubGlobal('fetch', send);
  await modelFetch('https://fcdn.custom-provider.example/v1/chat/completions', { method: 'POST', body: '{}', headers: { Authorization: 'Bearer supplied-key' } });
  expect(send.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{}', redirect: 'manual', headers: { Authorization: 'Bearer supplied-key' } });
  expect(send.mock.calls[0][1].dispatcher).toBeDefined();
});

it('does not resend credentials, a prompt or model listing to a redirect location', async () => {
  const cancel = vi.fn().mockResolvedValue(undefined);
  const response = { status: 307, headers: new Headers({ location: 'https://127.0.0.1/private' }), body: { cancel } };
  const send = vi.fn().mockResolvedValue(response); vi.stubGlobal('fetch', send);
  await expect(modelFetch('https://api.public.example/v1', { headers: { Authorization: 'Bearer key' }, body: 'private-prompt' }))
    .rejects.toThrow('重定向');
  expect(send).toHaveBeenCalledTimes(1); expect(cancel).toHaveBeenCalledTimes(1);
});

it('validates every DNS answer at socket lookup, including mixed and changed answers', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const answers = [[{ address: '8.8.8.8', family: 4 }], [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }],
    [{ address: '::ffff:7f00:1', family: 6 }]];
  for (const rows of answers) {
    vi.mocked(lookup).mockImplementation((...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, values: { address: string; family: number }[]) => void;
      callback(null, rows); return undefined as never;
    });
    const callback = vi.fn(); modelLookup('public.example', { all: true }, callback);
    if (rows.length === 1 && rows[0].address === '8.8.8.8') expect(callback).toHaveBeenCalledWith(null, rows);
    else expect(callback.mock.calls[0][0]).toBeInstanceOf(Error);
  }
});
