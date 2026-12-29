import { isIP } from 'node:net';
import { Agent } from 'undici';
import { isPrivateNetworkAddress, validateLlmBaseUrl } from './validation';
import { experienceFreeModelId } from './experience/modelPolicy';
import { freeOpenRouterRequest } from './experience/openRouter';
import { publicNetworkLookup } from './publicNetworkLookup';

/** The validated answers are the answers used by the socket, not a separate
 * preflight lookup that can be changed between validation and connection. */
export const modelLookup = publicNetworkLookup('INVALID_MODEL_CONFIG', true);

const dispatcher = new Agent({ maxOrigins: 128, connections: 32, keepAliveTimeout: 5_000,
  headersTimeout: 0, bodyTimeout: 180_000, connect: { lookup: modelLookup, timeout: 15_000 } });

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
