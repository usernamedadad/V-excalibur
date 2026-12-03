import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  throw new Error("Usage: node scripts/render-excalidraw-probe.mjs <input.excalidraw> <output.png>");
}
const file = JSON.parse(await readFile(resolve(inputPath), "utf8"));
if (file.type !== "excalidraw" || !Array.isArray(file.elements)) throw new Error("Invalid Excalidraw file");
const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;")
  .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const bounds = file.elements.flatMap((element) => element.type === "line"
  ? element.points.map(([x, y]) => ({ x: element.x + x, y: element.y + y }))
  : [{ x: element.x, y: element.y },
    { x: element.x + element.width, y: element.y + element.height }]);
const xs = bounds.map((point) => point.x); const ys = bounds.map((point) => point.y);
const minX = Math.min(...xs) - 12; const minY = Math.min(...ys) - 12;
const width = Math.max(...xs) - minX + 12; const height = Math.max(...ys) - minY + 12;
const shapes = file.elements.map((element) => {
  const stroke = `stroke="${escape(element.strokeColor || "#334155")}" stroke-width="${escape(element.strokeWidth ?? 1.5)}" opacity="${escape((element.opacity ?? 100) / 100)}"`;
  const attrs = `fill="${escape(element.backgroundColor || "transparent")}" ${stroke}`;
  if (element.type === "ellipse") return `<ellipse cx="${element.x + element.width / 2}" cy="${element.y + element.height / 2}" rx="${element.width / 2}" ry="${element.height / 2}" ${attrs}/>`;
  if (element.type === "rectangle") return `<rect x="${element.x}" y="${element.y}" width="${element.width}" height="${element.height}" ${attrs}/>`;
  if (element.type === "text") return `<text x="${element.x}" y="${element.y}" font-size="${element.fontSize || 20}" fill="${escape(element.strokeColor || "#334155")}">${escape(element.text)}</text>`;
  if (element.type !== "line") throw new Error("Unsupported preview element");
  const points = element.points.map(([x, y]) => `${element.x + x},${element.y + y}`).join(" ");
  const first = element.points[0]; const last = element.points.at(-1);
  const closed = first[0] === last[0] && first[1] === last[1];
  return closed ? `<polygon points="${points}" ${attrs}/>`
    : `<polyline points="${points}" fill="none" ${stroke}/>`;
}).join("\n");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 4}" height="${height * 4}" viewBox="${minX} ${minY} ${width} ${height}"><rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#ffffff"/>${shapes}</svg>`;
await writeFile(resolve(outputPath), await sharp(Buffer.from(svg)).png().toBuffer());
