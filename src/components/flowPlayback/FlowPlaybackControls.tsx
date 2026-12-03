"use client";

import { Pause, Play,RotateCcw } from "lucide-react";
import "./flowPlayback.css";

export default function FlowPlaybackControls({ en, disabled, playing, onToggle, hasConnectors = true, motion=false,onRestart }: {
  en: boolean; disabled?: boolean; playing: boolean; onToggle: () => void; hasConnectors?: boolean;motion?:boolean;onRestart?:()=>void;
}) {
  const label = motion?(en?'Animation':'动画演示'):en ? "Flow preview" : "流向演示";
  const action = motion
    ? playing ? (en ? "Pause animation" : "暂停演示") : (en ? "Play animation" : "播放演示")
    : playing ? (en ? "Pause flow preview" : "暂停流向演示") : (en ? "Play flow preview" : "播放流向演示");
  const title = hasConnectors ? action : en ? "Add an arrow to preview flow" : "添加箭头后可演示流向";
  const Icon = playing ? Pause : Play;
  return <><button type="button" disabled={disabled || !hasConnectors} data-playing={playing && hasConnectors}
    className="editor-control flow-preview-toggle inline-flex h-8 items-center gap-1.5 whitespace-nowrap px-2 disabled:opacity-40"
    aria-label={hasConnectors ? action : title} title={title} aria-pressed={playing && hasConnectors} onClick={onToggle}>
    <Icon className="size-3.5" aria-hidden="true" />
    <span>{label}</span>
  </button>{motion&&onRestart&&<button type="button" disabled={disabled} onClick={onRestart}
    className="editor-control inline-flex size-8 items-center justify-center" title={en?'Replay animation':'重新播放动画'} aria-label={en?'Replay animation':'重新播放动画'}>
    <RotateCcw className="size-3.5" aria-hidden="true"/></button>}</>;
}
