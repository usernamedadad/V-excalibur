let pending: Promise<unknown> = Promise.resolve();

/** Mermaid configuration is global. Keep initialize + render in the same serial job. */
export function enqueueMermaidRender<T>(render: () => Promise<T>): Promise<T> {
  const result = pending.then(render, render);
  pending = result.then(() => undefined, () => undefined);
  return result;
}
