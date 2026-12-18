type TimerRef = { current: number | null };

export function cancelSceneSave(timer: TimerRef) {
  if (timer.current !== null) window.clearTimeout(timer.current);
  timer.current = null;
}

export function scheduleSceneSave(timer: TimerRef, revision: string, previous: string, save: () => void) {
  // Undo can restore the saved revision while an intermediate edit is still pending.
  cancelSceneSave(timer);
  if (revision === previous) return;
  timer.current = window.setTimeout(() => {
    timer.current = null;
    save();
  }, 700);
}
