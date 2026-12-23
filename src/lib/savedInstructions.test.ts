import { beforeEach, expect, it, vi } from 'vitest';
import { appendSelectedInstruction, builtinInstructions, composeDrawingPrompt, parseSavedInstructions, SAVED_INSTRUCTIONS_KEY } from './savedInstructions';
import { carryInstruction, finishInstruction, instructionFor, useInstructionStore, chooseHomeTemplateInstruction,
  restoreHomeTemplateInstruction, localizeHomeTemplateInstruction } from './stores/instructionStore';

const custom = { id: 'user:sample', name: 'My layout', description: '', text: 'Preserve names and use pale sections.' };
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) || null,
    setItem: (key: string, value: string) => { values.set(key, value); } });
  useInstructionStore.setState({ saved: [], loaded: false, selections: {}, homeTemplate: undefined });
});
it('does not select the built-in on load or make Excalidraw rules apply to Mermaid', () => {
  useInstructionStore.getState().load();
  expect(instructionFor('home', 'excalidraw')).toBeUndefined();
  useInstructionStore.getState().choose('home', builtinInstructions()[0]);
  expect(instructionFor('home', 'mermaid')).toBeUndefined();
  expect(instructionFor('another-project', 'excalidraw')).toBeUndefined();
});
it('carries one request into its project and only clears the instruction that actually completed', () => {
  useInstructionStore.getState().choose('home', custom);
  const snapshot = instructionFor('home', 'excalidraw');
  carryInstruction('project-a', snapshot); finishInstruction('home', snapshot);
  expect(instructionFor('home', 'excalidraw')).toBeUndefined();
  expect(instructionFor('project-a', 'excalidraw')).toEqual(custom);
  useInstructionStore.getState().choose('project-a', { ...custom, text: 'Changed while another request finished' });
  finishInstruction('project-a', snapshot);
  expect(instructionFor('project-a', 'excalidraw')?.text).not.toBe(snapshot?.text);
  finishInstruction('project-a', instructionFor('project-a', 'excalidraw'));
  expect(instructionFor('project-a', 'excalidraw')).toBeUndefined();
});
it('persists user instructions without persisting an active selection', async () => {
  await useInstructionStore.getState().save(custom); useInstructionStore.getState().choose('home', custom);
  expect(JSON.parse(localStorage.getItem(SAVED_INSTRUCTIONS_KEY)!)).toEqual([custom]);
  useInstructionStore.setState({ saved: [], loaded: false, selections: {} });
  useInstructionStore.getState().load();
  expect(useInstructionStore.getState().saved).toEqual([custom]);
  expect(instructionFor('home', 'excalidraw')).toBeUndefined();
});
it('updates selected saved instructions when edited and removes them from scopes when deleted', async () => {
  await useInstructionStore.getState().save(custom); useInstructionStore.getState().choose('project', custom);
  await useInstructionStore.getState().save({ ...custom, name: 'Updated', text: 'Updated content' });
  expect(instructionFor('project', 'excalidraw')?.text).toBe('Updated content');
  await useInstructionStore.getState().remove(custom.id);
  expect(instructionFor('project', 'excalidraw')).toBeUndefined();
});
it('keeps state unchanged if browser storage rejects saving', async () => {
  localStorage.setItem = () => { throw new Error('Storage full'); };
  await expect(useInstructionStore.getState().save(custom)).rejects.toThrow('Storage full');
  expect(useInstructionStore.getState().saved).toEqual([]);
});

it('merges a stale tab update with the latest stored list and never revives another tab deletion', async () => {
  await useInstructionStore.getState().save(custom);
  const remote = { ...custom, id: 'user:remote', name: 'Other tab' };
  localStorage.setItem(SAVED_INSTRUCTIONS_KEY, JSON.stringify([custom, remote]));
  const next = { ...custom, id: 'user:next' };
  await useInstructionStore.getState().save(next);
  expect(useInstructionStore.getState().saved.map(item => item.id)).toEqual([custom.id, remote.id, next.id]);
  localStorage.setItem(SAVED_INSTRUCTIONS_KEY, JSON.stringify([remote, next]));
  await useInstructionStore.getState().remove(next.id);
  expect(useInstructionStore.getState().saved).toEqual([remote]);
});

