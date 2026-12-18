import { getCommonBounds } from "@excalidraw/excalidraw";
import { useLayoutEffect, useRef, useState } from "react";
import { ListChecks, LockKeyhole, Scan } from "lucide-react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ChangeKind, EditReview } from "../hooks/editReview";

const colors = { added: "#059669", modified: "#3868ed", removed: "#e04454" };

// Outlines are an overlay only. No comparison marks enter the scene, export or undo history.
function ChangeOutlines({ api, review }: { api: ExcalidrawImperativeAPI; review: EditReview }) {
  const layer = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const group = layer.current!;
    const sync = () => {
      const { scrollX, scrollY, zoom } = api.getAppState();
      group.setAttribute("transform", `scale(${zoom.value}) translate(${scrollX} ${scrollY})`);
    };
    sync();
    return api.onScrollChange(sync);
  }, [api]);
  return <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 size-full" fill="none">
    <g ref={layer}>
      {api.getSceneElements().map(element => {
        const kind = review.changes.get(element.id);
        if (!kind) return null;
        const [left, top, right, bottom] = getCommonBounds([element]);
        return <rect key={element.id} x={left - 6} y={top - 6} width={right - left + 12} height={bottom - top + 12}
          rx={8} stroke={colors[kind]} strokeWidth={2} vectorEffect="non-scaling-stroke"/>;
      })}
    </g>
  </svg>;
}

export default function EditReviewBar({ api, review, discard, en }: {
  api: ExcalidrawImperativeAPI;
  review: EditReview;
  discard: () => void;
  en: boolean;
}) {
  const [highlight, setHighlight] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const counts = { added: 0, modified: 0, removed: 0 };
  for (const kind of review.changes.values()) counts[kind]++;
  const names = en ? { added: "added", modified: "modified", removed: "removed" }
    : { added: "新增", modified: "修改", removed: "删除" };
  const label = en ? "Highlight changes in this view" : "高亮当前视图中的改动";
  return <>
    {highlight && <ChangeOutlines api={api} review={review}/>}
    <div className="edit-review-bar pointer-events-none absolute inset-x-2 bottom-3 z-40 flex justify-center md:bottom-14">
      <div role="group" aria-label={en ? "Review AI edits" : "核对 AI 修改"}
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 sm:gap-2 rounded-xl border border-zinc-200 bg-white p-1 sm:p-2 text-xs font-medium text-zinc-800 shadow-lg dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {(review.groups.length > 1 || review.groups[0]?.outside) && <div className="relative">
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            aria-label={en ? 'Choose changes' : '选择要应用的修改'}
            className="flex h-8 items-center gap-1 rounded-lg px-1.5 tabular-nums hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <ListChecks size={16}/>{review.accepted.size}/{review.groups.length}
          </button>
          {expanded && <div className="absolute bottom-full left-0 mb-3 max-h-[40vh] w-60 max-w-[72vw] overflow-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
            {review.groups.map(group => <label key={group.id}
              className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <input type="checkbox" checked={review.accepted.has(group.id)} disabled={group.locked}
                onChange={() => review.toggle(group.id)} className="accent-blue-600"/>
              <span className="min-w-0 flex-1 truncate" title={group.title}>{group.title}</span>
              {group.locked ? <LockKeyhole size={14} aria-label={en ? 'Locked' : '已锁定'}/>
                : group.outside && <span className="text-amber-700 dark:text-amber-300">{en ? 'Outside' : '选区外'}</span>}
            </label>)}
          </div>}
        </div>}
        <button type="button" title={label} aria-pressed={highlight} onClick={() => setHighlight(!highlight)}
          className="flex min-h-8 items-center gap-1 sm:gap-2 rounded-lg px-1.5 sm:px-2 tabular-nums hover:bg-zinc-100 aria-pressed:bg-blue-50 dark:hover:bg-zinc-800 dark:aria-pressed:bg-blue-950">
          <Scan size={15} aria-hidden="true"/><span className="sr-only">{label}</span>
          <span aria-hidden="true" className="sm:hidden">{review.changes.size}</span>
          {(Object.keys(counts) as ChangeKind[]).map(kind => counts[kind] > 0 && (
            <span key={kind} className="sr-only sm:not-sr-only sm:flex sm:items-center sm:gap-1">
              <span className="size-2 rounded-full" style={{ backgroundColor: colors[kind] }}/>
              {en ? `${counts[kind]} ${names[kind]}` : `${names[kind]} ${counts[kind]}`}
            </span>
          ))}
        </button>
        <div className="flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          {[true, false].map(original => (
            <button key={String(original)} type="button" aria-pressed={review.original === original}
              onClick={() => review.show(original)}
              className="h-8 rounded-md px-1.5 sm:px-2 hover:underline aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-zinc-600">
              {original ? (en ? "Original" : "原图") : (en ? "Edited" : "修改稿")}
            </button>
          ))}
        </div>
        <button type="button" onClick={discard} className="h-9 rounded-lg px-1.5 sm:px-2 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          {en ? "Discard" : "放弃"}
        </button>
        <button type="button" disabled={!review.changes.size} onClick={review.apply} className="h-9 rounded-lg bg-zinc-900 px-2 sm:px-3 text-white hover:opacity-80 disabled:opacity-40 dark:bg-white dark:text-zinc-900">
          {en ? "Apply" : "应用"}
        </button>
      </div>
    </div>
  </>;
}
