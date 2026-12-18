import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';

export async function bundleCanvasViewer(root:string) {
  const {build}=await import('esbuild');
  const result=await build({
    absWorkingDir:root,entryPoints:[resolve(root,'scripts/mcp/live/viewer.tsx')],
    outfile:'live-viewer.js',write:false,bundle:true,minify:true,
    banner:{js:"window.EXCALIDRAW_ASSET_PATH = '/';"},format:'iife',target:'es2022',conditions:['production'],jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
    plugins:[{
      name:'offline-excalidraw-fonts',setup(build){
        // Keep Excalidraw's font resolution, but don't include an online CDN
        // fallback in a private, offline drawing. The CSP enforces local fonts.
        build.onLoad({filter:/[\\/]@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/].*\.js$/},async args=>{
          const source=await readFile(args.path,'utf8');
          const marker=source.indexOf('ASSETS_FALLBACK_URL');
          const start=marker<0?-1:source.indexOf('https://esm.sh/',marker);
          const suffix='/dist/prod/';
          const end=start<0?-1:source.indexOf(suffix,start);
          if(start<0 || end<0 || source.charCodeAt(start-1)!==96 || source.charCodeAt(end+suffix.length)!==96)return;
          return {contents:source.slice(0,start)+String.fromCharCode(36)+'{window.location.origin}/'+source.slice(end+suffix.length),loader:'js'};
        });
      }
    }],
    loader:{'.woff2':'dataurl','.woff':'dataurl','.png':'dataurl','.svg':'dataurl'},
  });
  const js=result.outputFiles.find(file=>file.path.endsWith('.js'));
  const css=result.outputFiles.find(file=>file.path.endsWith('.css'));
  if (!js || !css) throw new Error('Incomplete live canvas viewer bundle.');
  return {js:js.contents,css:css.contents};
}
