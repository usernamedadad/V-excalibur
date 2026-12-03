export interface RoutingCallProfile {
  name: string;
  calls: number;
  inclusiveMs: number;
  selfMs: number;
}

interface Frame { childrenMs: number }
interface Session {
  rows: Map<string, RoutingCallProfile>;
  stack: Frame[];
}
let active: Session | undefined;

/** Routing is synchronous. Scope is restored even on failure; nothing is serialized into options. */
export function profileRouting<T>(run: () => T, receive?: (rows: RoutingCallProfile[]) => void): T {
  if (!receive) return run();
  const previous = active;
  const session: Session = { rows: new Map(), stack: [] };
  active = session;
  try { return run(); } finally {
    active = previous;
    receive([...session.rows.values()]);
  }
}

export function routingCall<Args extends unknown[], Result>(name: string, run: (...args: Args) => Result) {
  return (...args: Args): Result => {
    const session = active;
    if (!session) return run(...args);
    const frame: Frame = { childrenMs: 0 };
    session.stack.push(frame);
    const started = performance.now();
    try { return run(...args); } finally {
      const elapsed = performance.now() - started;
      session.stack.pop();
      const parent = session.stack.at(-1);
      if (parent) parent.childrenMs += elapsed;
      const row = session.rows.get(name) ?? { name, calls: 0, inclusiveMs: 0, selfMs: 0 };
      row.calls++;
      row.inclusiveMs += elapsed;
      row.selfMs += elapsed - frame.childrenMs;
      session.rows.set(name, row);
    }
  };
}
