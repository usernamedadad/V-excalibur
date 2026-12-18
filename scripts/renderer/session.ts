import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

declare const PACKAGED: boolean;

export async function bundleRenderer() {
  const base = fileURLToPath(new URL('../../', import.meta.url));
  const { build } = await import('esbuild');
  const bundle = await build({
    entryPoints: [resolve(base,'scripts/renderer/browser.ts')], bundle: true, write: false, format: 'iife', globalName: 'benchmark',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    loader: { '.woff2': 'empty', '.css': 'empty' },
  });
  return bundle.outputFiles[0].text;
}

export async function openRenderer() {
  const base = fileURLToPath(new URL('../../', import.meta.url));
  const content = typeof PACKAGED !== 'undefined' && PACKAGED
    ? await readFile(resolve(base,'renderer.js'),'utf8') : await bundleRenderer();
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined) });
  const root = resolve(base,'public');
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost') return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
      const path = resolve(root, '.' + decodeURIComponent(url.pathname));
      return path.startsWith(root + sep) ? route.fulfill({ path }) : route.abort();
    });
    await page.goto('http://localhost/');
    await page.evaluate(() => { Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/' }); });
    // Headless pages do not inherit the workspace font declarations. Register
    // the same faces before the first synchronous SDK text measurement.
    const stylesheet=typeof PACKAGED !== 'undefined' && PACKAGED
      ? resolve(base,'handdrawn-fonts.css') : resolve(base,'src/app/handdrawn-fonts.css');
    await page.addStyleTag({content:await readFile(stylesheet,'utf8')});
    await page.addScriptTag({ content });
    return { page, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
