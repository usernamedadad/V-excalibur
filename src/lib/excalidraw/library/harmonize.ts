import type { SceneElement } from '../native/design';
import { libraryVisualProfile, neutralMaterialColor } from './visualStyle';
import { builtinDefinition } from './builtinSelection';

export interface MaterialStyle {
  strokeColor?: string; backgroundColor?: string; strokeWidth?: number;
  roughness?: number; fillStyle?: 'solid' | 'hachure' | 'cross-hatch';
}
function closedShape(element: SceneElement) {
  if (['rectangle', 'ellipse', 'diamond'].includes(element.type)) return true;
  const points = element.points as [number, number][] | undefined;
  if (!['line', 'freedraw'].includes(element.type) || !points || points.length < 3) return false;
  const first = points[0], last = points.at(-1)!;
  return Math.hypot(first[0] - last[0], first[1] - last[1]) < .01;
}
const visibleColor = (value: unknown) => Boolean(value && !['transparent', 'none'].includes(String(value).toLowerCase()));

/** Only explicit AI placement styles affect cloned, neutral, generic artwork.
 * Vendor packs, personal artwork and existing multicolour designs keep identity. */
export function harmonizeLibraryParts(parts: SceneElement[], source: readonly Readonly<Record<string, unknown>>[], id: string, style: MaterialStyle) {
  if (!style.strokeColor && !style.backgroundColor && style.strokeWidth === undefined && style.roughness === undefined) return parts;
  if (!libraryVisualProfile(id, source).adaptable) return parts;
  const colouredReference = builtinDefinition(id)?.tintable === true && source.some(e => !neutralMaterialColor(e.backgroundColor));
  return parts.map((element, index) => {
    if (!index) return element; // Transparent compound endpoint stays invisible.
    const value = { ...element };
    if (style.strokeColor && visibleColor(value.strokeColor)) value.strokeColor = style.strokeColor;
    if (value.type !== 'text') {
      if (style.strokeWidth !== undefined) value.strokeWidth = style.strokeWidth;
      if (style.roughness !== undefined) value.roughness = style.roughness;
      // A reviewed coloured reference can follow a scene palette while white
      // cutouts, open paths and transparent details retain their structure.
      const tintFill = !colouredReference || visibleColor(value.backgroundColor) && !neutralMaterialColor(value.backgroundColor);
      if (style.backgroundColor && closedShape(value) && tintFill) {
        value.backgroundColor = style.backgroundColor;
        value.fillStyle = style.fillStyle || 'solid';
      }
    }
    const data = value.customData as Record<string, unknown> | undefined;
    value.customData = { ...data, autoFlowLibrary: { ...(data?.autoFlowLibrary as object), harmonized: true } };
    return value;
  });
}
