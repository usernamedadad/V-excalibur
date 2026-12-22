// Acceptance against the two packed artifacts, not whichever files were last bundled in output/.
// No model calls or foreground browser. Run from the source checkout with dev dependencies installed.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const output=resolve('output');
mkdirSync(output,{recursive:true});
const run=mkdtempSync(join(output,'qa-live-first-'));
const current=readFileSync('scripts/mcp/version.ts','utf8').match(/mcpVersion\s*=\s*['"]([\d.]+)['"]/)[1];
function unpack(version){
  const dest=join(run,version);
  mkdirSync(dest);
  execFileSync('tar',['-xzf',resolve('public/downloads','v-excalibur-mcp-'+version+'.tgz'),'-C',dest],{stdio:'inherit'});
  return join(dest,'package','scripts','mcp','server.mjs');
}
const environment={...process.env,MCP_OPEN_BROWSER:'0',QA_BASELINE_ENTRY:unpack('1.4.5'),QA_CANDIDATE_ENTRY:unpack(current)};
delete environment.MCP_LEGACY_TOOLS;
delete environment.MCP_BENCHMARK_MODE;
execFileSync(process.execPath,['--import','tsx','--test','scripts/mcp/prepareArtwork.test.ts','scripts/mcp/live/edit.test.ts','scripts/mcp/live/state.test.ts','scripts/mcp/live/drawing.test.ts'],{env:environment,stdio:'inherit',timeout:60000});
for(const test of ['capture-canvas-first-baseline.mjs','verify-canvas-first.mjs']){
  execFileSync(process.execPath,[join('scripts','mcp','live',test)],{env:environment,stdio:'inherit',timeout:300000});
}
