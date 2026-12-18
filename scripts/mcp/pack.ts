import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { bundleRenderer } from '../renderer/session';
import {bundleCanvasViewer} from './live/build';
import {mcpVersion} from './version';

async function pack() {
  const dest = resolve('output/mcp');
  const cwd = resolve(dest,'package');
  const bin = 'scripts/mcp/server.mjs';
  await mkdir(cwd,{recursive:true});
  const playwright = JSON.parse(await readFile('node_modules/playwright-core/package.json','utf8'));
  await build({
    entryPoints:['scripts/mcp/server.ts'],bundle:true,platform:'node',target:'node22',format:'esm',
    outfile:resolve(cwd,bin),define:{PACKAGED:'true'},external:['playwright-core','esbuild'],
    banner:{js:'#!/usr/bin/env node\nimport { createRequire } from "node:module"; const require = createRequire(import.meta.url);'},
  });
  await cp('src/app/handdrawn-fonts.css',resolve(cwd,'handdrawn-fonts.css'));
  await writeFile(resolve(cwd,'renderer.js'),await bundleRenderer());
  const {js,css}=await bundleCanvasViewer(process.cwd());
  await Promise.all([writeFile(resolve(cwd,'live-viewer.js'),js),writeFile(resolve(cwd,'live-viewer.css'),css)]);
  for (const file of ['LICENSE','public/libraries','public/fonts','public/brand/sketch-v.svg']) {
    await cp(file,resolve(cwd,file),{recursive:true});
  }
  const readme=await readFile('scripts/mcp/README.md','utf8');
  if([...readme.matchAll(/v-excalibur-mcp-([\d.]+)\.tgz/g)].some(m=>m[1]!==mcpVersion))
    throw Error('Update installation examples before packing '+mcpVersion);
  await writeFile(resolve(cwd,'README.md'),readme);
  await writeFile(resolve(cwd,'package.json'), JSON.stringify({
    name:'v-excalibur-mcp',version:mcpVersion,private:true,bin:{'v-excalibur-mcp':bin},
    engines:{node:'>=22'},dependencies:{'playwright-core':playwright.version},
    files:[bin,'handdrawn-fonts.css','renderer.js','live-viewer.js','live-viewer.css','public/brand/sketch-v.svg','public/fonts/**/*.woff2','public/libraries/*.excalidrawlib',
      'public/libraries/LICENSE*','public/libraries/catalog.json','public/libraries/selection.json'],
  },null,2));
  execFileSync(process.execPath,[process.env.npm_execpath!,'pack','--silent','--pack-destination',dest],{cwd,stdio:'inherit'});
  const file='v-excalibur-mcp-'+mcpVersion+'.tgz';
  await mkdir('public/downloads',{recursive:true});
  await cp(resolve(dest,file),resolve('public/downloads',file));
}
void pack();
