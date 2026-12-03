import { catalogItems } from './catalog';
import { visibleLibraryArtwork } from './visibleArtwork';
import { builtinDefinition } from './builtinSelection';

type Artwork = Readonly<Record<string, unknown>>;
const genericSets = new Set(['it', 'architecture', 'wireframe', 'people', 'generic-illustrations']);
const brandNames = new Set([...catalogItems.values()].filter(item => item.packId.includes('logos'))
  .map(item => item.name.normalize('NFKC').trim().toLowerCase()));
const drawable = new Set(['rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'freedraw']);
const invisible = new Set(['', 'transparent', 'none']);
const named: Record<string, string> = { black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080' };

function color(value: unknown) {
  const text = String(value || '').trim().toLowerCase();
  if (invisible.has(text)) return '';
  const normalized = named[text] || text;
  return /^#[0-9a-f]{3}$/.test(normalized) ? '#' + [...normalized.slice(1)].map(char => char + char).join('') : normalized;
}
export function neutralMaterialColor(value: unknown) {
  const normalized = color(value);
  if (!normalized) return true;
  if (!/^#[0-9a-f]{6}$/.test(normalized)) return false;
  const rgb = [1, 3, 5].map(index => parseInt(normalized.slice(index, index + 2), 16));
  return Math.max(...rgb) - Math.min(...rgb) <= 8;
}

/** Describe actual geometry, never infer a subject from its name or colours. */
export function libraryVisualProfile(id: string, elements: readonly Artwork[]) {
  const visible = visibleLibraryArtwork(elements);
  const artwork = visible.filter(element => drawable.has(String(element.type)));
  const source = catalogItems.get(id)?.packId || 'personal';
  const name = catalogItems.get(id)?.name.normalize('NFKC').trim().toLowerCase();
  const inks = [...new Set(artwork.map(element => color(element.strokeColor)).filter(Boolean))];
  const fills = [...new Set(artwork.map(element => color(element.backgroundColor)).filter(Boolean))];
  const allColors = visible.flatMap(element => [element.strokeColor, element.backgroundColor]);
  const reviewedTint = builtinDefinition(id)?.tintable === true;
  const adaptable = (reviewedTint || genericSets.has(source) && !brandNames.has(name || '')) && artwork.length > 0 && artwork.length <= 80
    && visible.every(element => drawable.has(String(element.type)) || element.type === 'text')
    && (reviewedTint || allColors.every(neutralMaterialColor));
  const widths = artwork.map(element => Number(element.strokeWidth)).filter(value => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const stroke = widths.length ? Number(widths[Math.floor(widths.length / 2)].toFixed(2)) : undefined;
  const treatment = !fills.length ? 'outline' : artwork.some(element => !color(element.backgroundColor)) ? 'mixed fill' : 'filled';
  return { source, adaptable, inks, fills, treatment, parts: artwork.length,
    embeddedText: visible.some(element => element.type === 'text'), stroke };
}

export function describeLibraryStyle(id: string, elements: readonly Artwork[]) {
  const profile = libraryVisualProfile(id, elements);
  const palette = [...new Set([...profile.inks, ...profile.fills])];
  return [profile.source, profile.treatment, `${profile.parts} strokes/shapes`,
    `colours ${palette.slice(0, 4).join('/') || 'unspecified'}${palette.length > 4 ? '/…' : ''}`,
    ...(profile.stroke ? [`stroke ${profile.stroke}`] : []),
    profile.embeddedText ? 'includes text' : 'no text',
    profile.adaptable ? 'reviewed generic: explicit stroke/fill may follow scene' : 'preserve original artwork'].join('; ');
}
