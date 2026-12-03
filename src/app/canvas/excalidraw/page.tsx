"use client";

import { Suspense } from "react";
import "@excalidraw/excalidraw/index.css";
import ExcalidrawWorkspace from "./components/ExcalidrawWorkspace";
import { useSearchParams } from "next/navigation";

export default function ExcalidrawPage() {
  return (
    
      <Suspense fallback={<ExcalidrawLoading />}>
        <ExcalidrawProjectBoundary />
      </Suspense>
    
  );
}

function ExcalidrawProjectBoundary() {
  const params = useSearchParams();
  return <ExcalidrawWorkspace key={`${params.get("project") || "new"}:${params.get('draft') || ''}`} />;
}

function ExcalidrawLoading() {
  return (
    <div className="flex h-screen items-center justify-center bg-white text-[#5c5c5c] dark:bg-[#1a1918] dark:text-[#b0c4de]">
      加载中...
    </div>
  );
}