it('keeps selected instructions before read-only references and checks the final request size', () => {
  const sources = [{ id: 'ref', type: 'file' as const, name: 'Notes', content: 'REFERENCE CONTENT' }];
  const prompt = composeDrawingPrompt('User request', sources, 'Standing preference', custom, 1000);
  expect(prompt.indexOf(custom.text)).toBeLessThan(prompt.indexOf('以下是用户附加的参考资料'));
  expect(prompt.indexOf('Standing preference')).toBeLessThan(prompt.indexOf('以下是用户附加的参考资料'));
  expect(prompt).toContain('REFERENCE CONTENT');
  expect(() => composeDrawingPrompt('User request', sources, '', custom, 150)).toThrow();
});
it('rejects malformed or duplicated saved entries and preserves supported mode boundaries', () => {
  expect(parseSavedInstructions([custom, custom, { ...custom, id: 'builtin:fake' }, { ...custom, text: '' }])).toEqual([custom]);
  expect(parseSavedInstructions([{ ...custom, mode: 'excalidraw' }])[0].mode).toBe('excalidraw');
});
it('keeps the request unchanged unless selected and does not silently drop an oversized instruction', () => {
  expect(appendSelectedInstruction('User request', undefined, 100)).toBe('User request');
  const result = appendSelectedInstruction('User request', custom, 1000);
  expect(result.startsWith('User request')).toBe(true); expect(result).toContain(custom.text);
  expect(() => appendSelectedInstruction('User request', custom, 20)).toThrow();
});

it('offers the grouped data flow style as an opt-in native instruction, not another template', () => {
  const zh = builtinInstructions(), en = builtinInstructions(true);
  expect(zh.map(i => i.id)).toEqual(['builtin:layered-architecture', 'builtin:grouped-data-flow']);
  expect(en.map(i => i.id)).toEqual(zh.map(i => i.id));
  const [style, english] = [zh[1], en[1]];
  expect(english.name).not.toBe(style.name);
  expect(style.description).toBe('适合跨系统架构、数据处理流程等。按系统分区，突出主链路，区分支路与回退路径。');
  expect(english.description).toContain('cross-system architectures');
  expect(english.description).not.toMatch(/OCR|receipt/i);
  for (const item of [style, english]) {
    expect(item.mode).toBe('excalidraw');
    expect(item.text).not.toMatch(/Supabase|S3|Gemini|OpenAI|Lambda/i);
    useInstructionStore.getState().choose('home', item);
    expect(instructionFor('home', 'mermaid')).toBeUndefined();
    expect(composeDrawingPrompt('Draw our image pipeline', [], '', instructionFor('home', 'excalidraw'), 2000)).toContain(item.text);
    finishInstruction('home', item);
    expect(instructionFor('home', 'excalidraw')).toBeUndefined();
  }
});

