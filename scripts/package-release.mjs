import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {publicDocs,releaseRoots,rootFiles,releaseFileAllowed} from './release-files.mjs';

const files = [...rootFiles];
const directories = releaseRoots;
const excluded = new Set(['node_modules', '.git', '.next', 'output', '.tmp', '.data', '.codex']);
const zip = new JSZip();
async function collect(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (excluded.has(entry.name)) continue;
    const name = path.posix.join(directory, entry.name);
    if(name.startsWith('docs/')&&!publicDocs.has(name))continue;
    if (entry.isDirectory()) await collect(name);
    else if (entry.isFile() && !/\.(log|zip|tsbuildinfo)$/.test(name)) files.push(name);
    else if (entry.isSymbolicLink()) throw new Error(`Release cannot contain symlinks: ${name}`);
  }
}
for (const directory of directories) await collect(directory);
// Check known local credentials without including their names or values in logs.
const env = (await Promise.all(['.env', '.env.local'].map(name => fs.readFile(name, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
})))).join('\n');
const secrets = env.split(/\r?\n/).flatMap(line => {
  const match = line.match(/^\s*[A-Z_]*(?:API_KEY|TOKEN|SECRET)\s*=\s*(.*?)\s*$/);
  const value = match?.[1].replace(/^(['"])(.*)\1$/, '$2');
  return value?.length >= 16 ? [Buffer.from(value)] : [];
});
for (const line of env.split(/\r?\n/)) {
  const match = line.match(/^\s*EXPERIENCE_ACCOUNTS\s*=\s*(.*?)\s*$/);
  if (!match) continue;
  let accounts;
  try { accounts = JSON.parse(match[1].replace(/^(['"])(.*)\1$/, '$2')); }
  catch { throw new Error('Cannot parse local account configuration for release credential checks.'); }
  for (const account of accounts) if (typeof account.apiKey === 'string' && account.apiKey.length >= 16) secrets.push(Buffer.from(account.apiKey));
}
for (const name of [...new Set(files)].sort()) {
  if(!releaseFileAllowed(name))continue;
  assert(!name.split('/').some(part => part.startsWith('.env') && part !== '.env.local.example'));
  const data = await fs.readFile(name);
  assert(!secrets.some(secret => data.includes(secret)), `Local credential found in release file: ${name}`);
  zip.file(name, data);
}
const output = path.resolve('output/release');
await fs.mkdir(output, { recursive: true });
const filename = path.join(output, 'v-excalibur-source.zip');
const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
const verified = await JSZip.loadAsync(data, { checkCRC32: true });
assert(verified.file('Dockerfile') && verified.file('scripts/prepare-runtime-config.mjs'));
assert(!verified.file('.env.local') && !verified.file('gist.md'));
assert(Object.keys(verified.files).filter(name=>!verified.files[name].dir).every(releaseFileAllowed));
assert([...publicDocs].every(name=>verified.file(name)));
await fs.writeFile(filename, data);
console.log(JSON.stringify({ file: filename, files: files.length, bytes: data.length, localCredentialsExcluded: true }));
