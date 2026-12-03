import type { FlowPresentation } from "./controller";
import type { FlowCue, FlowRole } from "./timeline";

export interface FlowDomTarget { id: string; role: FlowRole; element: Element; trace?: boolean }
/** WAAPI effects never enter SVG attributes, XML, original geometry or undo history. */
export function domPresentation(targets: FlowDomTarget[], dispose = () => {}): FlowPresentation {
  const byId = new Map(targets.map(target => [target.id, target]));
  return { items: targets.map(({ id, role }) => ({ id, role })), dispose,
    animate: (cue: FlowCue, total: number) => {
      const target = byId.get(cue.id)!;
      const effects: Animation[] = [];
      const from = cue.at / total, to = (cue.at + cue.duration) / total;
      const opacity = Number(getComputedStyle(target.element).opacity);
      const finalOpacity = Number.isFinite(opacity) ? opacity : 1;
      const ghost = target.role === "node" ? finalOpacity * 0.08 : 0;
      try {
        effects.push(target.element.animate([
          { opacity: ghost, offset: 0 }, { opacity: ghost, offset: from },
          { opacity: finalOpacity, offset: to }, { opacity: finalOpacity, offset: 1 },
        ], { duration: total, fill: "both", easing: "linear" }));
        if (target.trace) tracePaths(target.element, from, to, total, effects);
      } catch (error) { effects.forEach(effect => effect.cancel()); throw error; }
      return () => effects.forEach(effect => effect.cancel());
    } };
}

function tracePaths(element: Element, from: number, to: number, total: number, effects: Animation[]) {
  // Preserve intentional dashed/dotted styles rather than replacing them with a solid pen trace.
  const candidates = Array.from(element.querySelectorAll<SVGPathElement>('path[stroke]'));
  if (element.matches('path[stroke]')) candidates.unshift(element as SVGPathElement);
  const paths = candidates.filter(path => path.getAttribute("stroke") !== "none"
    && !path.hasAttribute("stroke-dasharray")
    && (!getComputedStyle(path).strokeDasharray || getComputedStyle(path).strokeDasharray === "none"));
  for (const path of paths) {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length < 1) continue;
    effects.push(path.animate([
      { strokeDasharray: `${length} ${length}`, strokeDashoffset: length, offset: 0 },
      { strokeDasharray: `${length} ${length}`, strokeDashoffset: length, offset: from },
      { strokeDasharray: `${length} ${length}`, strokeDashoffset: 0, offset: to },
      { strokeDasharray: `${length} ${length}`, strokeDashoffset: 0, offset: 1 },
    ], { duration: total, fill: "both", easing: "linear" }));
  }
}
