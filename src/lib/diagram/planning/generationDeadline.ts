/** One deadline for the whole generation, including response body and compilation. */
export function createGenerationDeadline(controller: AbortController, timeoutMs: number) {
  const startedAt = Date.now();
  let timedOut = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const expire = () => {
    if (controller.signal.aborted || disposed) return;
    timedOut = true;
    controller.abort();
  };
  const update = (totalMs: number) => {
    clear();
    if (disposed || controller.signal.aborted) return;
    const remaining = totalMs - (Date.now() - startedAt);
    if (remaining <= 0) expire();
    else timer = setTimeout(expire, remaining);
  };
  controller.signal.addEventListener("abort", clear, { once: true });
  update(timeoutMs);
  return {
    update,
    get timedOut() { return timedOut; },
    dispose() {
      disposed = true;
      clear();
      controller.signal.removeEventListener("abort", clear);
    },
  };
}
