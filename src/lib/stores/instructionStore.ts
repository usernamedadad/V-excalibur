"use client";
import { create } from 'zustand';
import type { EditorMode } from '../shared/types';
import { INSTRUCTION_COUNT_LIMIT, INSTRUCTION_LIMIT, parseSavedInstructions, SAVED_INSTRUCTIONS_KEY, type SavedInstruction } from '../savedInstructions';

interface InstructionState {
  saved: SavedInstruction[];
  loaded: boolean;
  selections: Record<string, SavedInstruction | undefined>;
  load: () => void;
  save: (instruction: SavedInstruction) => Promise<void>;
  remove: (id: string) => Promise<void>;
  refresh: () => void;
  choose: (scope: string, instruction?: SavedInstruction) => void;
  consume: (scope: string, expected?: SavedInstruction) => void;
}
function storedInstructions(): SavedInstruction[] {
  return parseSavedInstructions(JSON.parse(localStorage.getItem(SAVED_INSTRUCTIONS_KEY) || '[]'));
}
async function writeLocked(update: () => void) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    await navigator.locks.request(SAVED_INSTRUCTIONS_KEY, async () => update());
  } else update();
}
export const useInstructionStore = create<InstructionState>((set, get) => ({
  saved: [], loaded: false, selections: {},
  load: () => {
    if (get().loaded) return;
    let saved: SavedInstruction[] = [];
    try { saved = storedInstructions(); } catch { /* Keep the built-in available. */ }
    set({ saved, loaded: true });
  },
  refresh: () => {
    try {
      const saved = storedInstructions(), selections = { ...get().selections };
      Object.keys(selections).forEach(scope => {
        const active = selections[scope], previous = get().saved.find(item => item.id === active?.id);
        if (previous && active?.text === previous.text) {
          const updated = saved.find(item => item.id === active.id);
          if (updated) selections[scope] = updated; else delete selections[scope];
        }
      });
      set({ saved, selections });
    } catch { /* Keep the current list when storage cannot be read. */ }
  },
  save: async instruction => {
    if (!instruction.id.startsWith('user:') || !instruction.name.trim() || instruction.name.length > 80
      || !instruction.text.trim() || instruction.text.length > INSTRUCTION_LIMIT || instruction.description.length > 200) throw new Error('请填写名称和指令内容。 / Enter a name and instruction.');
    await writeLocked(() => {
      const saved = [...storedInstructions().filter(item => item.id !== instruction.id), { ...instruction,
        name: instruction.name.trim(), description: instruction.description.trim(), text: instruction.text.trim() }];
      if (saved.length > INSTRUCTION_COUNT_LIMIT) throw new Error('最多保存 40 条指令。 / Up to 40 saved instructions.');
      localStorage.setItem(SAVED_INSTRUCTIONS_KEY, JSON.stringify(saved));
      const selections = { ...get().selections };
      Object.keys(selections).forEach(scope => { if (selections[scope]?.id === instruction.id) selections[scope] = saved.find(item => item.id === instruction.id); });
      set({ saved, selections });
    });
  },
  remove: async id => writeLocked(() => {
    const saved = storedInstructions().filter(item => item.id !== id);
    localStorage.setItem(SAVED_INSTRUCTIONS_KEY, JSON.stringify(saved));
    const selections = { ...get().selections };
    Object.keys(selections).forEach(scope => { if (selections[scope]?.id === id) delete selections[scope]; });
    set({ saved, selections });
  }),
  choose: (scope, instruction) => set(state => {
    const selections = { ...state.selections };
    if (instruction) selections[scope] = { ...instruction }; else delete selections[scope];
    return { selections };
  }),
  consume: (scope, expected) => {
    const current = get().selections[scope];
    if (expected && current?.id === expected.id && current.text === expected.text) get().choose(scope);
  },
}));

export function instructionFor(scope: string, mode: EditorMode) {
  const instruction = useInstructionStore.getState().selections[scope];
  return instruction && (!instruction.mode || instruction.mode === mode) ? { ...instruction } : undefined;
}
export function finishInstruction(scope: string, instruction?: SavedInstruction) {
  useInstructionStore.getState().consume(scope, instruction);
}
export function carryInstruction(projectId: string, instruction?: SavedInstruction) {
  if (instruction) useInstructionStore.getState().choose(projectId, instruction);
}
