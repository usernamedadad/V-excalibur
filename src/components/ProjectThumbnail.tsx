"use client";

import { useEffect, useRef, useState } from "react";
import { Code2, LoaderCircle, Workflow } from "lucide-react";
import type { ProjectRecord } from "@/lib/shared/types";
import { renderProjectThumbnail } from "@/lib/performance/projectThumbnail";

export default function ProjectThumbnail({ project, className = "" }: { project: ProjectRecord; className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [loading, setLoading] = useState(false);
  const mode = project.lastMode;
  const hasContent = Boolean(project.mermaidCode?.trim()) || Boolean(project.excalidrawData?.elements?.length) || Boolean(project.diagramDocument?.projections.drawio?.xml);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || inView) return;
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView || !hasContent) return;
    let cancelled = false;
    setSvgMarkup("");
    setLoading(true);

    const render = async () => {
      try {
        const markup = await renderProjectThumbnail(project);
        if (!cancelled) {
          setSvgMarkup(markup);
        }
      } catch {
        if (!cancelled) setSvgMarkup("");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void render();
    return () => { cancelled = true; };
  }, [hasContent, inView, project]);

  return (
    <div ref={rootRef} title="打开项目编辑图表" className={`project-thumbnail project-thumbnail--${mode} relative flex min-w-0 items-center justify-center overflow-hidden ${className}`}>
      {svgMarkup ? <div className="project-thumbnail-svg" dangerouslySetInnerHTML={{ __html: svgMarkup }} /> : loading ? <LoaderCircle className="size-5 animate-spin text-slate-300" /> : <FallbackIcon mode={mode} />}
    </div>
  );
}

function FallbackIcon({ mode }: { mode: ProjectRecord["lastMode"] }) {
  const Icon = mode === "mermaid" ? Code2  : Workflow;
  return <span className="grid size-11 place-items-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300"><Icon className="size-5" /></span>;
}
