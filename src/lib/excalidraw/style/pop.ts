import type { StyleElement } from './metadata';
import { family, rgb, transparent } from './profiles';

type ColorFamily = ReturnType<typeof family>;
export const popColors: Record<ColorFamily, string> = {
  neutral: '#ffffff', gold: '#ffcf24', red: '#ff603b',
  green: '#13bd8a', blue: '#315bfa', violet: '#8861e8',
};
const ink = '#161616';
const artworkColors: Record<ColorFamily, string> = {
  neutral: '#ffffff', gold: '#ffdf56', red: '#ffd0be',
  green: '#b1edcc', blue: '#dce5ff', violet: '#ded2ff',
};

/** Strong node colors against quiet enclosing regions. Artwork gets a small
 * light well rather than bleaching the entire card into a pastel surface. */
export function popShape(kind: string | undefined, key: ColorFamily, hasArtwork: boolean, inset = false, hasWell = false) {
  return {
    backgroundColor: kind === 'background' || kind === 'region' ? '#faf9f5' : inset ? '#fffef8'
      : hasArtwork && !hasWell ? artworkColors[key] : popColors[key],
    strokeColor: kind === 'background' ? 'transparent' : ink,
    strokeWidth: kind === 'region' || inset ? 1.5 : 2.6,
    roughness: kind === 'region' ? .4 : .65,
    opacity: 100,
  };
}

export function popTextColor(fill?: string) {
  if (transparent(fill)) return ink;
  const linear = rgb(fill).map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  const luminance = linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  const dark = .008; // Approximate luminance of #161616.
  if(Math.max(1.05/(luminance+.05),(luminance+.05)/(dark+.05))<4.5)return '#000000';
  return 1.05 / (luminance + .05) > (luminance + .05) / (dark + .05) ? '#ffffff' : ink;
}

export function popLineColor(color?: string) {
  const key = family(color);
  return key === 'red' ? '#d8371f' : key === 'green' ? '#087f5b' : ink;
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
