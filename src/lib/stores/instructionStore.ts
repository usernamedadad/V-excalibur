"use client";
import { create } from 'zustand';
import type { EditorMode } from '../shared/types';
import { builtinInstructions, INSTRUCTION_COUNT_LIMIT, INSTRUCTION_LIMIT, parseSavedInstructions, SAVED_INSTRUCTIONS_KEY, type SavedInstruction, type HomeTemplateInstructionDraft } from '../savedInstructions';

type HomeTemplateSelection = Omit<HomeTemplateInstructionDraft, 'selected'>;

interface InstructionState {
  saved: SavedInstruction[];
  loaded: boolean;
  selections: Record<string, SavedInstruction | undefined>;
  homeTemplate?: HomeTemplateSelection;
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
      const template = get().homeTemplate;
      const homeTemplate = template?.previousSaved
        ? { ...template, previous: saved.find(item => item.id === template.previous?.id) } : template;
      set({ saved, selections, homeTemplate });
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
      const template = get().homeTemplate;
      const homeTemplate = template?.previous?.id === instruction.id
        ? { ...template, previous: saved.find(item => item.id === instruction.id), previousSaved: true } : template;
      set({ saved, selections, homeTemplate });
    });
  },
  remove: async id => writeLocked(() => {
    const saved = storedInstructions().filter(item => item.id !== id);
    localStorage.setItem(SAVED_INSTRUCTIONS_KEY, JSON.stringify(saved));
    const selections = { ...get().selections };
    Object.keys(selections).forEach(scope => { if (selections[scope]?.id === id) delete selections[scope]; });
    const template = get().homeTemplate;
    const homeTemplate = template?.previous?.id === id
      ? { ...template, previous: undefined } : template;
    set({ saved, selections, homeTemplate });
  }),
  choose: (scope, instruction) => set(state => {
    const selections = { ...state.selections };
    if (instruction) selections[scope] = { ...instruction }; else delete selections[scope];
    // The ordinary picker/close control is an explicit override, even when a
    // user edits the built-in and keeps its ID. Never reapply the preset.
    const homeTemplate = scope === 'home' && state.homeTemplate
      ? { ...state.homeTemplate, automatic: false, previous: undefined, previousSaved: undefined } : state.homeTemplate;
    return { selections, homeTemplate };
  }),
  consume: (scope, expected) => {
    const current = get().selections[scope];
    if (expected && current?.id === expected.id && current.text === expected.text) {
      if (scope === 'home' && get().homeTemplate) {
        if (get().homeTemplate?.automatic) clearHomeTemplateInstruction();
        else { get().choose(scope); set({ homeTemplate: undefined }); }
      } else get().choose(scope);
    }
  },
}));

/** Leave the example-specific preset without affecting manually chosen
 * instructions. Only an unedited automatic choice restores the prior choice. */
function clearHomeTemplateInstruction() {
  const state = useInstructionStore.getState(), template = state.homeTemplate;
  if (!template) return;
  const selections = { ...state.selections };
  if (template.automatic) {
    let previous = template.previous;
    // The manager may have been unmounted while another tab edited/deleted
    // the saved instruction; do not restore a stale in-memory copy.
    if (template.previousSaved) {
      try { previous = storedInstructions().find(item=>item.id===previous?.id); }
      catch { /* Keep the last known choice when storage is unavailable. */ }
    }
    if (previous) selections.home = previous;
    else delete selections.home;
  }
  useInstructionStore.setState({ selections, homeTemplate: undefined });
}

export function chooseHomeTemplateInstruction(templateId: string, instructionId: string | undefined, en: boolean) {
  clearHomeTemplateInstruction();
  const instruction = builtinInstructions(en).find(item => item.id === instructionId);
  if (!instruction) return;
  useInstructionStore.getState().load();
  const state = useInstructionStore.getState();
  const previous = state.selections.home;
  useInstructionStore.setState({
    selections: { ...state.selections, home: instruction },
    homeTemplate: { templateId, instructionId: instruction.id, automatic: true, previous,
      previousSaved: state.saved.some(item => item.id === previous?.id && item.text === previous.text) },
  });
}

export function restoreHomeTemplateInstruction(snapshot: HomeTemplateInstructionDraft | undefined, en: boolean) {
  if (!snapshot) { clearHomeTemplateInstruction(); return; }
  const builtin = builtinInstructions(en).find(item => item.id === snapshot.instructionId);
  if (!builtin) { clearHomeTemplateInstruction(); return; }
  const { selected, ...metadata } = snapshot;
  useInstructionStore.getState().load();
  const homeTemplate = metadata.previousSaved
    ? { ...metadata, previous: useInstructionStore.getState().saved.find(item=>item.id===metadata.previous?.id) } : metadata;
  const selections = { ...useInstructionStore.getState().selections };
  const active = snapshot.automatic ? builtin : selected;
  if (active) selections.home = active;
  else delete selections.home;
  useInstructionStore.setState({ selections, homeTemplate });
}

export function localizeHomeTemplateInstruction(en: boolean) {
  const state = useInstructionStore.getState();
  if (!state.homeTemplate?.automatic) return;
  const instruction = builtinInstructions(en).find(item => item.id === state.homeTemplate?.instructionId);
  if (instruction && state.selections.home?.text !== instruction.text) {
    useInstructionStore.setState({ selections: { ...state.selections, home: instruction } });
  }
}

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
