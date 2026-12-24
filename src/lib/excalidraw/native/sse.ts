/** Decode one SSE frame identically for the client and the accounting tap. */
export function sseData(frame:string):string {
  return frame.split("\n").filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).trimStart()).join("\n");
}
/** Shared framing handles UTF-8 and SSE split at arbitrary network boundaries. */
export async function* readSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      buffer = buffer.replaceAll("\r\n", "\n");
      if (buffer.length > 3_000_000) throw new Error("流式响应过大");
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      if (done && buffer.trim()) { frames.push(buffer); buffer = ""; }
      for (const frame of frames) {
        const data = sseData(frame);
        if(data.trim()==='[DONE]'){yield '[DONE]';return;}
        if (data) yield data;
      }
      if (done) break;
    }
    signal?.throwIfAborted();
  } finally {
    signal?.removeEventListener("abort", abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
