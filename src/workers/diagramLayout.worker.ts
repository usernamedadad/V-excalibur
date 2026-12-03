/// <reference lib="webworker" />

import { runElkLayout } from "@/lib/diagram/layout/elkAdapter";
import type { LayoutGraph } from "@/lib/diagram/layout/types";

self.onmessage = async (event: MessageEvent<LayoutGraph>) => {
  try {
    const graph = await runElkLayout(event.data);
    self.postMessage({ success: true, graph });
  } catch (error) {
    const message = error instanceof Error ? error.message : "图表布局失败";
    self.postMessage({ success: false, message });
  }
};

export {};
