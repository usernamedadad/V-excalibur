import type { SceneStyle } from '../style/profiles';

export type NativeLineStyle = 'default' | 'handdrawn' | 'plain';

const drawingCues = /手绘(?!板|工具)|手写(?:体|字体)|草图风|\bhand[\s-]*drawn\b|\bhandwritten\s+(?:type|fonts?|lettering)\b|\bsketch(?:y|\s+style)\b|现代(?:风|字体)|印刷体|无衬线|直线笔触|\bmodern\s+(?:style|look|type|font|typography)\b|\b(?:sans[ -]serif|straight strokes?)\b/gi;
const plainCue = /现代|印刷体|无衬线|直线笔触|^modern|^sans|^straight/i;
const negation = /(?:(?:不要|不用|不需要|不使用|不想|无需|不带|去掉|取消|避免|别|拒绝|禁止|非)(?:采用|使用|画成|做成|用|太|有|那种|偏)*|\b(?:not|no|avoid|without|never|don['’]t|do not)(?:\s+(?:use|using|make|draw|look like|the|a|an|any|it|in))*\s*)\s*$/i;

/** Read style words in their clause, not from the title, attachment, or raw records. */
export function requestedNativeLineStyle(text: string): Exclude<NativeLineStyle, 'default'> | undefined {
  const normalized = text.normalize('NFKC');
  let result: Exclude<NativeLineStyle, 'default'> | undefined;
  let previousEnd = 0, previouslyNegated = false;
  for (const cue of normalized.matchAll(drawingCues)) {
    const prefix = normalized.slice(Math.max(0, cue.index - 60), cue.index).split(/[,，。.;；：:\n!?！？]/u).at(-1) || '';
    const plain = plainCue.test(cue[0]);
    const join = normalized.slice(previousEnd, cue.index);
    const negated: boolean = negation.test(prefix) || previouslyNegated && /^\s*(?:或(?:者)?|以及|和|、|or\b|nor\b|and\b)\s*$/i.test(join);
    if (negated) {
      if (!plain) result = 'plain';
    } else result = plain ? 'plain' : 'handdrawn';
    previousEnd = cue.index + cue[0].length;
    previouslyNegated = negated;
  }
  return result;
}

/** A fresh diagram resolves its look once. Altering an existing diagram does
 * not call this policy on its saved elements. "Original" leaves the choice open. */
export function resolveNativeDrawingStyle({prompt, preset, instruction = '', preference = ''}: {
  prompt: string; preset: SceneStyle; instruction?: string; preference?: string;
}): {style: SceneStyle; lineStyle: NativeLineStyle} {
  const explicit = requestedNativeLineStyle(prompt) ?? requestedNativeLineStyle(instruction);
  const presetLineStyle = preset === 'clean' || preset === 'modern' ? 'plain'
    : preset === 'comic' || preset === 'sketch' ? 'handdrawn' : 'default';
  if (explicit) return {
    style: presetLineStyle === explicit ? preset : 'original',
    lineStyle: explicit,
  };
  return {
    style: preset,
    lineStyle: preset === 'original' ? requestedNativeLineStyle(preference) ?? 'default' : presetLineStyle,
  };
}
