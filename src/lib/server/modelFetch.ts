import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import type { LookupFunction } from 'node:net';
import { Agent } from 'undici';
import { isPrivateNetworkAddress, validateLlmBaseUrl } from './validation';
import { experienceFreeModelId } from './experience/modelPolicy';
import { freeOpenRouterRequest } from './experience/openRouter';

/** The validated answers are the answers used by the socket, not a separate
 * preflight lookup that can be changed between validation and connection. */
export const modelLookup: LookupFunction = (hostname, options, callback) => {
  const local = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(hostname);
  lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error, '', 4);
    if (!addresses.length || !local && addresses.some(result => isPrivateNetworkAddress(result.address))) {
      return callback(new Error('INVALID_MODEL_CONFIG'), '', 4);
    }
    const family = typeof options === 'number' ? options : options.family;
    const choices = addresses.filter(result => !family || result.family === family);
    if (!choices.length) return callback(new Error('模型地址没有可用的网络地址'), '', 4);
    if (typeof options === 'object' && options.all) return callback(null, choices);
    callback(null, choices[0].address, choices[0].family);
  });
};

const dispatcher = new Agent({ maxOrigins: 128, connections: 4, keepAliveTimeout: 10_000,
  headersTimeout: 0, bodyTimeout: 0, connect: { lookup: modelLookup, timeout: 15_000 } });

/** One credential-bearing model transport, for generation and discovery.
 * Redirects require the operator to supply the final API URL; credentials and
 * prompts are never forwarded to an unvalidated redirect target. */
export async function modelFetch(value: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(value);
  if (!validateLlmBaseUrl(url.href) || isIP(url.hostname.replace(/^\[|\]$/g, ''))
    && process.env.NODE_ENV === 'production' && isPrivateNetworkAddress(url.hostname.replace(/^\[|\]$/g, ''))) {
    throw new Error('INVALID_MODEL_CONFIG');
  }
  const freeModelId=experienceFreeModelId();
  const guarded=freeModelId ? freeOpenRouterRequest(url,init,freeModelId) : init;
  const response = await fetch(url.href, { ...guarded, redirect: 'manual', dispatcher } as RequestInit);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel().catch(() => {});
    throw new Error('模型地址发生重定向，请填写服务商提供的最终 API 地址');
  }
  return response;
}
