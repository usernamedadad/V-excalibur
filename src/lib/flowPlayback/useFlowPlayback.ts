"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { DRAWING_PREFERENCES_CHANGED, readDrawingPreferences } from "@/lib/drawingPreferences";

function subscribe(notify: () => void) {
  window.addEventListener(DRAWING_PREFERENCES_CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(DRAWING_PREFERENCES_CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
}

const getDefault = () => readDrawingPreferences().flowAnimation === true;
const serverDefault = () => false;

export function useFlowPlayback(enabled: boolean, autoPlay=false) {
  const saved = useSyncExternalStore(subscribe, getDefault, serverDefault);
  const reduced=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const preference=!reduced&&(saved||autoPlay);
  const [override, setOverride] = useState<{ preference: boolean; playing: boolean }>();
  const [replayVersion,setReplayVersion]=useState(0);
  const stop = useCallback(() => setOverride(previous => previous?.preference===preference&&!previous.playing
    ? previous : { preference, playing: false }), [preference]);
  if (override && override.preference !== preference) setOverride(undefined);
  const playing = override?.preference === preference ? override.playing : preference;
  return {
    playing: enabled && playing,
    stop,
    toggle: () => setOverride({ preference, playing: !playing }),
    replayVersion,
    restart:()=>{setOverride({preference,playing:true});setReplayVersion(value=>value+1);},
  };
}
