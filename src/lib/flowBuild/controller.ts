import { flowTimeline, type FlowItem, type FlowPhase, type FlowTimeline } from "./timeline";

export interface FlowTicket { id: number; scope: string }
export interface FlowSnapshot { status: "idle" | "preparing" | "playing"; phase?: FlowPhase; runId: number; live?: boolean; elementCount?: number; modelStarted?: boolean }
export interface FlowPresentation {
  timeline?: FlowTimeline;
  items: FlowItem[];
  animate: (cue: { id: string; role: FlowItem["role"]; at: number; duration: number }, total: number) => (() => void);
  dispose: () => void;
}

/** Owns timing/cancellation only. Never owns editor data, persistence or model work. */
export class FlowBuildController {
  private sequence = 0;
  private snapshot: FlowSnapshot = { status: "idle", runId: 0 };
  private listeners = new Set<() => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private cleanups: Array<() => void> = [];
  constructor(readonly scope: string) {}
  getSnapshot = () => this.snapshot;
  subscribe = (callback: () => void) => { this.listeners.add(callback); return () => { this.listeners.delete(callback); }; };
  current(ticket: FlowTicket) { return ticket.scope === this.scope && ticket.id === this.sequence; }
  own(ticket: FlowTicket, dispose: () => void) {
    if (this.current(ticket)) this.cleanups.push(dispose);
    else dispose();
  }
  reserve() { this.stop(); return { id: this.sequence, scope: this.scope }; }
  beginLive(ticket: FlowTicket) {
    if (this.current(ticket)) this.publish({ status: "preparing", runId: ticket.id, live: true });
  }
  receiveLive(ticket: FlowTicket) {
    if (this.current(ticket)) this.publish({ ...this.snapshot, modelStarted: true });
  }
  applyLive(ticket: FlowTicket, elementCount?: number) {
    if (this.current(ticket)) this.publish({ status: "playing", phase: "Reveal", runId: ticket.id, live: true, elementCount });
  }
  prepare(ticket: FlowTicket) {
    if (!this.current(ticket)) return false;
    this.publish({ status: "preparing", runId: ticket.id });
    if (!this.current(ticket)) return false;
    this.schedule(() => { if (this.current(ticket)) this.stop(); }, 5000); // Never mask a canvas indefinitely.
    return true;
  }
  start(ticket: FlowTicket, presentation: FlowPresentation, reducedMotion = false) {
    if (!this.current(ticket) || this.snapshot.status !== "preparing") {
      presentation.dispose();
      return false;
    }
    if (reducedMotion) {
      presentation.dispose();
      this.stop();
      return false;
    }
    this.clearTimers();
    this.cleanups.push(presentation.dispose);
    const timeline = presentation.timeline ?? flowTimeline(presentation.items);
    if (!timeline.cues.length) { this.stop(); return false; }
    try {
      for (const cue of timeline.cues) this.cleanups.push(presentation.animate(cue, timeline.duration));
      this.publish({ status: "playing", phase: timeline.phases[0]?.phase || "Ghost", runId: ticket.id });
      if (!this.current(ticket)) return false;
      for (const step of timeline.phases.slice(1)) this.schedule(() => {
        if (this.current(ticket)) this.publish({ status: "playing", phase: step.phase, runId: ticket.id });
      }, step.at);
      this.schedule(() => { if (this.current(ticket)) this.stop(); }, timeline.duration);
      return true;
    } catch { this.stop(); return false; }
  }
  stop = () => {
    ++this.sequence;
    this.clearTimers();
    const cleanups = this.cleanups.splice(0).reverse();
    for (const dispose of cleanups) { try { dispose(); } catch { /* Presentation failure never mutates editor data. */ } }
    if (this.snapshot.status !== "idle") this.publish({ status: "idle", runId: this.sequence });
  };
  private publish(snapshot: FlowSnapshot) { this.snapshot = snapshot; this.listeners.forEach(notify => notify()); }
  private clearTimers() { this.timers.forEach(clearTimeout); this.timers.clear(); }
  private schedule(work: () => void, ms: number) {
    const timer = setTimeout(() => { this.timers.delete(timer); work(); }, ms);
    this.timers.add(timer);
  }
}
