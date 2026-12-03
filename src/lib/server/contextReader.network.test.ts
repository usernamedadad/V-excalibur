import { afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { lookup } from 'node:dns';
import { referenceLookup } from './referenceTransport';
import { readReferenceUrl } from './contextReader';

vi.mock('node:dns', () => ({ lookup: vi.fn() }));
vi.mock('node:dns/promises', () => ({ lookup: vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]) }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

function answer(rows: { address: string; family: number }[]) {
  vi.mocked(lookup).mockImplementation((...args: unknown[]) => {
    const callback = args.at(-1) as (error: Error | null, rows: { address: string; family: number }[]) => void;
    callback(null, rows); return undefined as never;
  });
}

it.each([
  [], [{ address: '127.0.0.1', family: 4 }], [{ address: '::1', family: 6 }],
  [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }],
  [{ address: '::ffff:7f00:1', family: 6 }],
].map(rows => ({ rows })))('rejects non-public socket DNS answers: %j', ({ rows }) => {
  answer(rows); const callback = vi.fn();
  referenceLookup('public.example', { all: true }, callback);
  expect(callback.mock.calls[0][0]).toBeInstanceOf(Error);
});

it('passes the validated addresses directly to the socket callback', () => {
  const rows = [{ address: '8.8.8.8', family: 4 }]; answer(rows);
  const callback = vi.fn(); referenceLookup('public.example', { all: true }, callback);
  expect(callback).toHaveBeenCalledWith(null, rows);
});

it('still blocks loopback in development for reference URLs', () => {
  vi.stubEnv('NODE_ENV', 'development'); answer([{ address: '127.0.0.1', family: 4 }]);
  const callback = vi.fn(); referenceLookup('localhost', { all: true }, callback);
  expect(callback.mock.calls[0][0]).toBeInstanceOf(Error);
});

it('blocks a loopback connection even when the earlier DNS precheck returned a public IP', async () => {
  let reached = false;
  const server = createServer((_request, response) => { reached = true; response.end('private-marker'); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    answer([{ address: '127.0.0.1', family: 4 }]);
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing port');
    await expect(readReferenceUrl(`http://public.example:${address.port}`, new AbortController().signal)).rejects.toThrow();
    expect(lookup).toHaveBeenCalled();
    expect(reached).toBe(false);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
