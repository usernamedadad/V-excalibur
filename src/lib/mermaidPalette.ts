export const MERMAID_COLORS = [
  { fill: '#dcecff', stroke: '#3974b6' },
  { fill: '#d9f1e7', stroke: '#32846c' },
  { fill: '#fff0ce', stroke: '#ab7929' },
  { fill: '#f9dfe5', stroke: '#a7526d' },
  { fill: '#e9e1fb', stroke: '#7956ac' },
  { fill: '#d5f0f2', stroke: '#32818b' },
] as const;

export function paleMermaidColor(hex: string) {
  const channels = [1, 3, 5].map(offset => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * .35 + 255 * .65));
  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}
