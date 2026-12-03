"use client";

import { useState } from "react";
import { Code2, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import CodeResponseDialog from "@/components/CodeResponseDialog";

export default function ExcalidrawSourceAction({ api, disabled, en }: {
  api: ExcalidrawImperativeAPI | null;
  disabled: boolean;
  en: boolean;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const label = en ? "Show Excalidraw source" : "显示 Excalidraw 源码";
  const open = async () => {
    if (!api || disabled || reading) return;
    setReading(true);
    try {
      const { serializeAsJSON } = await import("@excalidraw/excalidraw");
      setSource(serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local"));
    } catch {
      toast.error(en ? "Could not read canvas source." : "无法读取画布源码，请重试。");
    } finally {
      setReading(false);
    }
  };
  return <>
    <button type="button" className="editor-control editor-source-button" disabled={disabled || !api} aria-busy={reading}
      title={label} aria-label={label} onClick={() => void open()}>
      {reading ? <LoaderCircle size={18} className="animate-spin"/> : <Code2 size={18}/>}
    </button>
    {source !== null && <CodeResponseDialog code={source} language="Excalidraw JSON" durationMs={0}
      title={en ? "Excalidraw source" : "Excalidraw 源码"} followOutput={false} onClose={() => setSource(null)}/>}
  </>;
}
