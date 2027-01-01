import type { StyleElement } from './metadata';
import { family, hue, profiles, rgb, transparent } from './profiles';

type ColorFamily = ReturnType<typeof family> | 'teal' | 'orange';
export const popColors: Record<ColorFamily, string> = {
  neutral: '#fffef8', gold: '#ffcf24', red: '#ff603b', orange: '#ff963d',
  green: '#13bd8a', teal: '#37cce0', blue: '#315bfa', violet: '#8861e8',
};
const comicColors: Record<ColorFamily, string> = {
  neutral: '#fff8e8', gold: '#efb632', red: '#ac3830', orange: '#ec8036',
  green: '#356848', teal: '#17676d', blue: '#215488', violet: '#694584',
};
const tints: Record<ColorFamily, string> = {
  neutral: '#f3f2eb', gold: '#fff0bc', red: '#ffddd2', orange: '#ffe1c1',
  green: '#d4f1dc', teal: '#d2f2f3', blue: '#dce5ff', violet: '#e9deff',
};
const ink = profiles.pop.ink;
const compact = (e: StyleElement) => e.height < 48 || e.width < 100;

function tone(color?: string, chroma = 25): ColorFamily {
  const h = hue(color, chroma);
  if (h === undefined) return 'neutral';
  if (h >= 20 && h < 34) return 'orange';
  if (h >= 172 && h < 195) return 'teal';
  if (h >= 250 && h < 260) return 'violet';
  return family(color, chroma);
}

function strokeTone(color?: string) {
  return tone(color, Math.max(25, Math.max(...rgb(color)) * .23));
}

/** A cool grey outline is not a blue category. Prefer a saturated outline
 * when the fill is almost white, but keep a deliberately muted grey fill. */
export function cardTone(e: StyleElement, region = false): ColorFamily {
  const fill = tone(e.backgroundColor, region ? 9 : 25);
  if (fill !== 'neutral') return fill;
  return strokeTone(e.strokeColor);
}

export function printShape(e: StyleElement, style: 'comic' | 'pop', kind: string | undefined, key: ColorFamily,
  inset: boolean, artwork: boolean, hasWell: boolean) {
  const comic = style === 'comic', profile = profiles[style];
  const region = kind === 'region', background = kind === 'background';
  const small = compact(e);
  // Borderless details such as footprints and translucent ground shadows belong to the drawing.
  if (!background && !region && transparent(e.strokeColor) && !e.boundElements?.length) {
    return { backgroundColor: e.backgroundColor, strokeColor: e.strokeColor, fillStyle: e.fillStyle,
      strokeWidth: e.strokeWidth, roughness: e.roughness, opacity: e.opacity };
  }
  const clear = transparent(e.backgroundColor);
  const white = !clear && rgb(e.backgroundColor).every(c => c >= 248);
  const dark = !clear && Math.max(...rgb(e.backgroundColor)) < 115;
  const muted = key === 'neutral' && !white && !clear && !dark;
  const secondary = small && white && key !== 'neutral' && e.boundElements?.some((b: { type: string }) => b.type === 'arrow');
  const detail = small || inset || muted || region;
  const palette = comic ? comicColors : popColors;
  let fill = palette[key];
  if (background) fill = profile.paper;
  else if (clear) fill = 'transparent';
  else if (region) fill = comic ? '#fcf6e8' : profile.paper;
  else if (inset) fill = comic ? '#fff8e8' : '#fffef8';
  else if (muted) fill = comic ? '#e8e0cc' : '#e9ebef';
  else if (secondary && comic) fill = '#fff8e8';
  else if (secondary || (artwork && !hasWell)) fill = tints[key];
  else if (dark && key === 'neutral') fill = comic ? '#39302b' : '#262634';
  return {
    backgroundColor: fill,
    strokeColor: background || transparent(e.strokeColor) ? 'transparent'
      : secondary ? comicColors[key] : muted ? (comic ? '#746857' : '#737986') : profile.ink,
    strokeWidth: detail ? (comic ? 1.8 : 1.5) : profile.width,
    roughness: comic ? (detail ? 1 : 1.45) : region ? .4 : profile.roughness,
    opacity: e.opacity,
  };
}

export function needsShadow(e: StyleElement) {
  return !compact(e) && (e.opacity ?? 100) === 100
    && !transparent(e.backgroundColor) && !transparent(e.strokeColor) && (!e.strokeStyle || e.strokeStyle === 'solid');
}

export function popTextColor(fill?: string) {
  if (transparent(fill)) return ink;
  const linear = rgb(fill).map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  const luminance = linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  const dark = .008; // Approximate luminance of #161616.
  if(Math.max(1.05/(luminance+.05),(luminance+.05)/(dark+.05))<4.5)return '#000000';
  return 1.05 / (luminance + .05) > (luminance + .05) / (dark + .05) ? '#ffffff' : ink;
}

const lineColors = {
  pop: { ...popColors, neutral: ink, red: '#d8371f', green: '#087f5b', gold: '#b97704', orange: '#d85611', teal: '#028899' },
  comic: { ...comicColors, neutral: profiles.comic.ink, red: '#b84938', gold: '#a47120', orange: '#bc5019' },
};

export function printLineColor(style: 'comic' | 'pop', color?: string) {
  return lineColors[style][strokeTone(color)];
}

/** Lilita supplies real bold Latin glyphs. Chinese keeps its hand-drawn font;
 * neither synthetic duplicate text nor an unsupported fontWeight is introduced. */
export function popTypography(element: StyleElement) {
  const size = Number(element.fontSize), text = String(element.text || '');
  if (size < 28 || !Number.isFinite(size) || !/^[\x20-\x7e\n]+$/.test(text) || !/[a-z]/i.test(text)) return {};
  if (typeof document === 'undefined' || element.width <= 0 || element.height <= 0) return {};
  const context = document.createElement('canvas').getContext('2d');
  if (!context || !document.fonts.check(`${size}px "Lilita One"`, text)) return {};
  context.font = `${size}px "Lilita One"`;
  const lines = text.split('\n'), widest = Math.max(...lines.map(line => context.measureText(line).width));
  const lineHeight = Number(element.lineHeight) || 1.25;
  const fitted = Math.min(size, size * element.width / Math.max(widest, 1), element.height / (lines.length * lineHeight));
  return { fontFamily: 7, fontSize: Math.max(1, Math.floor(fitted * 100) / 100) };
}

export function shadowOffset(style?: string) {
  return style === 'pop' ? { x: 5, y: 6 } : { x: 6, y: 7 };
}
export const hasHardShadow = (style?: string) => style === 'comic' || style === 'pop';
