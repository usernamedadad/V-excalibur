import { CORNER_KEY, type StyleElement } from './metadata';
import { family, rgb, transparent } from './profiles';

type ColorFamily = ReturnType<typeof family>;
const colors: Record<ColorFamily, { card: string; region: string; ink: string }> = {
  neutral: { card: '#a6baf5', region: '#f4f6fb', ink: '#162344' },
  blue: { card: '#315fe8', region: '#edf2ff', ink: '#234daf' },
  gold: { card: '#fff0d5', region: '#fff8eb', ink: '#805618' },
  green: { card: '#daf0e7', region: '#edf8f2', ink: '#236b55' },
  red: { card: '#f9dfe3', region: '#fff0f2', ink: '#a1384b' },
  violet: { card: '#dcdff9', region: '#f4f3fd', ink: '#545b9c' },
};

export function modernShape(element: StyleElement, kind: string | undefined, key: ColorFamily, hasArtwork: boolean) {
  const palette = colors[key];
  const fill = kind === 'region' || kind === 'background' ? palette.region
    : hasArtwork && key === 'blue' ? '#dfe8ff' : palette.card;
  return {
    backgroundColor: kind === 'background' ? '#ffffff' : fill,
    strokeColor: 'transparent',
    opacity: 100,
    ...(element.type === 'rectangle' && !element.customData?.[CORNER_KEY] ? { roundness: { type: 3 } } : {}),
  };
}

function luminance(color: string) {
  const values = rgb(color).map(component => component / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}

export function modernTextColor(fill?: string) {
  if (transparent(fill)) return '#131c38';
  const light = luminance(fill!);
  const darkContrast = (light + .05) / (luminance('#131c38') + .05);
  const whiteContrast = 1.05 / (light + .05);
  return whiteContrast > darkContrast ? '#ffffff' : '#131c38';
}

let measureContext: CanvasRenderingContext2D | null | undefined;
function browserMeasure(text: string, size: number) {
  if (typeof document === 'undefined') return undefined;
  if (measureContext === undefined) measureContext = document.createElement('canvas').getContext('2d');
  if (!measureContext) return undefined;
  measureContext.font = `${size}px Helvetica, Arial, sans-serif`;
  return measureContext.measureText(text).width;
}

/** Fit a system sans font inside the existing text frame. No node movement,
 * changed wrapping, added text or new business relationships. */
export function modernTypography(element: StyleElement, measure = browserMeasure) {
  const size = Number(element.fontSize);
  if (!Number.isFinite(size) || size <= 0 || !element.text || element.width <= 0 || element.height <= 0) return {};
  const lines = String(element.text).split('\n');
  const widths = lines.map(line => measure(line, size));
  const maximum = Math.max(0, ...widths.filter((value): value is number => value !== undefined));
  const lineHeight = Number(element.lineHeight) || 1.25;
  const fitted = Math.min(size, maximum > 0 ? size * element.width / maximum : size, element.height / (lines.length * lineHeight));
  return { fontFamily: 2, fontSize: Math.max(1, Math.floor(fitted * 100) / 100) };
}

export function modernLineColor(color?: string) {
  return colors[family(color)].ink;
}