const ocr = 'builtin:grouped-data-flow';
const selectOCR = (en = false) => chooseHomeTemplateInstruction('receipt-ocr', ocr, en);
const restoreAfterRefresh = (en = false) => {
  const { homeTemplate, selections } = useInstructionStore.getState();
  const snapshot = homeTemplate && structuredClone({ ...homeTemplate, selected: selections.home });
  useInstructionStore.setState({ selections: {}, homeTemplate: undefined });
  restoreHomeTemplateInstruction(snapshot, en);
};
it('selects the existing built-in only for a template requesting that instruction and restores the prior manual choice on leaving', () => {
  useInstructionStore.getState().choose('home', custom);
  useInstructionStore.getState().choose('other-canvas', custom);
  chooseHomeTemplateInstruction('other-template', undefined, false);
  expect(instructionFor('home','excalidraw')).toEqual(custom);
  selectOCR();
  expect(instructionFor('home','excalidraw')).toEqual(builtinInstructions()[1]);
  expect(instructionFor('other-canvas','excalidraw')).toEqual(custom);
  chooseHomeTemplateInstruction('other-template', undefined, false);
  expect(instructionFor('home','excalidraw')).toEqual(custom);
  expect(useInstructionStore.getState().homeTemplate).toBeUndefined();
});
it('restores a localized automatic choice with its previous selection on refresh', () => {
  useInstructionStore.getState().choose('home', custom);
  selectOCR();
  restoreAfterRefresh(true);
  expect(instructionFor('home','excalidraw')).toEqual(builtinInstructions(true)[1]);
  localizeHomeTemplateInstruction(false);
  expect(instructionFor('home','excalidraw')).toEqual(builtinInstructions()[1]);
  chooseHomeTemplateInstruction('other-template', undefined, false);
  expect(instructionFor('home','excalidraw')).toEqual(custom);
});
it('explicit cancellation remains cancelled after reload, language switch, and another template', () => {
  useInstructionStore.getState().choose('home', custom);
  selectOCR();
  useInstructionStore.getState().choose('home');
  restoreAfterRefresh(true);
  localizeHomeTemplateInstruction(false);
  chooseHomeTemplateInstruction('another-template', undefined, false);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
});
it('an explicit edit of the preset is not relocalized or dropped when switching templates', () => {
  selectOCR();
  const edited={...builtinInstructions()[1], text:'Use this edited layout once.'};
  useInstructionStore.getState().choose('home', edited);
  restoreAfterRefresh(true);
  localizeHomeTemplateInstruction(true);
  chooseHomeTemplateInstruction('other-template', undefined, false);
  expect(instructionFor('home','excalidraw')).toEqual(edited);
});
it('consumes the automatic selection after a real request without making it the next draft default', () => {
  selectOCR(true);
  const selected=instructionFor('home','excalidraw');
  carryInstruction('new-canvas',selected);
  finishInstruction('home',selected);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
  expect(useInstructionStore.getState().homeTemplate).toBeUndefined();
  expect(instructionFor('new-canvas','excalidraw')).toEqual(selected);
});
it('updates the previous saved manual choice even while the temporary template is active', async () => {
  await useInstructionStore.getState().save(custom);
  useInstructionStore.getState().choose('home',custom);
  selectOCR(true);
  const revised={...custom,text:'Updated while the template was selected.'};
  await useInstructionStore.getState().save(revised);
  expect(instructionFor('home','excalidraw')?.id).toBe(ocr);
  chooseHomeTemplateInstruction('other-template', undefined, true);
  expect(instructionFor('home','excalidraw')).toEqual(revised);
  selectOCR(true);
  await useInstructionStore.getState().remove(custom.id);
  chooseHomeTemplateInstruction('other-template', undefined, true);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
});
it('does not revive a deleted saved instruction from a stale template draft snapshot', async () => {
  await useInstructionStore.getState().save(custom);
  useInstructionStore.getState().choose('home',custom);
  selectOCR();
  const { homeTemplate, selections } = useInstructionStore.getState();
  const snapshot=structuredClone({ ...homeTemplate!, selected: selections.home });
  localStorage.setItem(SAVED_INSTRUCTIONS_KEY,'[]');
  useInstructionStore.getState().refresh(); // another tab deleted the instruction
  expect(instructionFor('home','excalidraw')?.id).toBe(ocr);
  chooseHomeTemplateInstruction('other-template',undefined,false);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
  useInstructionStore.setState({ selections:{},homeTemplate:undefined,loaded:false,saved:[] });
  restoreHomeTemplateInstruction(snapshot,true); // refresh with old draft snapshot
  chooseHomeTemplateInstruction('other-template',undefined,true);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
});
it('reads the latest saved instruction when leaving an inactive template even if its storage listener was unmounted',async()=>{
  await useInstructionStore.getState().save(custom);
  useInstructionStore.getState().choose('home',custom);
  selectOCR();
  localStorage.setItem(SAVED_INSTRUCTIONS_KEY,'[]');
  chooseHomeTemplateInstruction('other-template',undefined,false);
  expect(instructionFor('home','excalidraw')).toBeUndefined();
});
