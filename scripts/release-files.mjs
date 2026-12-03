/** Explicitly reviewed public documentation. Working records never ship. */
export const publicDocs=new Set([
 'docs/README.md','docs/getting-started.md','docs/library.md','docs/attachments.md','docs/excalidraw-styles.md',
 'docs/model-reasoning.md','docs/development-and-architecture.md','docs/deployment-and-experience.md','docs/prompting.md',
]);
export const releaseRoots=['src','public','scripts','deploy','docs','.github'];
export const rootFiles=['Dockerfile','render.yaml','.dockerignore','.gitignore','.env.local.example',
 'package.json','package-lock.json','next.config.ts','next-env.d.ts','tsconfig.json',
 'postcss.config.js','eslint.config.mjs','vitest.config.mts','components.json','README.md','README.en.md','LICENSE'];
const privateMediaNotes=new Set(['public/gallery/sources.json','public/readme/sources.json',
 'public/readme/curated-sources.json','public/showcase/manifest.json','public/showcase/product-recordings.json']);
export function releaseFileAllowed(name){
 if(privateMediaNotes.has(name)||/^public\/showcase\/product-tour-.*\.chapters\.json$/.test(name))return false;
 const parts=name.split('/');
 if(parts.some(part=>!part||part==='..'||part==='.'||['.git','node_modules','output','.tmp','.data','.codex'].includes(part)))return false;
 if(/\.(log|zip|tsbuildinfo|pem|key|p12|pfx)$/i.test(name)||parts.includes('tls'))return false;
 if(parts.some(part=>part.startsWith('.env')&&part!=='.env.local.example'))return false;
 if(/^public\/[^/]+\.(png|jpe?g|webp|gif)$/i.test(name)&&!['public/preview-excalidraw.png','public/preview-mermaid.png'].includes(name))return false;
 if(parts[0]==='docs')return publicDocs.has(name);
 return parts.length===1?rootFiles.includes(name):releaseRoots.includes(parts[0]);
}
