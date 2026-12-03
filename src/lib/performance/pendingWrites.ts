/** Only adjacent identical in-flight requests are shared. A → B → A remains three writes. */
export class PendingWrites<T> {
  private latest = new Map<string, { key: string; promise: Promise<T> }>();

  async run(scope: string, key: string, send: () => Promise<T>): Promise<T> {
    const previous = this.latest.get(scope);
    if (previous?.key === key) return structuredClone(await previous.promise);
    const entry = { key, promise: Promise.resolve().then(send) };
    this.latest.set(scope, entry);
    try { return structuredClone(await entry.promise); } finally {
      if (this.latest.get(scope) === entry) this.latest.delete(scope);
    }
  }
}
