import { Agent } from 'undici';
import { publicNetworkLookup } from './publicNetworkLookup';

export const referenceLookup = publicNetworkLookup('链接地址不受支持');
export const referenceDispatcher = new Agent({
  maxOrigins: 128, connections: 2, keepAliveTimeout: 10_000,
  headersTimeout: 15_000, bodyTimeout: 15_000,
  connect: { lookup: referenceLookup, timeout: 15_000 },
});
