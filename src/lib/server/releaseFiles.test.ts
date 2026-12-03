import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {publicDocs,releaseFileAllowed} from '../../../scripts/release-files.mjs';
it('ships reviewed user docs and runtime sources',()=>{
 for(const name of [...publicDocs,'README.md','render.yaml','.github/workflows/ci.yml','.env.local.example','src/app/page.tsx','scripts/package-release.mjs'])expect(releaseFileAllowed(name)).toBe(true);
});
it.each(['docs/reviews/report.md','docs/engineering-decisions-and-results.md','docs/new-private-record.md',
 'public/gallery/sources.json','public/readme/sources.json','public/readme/curated-sources.json',
 'public/showcase/manifest.json','public/showcase/product-recordings.json','public/showcase/product-tour-v4.chapters.json',
 'docs/examples/showcase.md','gist.md','.env.local','.git/config','output/screenshot.png','src/../.env.local','docs/reviews/archive.zip','public/private-upload.png',
 'deploy/aliyun/.env','deploy/aliyun/tls/fullchain.pem','deploy/aliyun/private.key'])(
 'excludes private or unreviewed path %s',name=>expect(releaseFileAllowed(name)).toBe(false));
it('excludes private caches and build directories from Docker build context',()=>{
 const patterns=readFileSync('.dockerignore','utf8').split(/\r?\n/).map(line=>line.trim());
 for(const entry of ['.git','.next*','.env*','**/.env*','output','.tmp','.data','.playwright-cli','docs','gist.md'])expect(patterns).toContain(entry);
});
