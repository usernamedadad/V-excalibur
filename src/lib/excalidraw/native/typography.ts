/** Native Lilita One has no Chinese hand-drawn fallback. Keep Chinese and body
 * text in Excalifont; permit heavier Latin display fragments without fake bold. */
export function nativeTextFont(source: { text?: unknown; fontFamily?: unknown; fontSize?: unknown }): 5 | 7 {
  return source.fontFamily === 7 && Number(source.fontSize) >= 28
    && !/[\u2e80-\uffff]/.test(String(source.text || '')) ? 7 : 5;
}
