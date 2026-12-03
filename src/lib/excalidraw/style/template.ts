import type { StyleElement } from './metadata';
import { profiles, rgb, transparent, type SceneStyle } from './profiles';

const treatments = {
  comic: { width: 1.45, fill: '#f4dfba', blend: .42, roughness: 1.8 },
  pop: { width: 1.8, fill: '#ffffff', blend: .13, roughness: 1.35 },
  clean: { width: .85, fill: '#ffffff', blend: .92, roughness: 0 },
  modern: { width: 1, fill: '#ffffff', blend: .65, roughness: 0 },
  sketch: { width: 1, fill: '#ffffff', blend: 0, roughness: 1.6 },
};

function blendColor(source: string, target: string, amount: number) {
  const destination = rgb(target);
  return '#' + rgb(source).map((channel, index) =>
    Math.round(channel * (1 - amount) + destination[index] * amount).toString(16).padStart(2, '0')).join('');
}

export function paintTemplatePart(element: StyleElement, style: Exclude<SceneStyle, 'original'>): StyleElement {
  const { width, fill, blend, roughness } = treatments[style];
  const next: StyleElement = {
    ...element,
    roughness,
    strokeWidth: Number.isFinite(element.strokeWidth) ? element.strokeWidth * width : element.strokeWidth,
  };
  const color = element.backgroundColor;
  if (style === 'sketch' || transparent(color)) return next;
  // Solid colour avoids sparse or absent hatching at low Rough.js roughness.
  if (element.fillStyle === 'hachure') next.fillStyle = 'solid';
  if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color)) return next;
  const channels = rgb(color);
  if (Math.max(...channels) - Math.min(...channels) < 12) return next;
  next.backgroundColor = blendColor(color, fill, blend);
  if (!transparent(element.strokeColor)) {
    next.strokeColor = style === 'modern' ? blendColor(color, '#ffffff', .40)
      : style === 'clean' ? blendColor(color, profiles.clean.ink, .38) : profiles[style].ink;
  }
  if (style === 'modern' && element.type === 'rectangle') next.roundness = { type: 3 };
  return next;
}
