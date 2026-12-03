import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Mermaid 11.16.1 eagerly serializes D3 selections for a disabled debug log.
// React's enumerable fiber references make that serialization circular.
// Remove only this diagnostic expression, preserving the official layout.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules/mermaid/dist/chunks/mermaid.core');
const expression = 'log.debug("getBlocks", JSON.stringify(root, null, 2));';
const marker = '/* AutoFlow: omit circular DOM serialization in block debug log. */';
let matched = false;
for (const name of fs.readdirSync(root).filter(name => /^blockDiagram-.*\.mjs$/.test(name))) {
  const file = path.join(root, name), code = fs.readFileSync(file, 'utf8');
  if (!code.includes(marker) && !code.includes(expression)) continue;
  fs.writeFileSync(file, code.replace(expression, marker)
    .replace('JSON.stringify(child.size)', '[child.size.width, child.size.height].join("x")'));
  matched = true;
}
if (!matched) throw new Error('Mermaid block renderer changed; review or remove the 11.16.1 debug-log patch.');
console.log('Mermaid block debug-log compatibility patch ready.');
