export type SceneStyle = 'original' | 'comic' | 'pop' | 'clean' | 'modern' | 'sketch';
export const SCENE_STYLES: SceneStyle[] = ['original', 'comic', 'pop', 'clean', 'modern'];
// Read legacy scenes without offering the retired style for new selections.
export const parseSceneStyle = (value: unknown): SceneStyle =>
  value === 'sketch' || SCENE_STYLES.includes(value as SceneStyle) ? value as SceneStyle : 'original';
export const profiles = {
  original: { paper: '#ffffff', ink: '#354052', roughness: 1, width: 1.5 },
  comic: { paper: '#f3ead8', ink: '#28231f', roughness: 1.8, width: 2.8 },
  pop: { paper: '#faf9f5', ink: '#161616', roughness: .65, width: 2.6 },
  clean: { paper: '#ffffff', ink: '#26364c', roughness: 0, width: 1.2 },
  modern: { paper: '#ffffff', ink: '#131c38', roughness: 0, width: 1.2 },
  sketch: { paper: '#fffdf7', ink: '#34302b', roughness: 1.6, width: 1.8 },
};
export const transparent = (color?: string) => !color || color === 'transparent' || color === '#00000000';
export function rgb(color?: string) {
  const hex = color?.replace('#', '');
  if (hex && /^[\da-f]{6}$/i.test(hex)) return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  if (hex && /^[\da-f]{3}$/i.test(hex)) return [...hex].map(c => parseInt(c + c, 16));
  return color === 'white' ? [255, 255, 255] : [40, 40, 40];
}
export function family(color?: string, minimumChroma = 25) {
  const [r, g, b] = rgb(color), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < minimumChroma) return 'neutral';
  const h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  if (h < 20 || h >= 345) return 'red';
  if (h < 75) return 'gold';
  if (h < 175) return 'green';
  if (h < 260) return 'blue';
  return 'violet';
}
export const comicColors = { neutral: '#f9f1de', gold: '#e8a20c', red: '#b94332', green: '#2d6b63', blue: '#215488', violet: '#215488' };
export const accents = { neutral: '#516174', gold: '#a47120', red: '#b84938', green: '#31715c', blue: '#365f94', violet: '#715b91' };
