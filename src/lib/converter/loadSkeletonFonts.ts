import { EXCALIFONT_FAMILY } from "@/lib/constants";

interface TextSource { type?: string; text?: string; fontFamily?: number; label?: TextSource }

/** Native conversion measures text synchronously, before Excalidraw's scene font loader. */
export async function loadSkeletonFonts(
  elements: TextSource[],
  families: Record<string, number>,
  timeoutMs = 15000,
): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const textByFamily = new Map<number, string[]>();
  for (const element of elements) {
    const source = element.type === "text" ? element : element.label;
    if (!source?.text) continue;
    const family = source.fontFamily ?? EXCALIFONT_FAMILY;
    const texts = textByFamily.get(family) ?? [];
    texts.push(source.text);
    textByFamily.set(family, texts);
  }
  const loads: Promise<FontFace[]>[] = [];
  for (const [family, texts] of textByFamily) {
    const name = Object.keys(families).find(key => families[key] === family);
    if (!name) continue;
    const sample = texts.join("\n");
    loads.push(document.fonts.load(`400 20px "${name}"`, sample));
    if (family === EXCALIFONT_FAMILY) loads.push(document.fonts.load('400 20px Xiaolai', sample));
  }
  if (!loads.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(loads),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("画布字体加载超时，请重试。")), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
