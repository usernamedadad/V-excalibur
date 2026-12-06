import { waitForRetry } from './requestLifetime';

/** Retry only a failed connection, never an ambiguous POST reset or a content stream. */
export function isTransientModelConnection(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause as { code?: string; syscall?: string; errors?: unknown[] } | undefined;
  const code = (error as Error & { code?: string }).code || cause?.code;
  if (code && ['EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)) return true;
  if(code==='ETIMEDOUT')return ((error as Error & {syscall?:string}).syscall || cause?.syscall)==='connect';
  if (cause?.errors?.length) return cause.errors.every(isTransientModelConnection);
  return false;
}

export async function retryModelConnection<T>(send: () => Promise<T>, signal: AbortSignal, beforeSend?:()=>Promise<void>|void): Promise<T> {
  // Reservations are non-idempotent Redis transactions, not network sends to retry.
  await beforeSend?.();
  try { return await send(); }
  catch (error) {
    if (signal.aborted || !isTransientModelConnection(error)) throw error;
    await waitForRetry(250, signal);
    signal.throwIfAborted();
    await beforeSend?.();
    return send();
  }
}
