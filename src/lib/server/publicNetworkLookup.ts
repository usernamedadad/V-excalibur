import { lookup } from 'node:dns';
import type { LookupFunction } from 'node:net';
import { isPrivateNetworkAddress } from './validation';

/** Validate the exact DNS answers returned to the socket, including every
 * address when Node's connection layer requests IPv4/IPv6 alternatives. */
export function publicNetworkLookup(errorMessage: string, allowLocalDevelopment = false): LookupFunction {
  return (hostname, options, callback) => {
    const local = allowLocalDevelopment && process.env.NODE_ENV !== 'production'
      && ['localhost', '127.0.0.1', '::1'].includes(hostname);
    lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) return callback(error, '', 4);
      if (!addresses.length || !local && addresses.some(result => isPrivateNetworkAddress(result.address))) {
        return callback(new Error(errorMessage), '', 4);
      }
      const family = typeof options === 'number' ? options : options.family;
      const choices = addresses.filter(result => !family || result.family === family);
      if (!choices.length) return callback(new Error(errorMessage), '', 4);
      if (typeof options === 'object' && options.all) return callback(null, choices);
      callback(null, choices[0].address, choices[0].family);
    });
  };
}
