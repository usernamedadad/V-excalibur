"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

import FlowPlaybackControls from "@/components/flowPlayback/FlowPlaybackControls";
import { useFlowPlayback } from "@/lib/flowPlayback/useFlowPlayback";
import { EditorFlowControls } from "@/components/editor/EditorCanvasSlot";


const edgeSelector = "path.flowchart-link[data-edge='true'][d]:not(.edge-thickness-invisible)";

function visibleConnector(edge: SVGPathElement) {
  const style = getComputedStyle(edge);
  return style.display !== "none" && style.visibility === "visible"
    && Number(style.opacity) > 0 && Number(style.strokeOpacity) > 0 && parseFloat(style.strokeWidth) > 0
    && style.stroke !== "none" && style.stroke !== "transparent" && !/rgba\([^)]*,\s*0\)/.test(style.stroke);
}

export default function MermaidFlowPlayback({ host, markup, en, disabled }: {
  host: RefObject<HTMLDivElement | null>; markup: string; en: boolean; disabled?: boolean;
}) {
  const [count, setCount] = useState(0);
  const { playing, toggle } = useFlowPlayback(!disabled);
  useLayoutEffect(() => {
    const svg = host.current?.querySelector("svg");
    const edges = svg ? Array.from(svg.querySelectorAll<SVGPathElement>(edgeSelector)).filter(visibleConnector) : [];
    setCount(edges.length);
    if (!playing) return;
    for (const edge of edges) {
      edge.classList.add("flow-preview-path");
      edge.setAttribute("data-flow-preview", "");
      if (edge.hasAttribute("marker-start") && !edge.hasAttribute("marker-end")) edge.setAttribute("data-flow-reverse", "true");
    }
    return () => edges.forEach(edge => {
      edge.classList.remove("flow-preview-path");
      edge.removeAttribute("data-flow-preview");
      edge.removeAttribute("data-flow-reverse");
    });
  }, [host, markup, playing]);

  return (
    <EditorFlowControls>
      <FlowPlaybackControls en={en} disabled={disabled} hasConnectors={count > 0} playing={playing && count > 0} onToggle={toggle} />
    </EditorFlowControls>
  );
}
