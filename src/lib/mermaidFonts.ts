export const HANDWRITING_FONT = 'Excalifont, Xiaolai, cursive';
let stylesheet: Promise<string> | undefined;
function fontStyles() {
  if (!stylesheet) stylesheet = fetch('/fonts/handwriting.css').then(async response => {
    if (!response.ok) throw new Error('手写字体读取失败');
    const css = await response.text();
    const style = document.createElement('style');
    style.dataset.autoflowHandwriting = 'true';
    style.textContent = css;
    document.head.appendChild(style);
    return css;
  }).catch(error => { stylesheet = undefined; throw error; });
  return stylesheet;
}
export async function loadMermaidFonts(text: string, sketch: boolean) {
  if (!sketch || typeof document === 'undefined') return;
  await fontStyles();
  await Promise.all(['Excalifont', 'Xiaolai'].map(family => document.fonts.load(`400 16px ${family}`, text)));
}
/** Portable SVG/PNG output includes only the font subsets used by its text. */
export async function embedMermaidFonts(svg: SVGSVGElement) {
  if (!svg.outerHTML.includes('Excalifont')) return;
  const text = svg.textContent || '';
  const css = await fontStyles();
  const rules = [...css.matchAll(/@font-face\{[^}]+\}/g)].map(match => match[0]);
  const needed = rules.filter(rule => {
    const ranges = rule.match(/unicode-range:([^}]+)/)?.[1].split(',') || [];
    return [...text].some(char => ranges.some(range => {
      const [first, last = first] = range.trim().replace(/^U\+/i, '').split('-');
      const code = char.codePointAt(0)!;
      return code >= parseInt(first, 16) && code <= parseInt(last, 16);
    }));
  });
  const embedded = await Promise.all(needed.map(async rule => {
    const path = rule.match(/url\("([^"]+)"\)/)?.[1];
    if (!path) return rule;
    const response = await fetch(path);
    if (!response.ok) throw new Error('导出字体读取失败');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return rule.replace(path, `data:font/woff2;base64,${btoa(binary)}`).replace('font-display:block','font-display:swap');
  }));
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = embedded.join('\n');
  svg.prepend(style);
}
