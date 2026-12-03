/** Bounded, in-memory exact-key cache. Failed work is retryable; results never share mutable state. */
export class ResultCache<T> {
  private entries = new Map<string, { promise: Promise<T>; bytes: number }>();
  private bytes = 0;

  constructor(private maxEntries = 24, private maxBytes = 8 * 1024 * 1024) {}

  async get(key: string, run: () => T | Promise<T>): Promise<T> {
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return structuredClone(await cached.promise);
    }
    const bytes = key.length * 2;
    if (bytes > this.maxBytes) return structuredClone(await run());
    const entry = { promise: Promise.resolve().then(run), bytes };
    this.entries.set(key, entry);
    this.bytes += bytes;
    this.trim();
    try {
      const value = await entry.promise;
      if (this.entries.get(key) === entry) {
        const resultBytes = JSON.stringify(value)?.length * 2 || 0;
        entry.bytes += resultBytes;
        this.bytes += resultBytes;
        this.trim();
      }
      return structuredClone(value);
    } catch (error) {
      if (this.entries.get(key) === entry) this.remove(key);
      throw error;
    }
  }

  clear() { this.entries.clear(); this.bytes = 0; }
  get size() { return this.entries.size; }
  get retainedBytes() { return this.bytes; }

  private remove(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= entry.bytes;
    this.entries.delete(key);
  }

  private trim() {
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      this.remove(this.entries.keys().next().value!);
    }
  }
}
