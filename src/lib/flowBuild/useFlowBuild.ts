"use client";

import { useLayoutEffect, useMemo } from "react";
import { FlowBuildController } from "./controller";

export function reducedFlowMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}
export function useFlowBuild(scope: string) {
  const controller = useMemo(() => new FlowBuildController(scope), [scope]);
  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stopAnimation = () => { if (!controller.getSnapshot().live) controller.stop(); };
    const change = () => { if (media.matches) stopAnimation(); };
    window.addEventListener("resize", stopAnimation);
    window.addEventListener("pagehide", controller.stop);
    media.addEventListener("change", change);
    return () => {
      controller.stop(); window.removeEventListener("resize", stopAnimation);
      window.removeEventListener("pagehide", controller.stop); media.removeEventListener("change", change);
    };
  }, [controller]);
  // Only the lightweight status control subscribes. Phase changes must not
  // rerender the complete editor or disturb its in-flight input/selection.
  return { controller };
}
