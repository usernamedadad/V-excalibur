/** A single transport deadline, retained until the response body is finished. */
export function createRequestLifetime(
  signal: AbortSignal | undefined, timeout: number, timeoutMessage = "AI 响应超时，请稍后重试",
) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(new DOMException("The operation was aborted", "AbortError"));
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => {
    controller.abort(new DOMException(timeoutMessage, "TimeoutError"));
  }, timeout);
  return {
    signal: controller.signal,
    abort,
    dispose() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    },
  };
}

export function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted", "AbortError"));
      return;
    }
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("The operation was aborted", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export function protectResponseStream(
  body: ReadableStream<Uint8Array>,
  lifetime: ReturnType<typeof createRequestLifetime>,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let ended = false;
  let output: ReadableStreamDefaultController<Uint8Array>;
  let cancellation: Promise<void> | undefined;
  const dispose = () => {
    lifetime.signal.removeEventListener("abort", abort);
    lifetime.dispose();
  };
  const cancelReader = (reason: unknown) => {
    cancellation = reader.cancel(reason).catch(() => {}).finally(() => reader.releaseLock());
    return cancellation;
  };
  const abort = () => {
    if (ended) return;
    ended = true;
    dispose();
    output.error(lifetime.signal.reason);
    void cancelReader(lifetime.signal.reason);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      output = controller;
      lifetime.signal.addEventListener("abort", abort, { once: true });
      if (lifetime.signal.aborted) abort();
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (ended) return;
        if (!done) {
          controller.enqueue(value);
          return;
        }
        ended = true;
        dispose();
        reader.releaseLock();
        controller.close();
      } catch (error) {
        if (ended) return;
        ended = true;
        dispose();
        lifetime.abort();
        controller.error(error);
        await cancelReader(error);
      }
    },
    cancel(reason) {
      if (ended) return cancellation;
      ended = true;
      dispose();
      lifetime.abort();
      return cancelReader(reason);
    },
  }, { highWaterMark: 0 });
}
