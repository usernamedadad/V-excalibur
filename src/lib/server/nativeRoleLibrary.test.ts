import {expect,it} from 'vitest';
import {libraryDesignCatalog} from '@/lib/excalidraw/library/catalog';
import {nativeSceneLibraryContext} from './nativeLibraryContext';
import {requestNativeLibrary} from './nativeRequestLibrary';
import {executeNativeLibraryTool} from './nativeLibraryTools';

const prompt = 'Architecture overview with a diagram: Next.js App Router PWA, Supabase (Auth, Postgres with RLS, Storage, Realtime, Edge Functions), OCR with Gemini/OpenAI fallback, async receipt pipeline on AWS (S3/SQS/Lambda via CDK).';
const catalog=libraryDesignCatalog(), ids=['lib-system-symbols-50','lib-system-symbols-16','lib-system-symbols-66','lib-system-symbols-12'];
const hit = (queries:string[], pool = requestNativeLibrary(catalog,prompt), intent = prompt) =>
  executeNativeLibraryTool('search_library',{queries},pool,intent).results ?? [];

it('supplies curated neutral component hints before a model lookup, but never inserts or replaces an icon', () => {
  const pool=requestNativeLibrary(catalog,prompt);
  const hints=nativeSceneLibraryContext(pool,prompt,[]);
  expect(Array.isArray(hints)).toBe(false);
  if (Array.isArray(hints)) throw new Error('expected rows');
  expect(hints.rows.map(x=>x[0])).toEqual(expect.arrayContaining(ids));
  expect(hints.rows.map(x=>x[0])).toContain('lib-aws-architecture-74');
  expect(hints.rows.map(x=>x[0])).not.toContain('lib-astronomy-5');
  const reduced = pool.filter(item => !ids.includes(item.libraryItemId));
  const missing = nativeSceneLibraryContext(reduced,prompt,[]);
  expect(Array.isArray(missing) ? missing.map(i=>i.libraryItemId) : missing.rows.map(i=>i[0]))
    .not.toContain(ids[0]);
});
it('ranks qualified and short Supabase component requests correctly in the real library', () => {
  expect(hit(['Auth','Storage','Realtime','Edge Functions','文件存储']).map(x=>x.items[0]?.libraryItemId))
    .toEqual([...ids,'lib-system-symbols-17']);
  expect(hit(['Supabase Auth','Supabase Storage','Supabase Realtime','Supabase Edge Functions']).map(x=>x.items[0]?.libraryItemId))
    .toEqual(ids);
  expect(hit(['AWS S3','AWS Secrets Manager','AWS DocumentDB','AWS OpenSearch Service']).map(x=>x.items[0]?.libraryItemId))
    .toEqual(['lib-aws-architecture-74','lib-aws-architecture-197','lib-aws-architecture-53','lib-aws-architecture-14']);
  for (const row of hit(['Firebase Realtime Database','AWS Storage','Cloudflare Edge Functions']))
    expect(row.items.some(i=>ids.includes(i.libraryItemId))).toBe(false);
  expect(hit(['Realtime','Edge Functions'],catalog,'generic architecture').flatMap(x=>x.items.map(i=>i.libraryItemId)))
    .not.toContain(ids[2]);
});
it('does not resolve AI brands to generic model icons or the constellation, but keeps explicit astronomy', () => {
  const gemini='lib-astronomy-5';
  expect(hit(['Gemini','Google Gemini','OpenAI'],catalog).map(x=>x.items.map(i=>i.libraryItemId))).toEqual([[],[],[]]);
  const astronomy=requestNativeLibrary(catalog,'Draw the Gemini constellation');
  expect(hit(['Gemini','Gemini zodiac symbol'],astronomy,'Draw the Gemini constellation').map(x=>x.items[0]?.libraryItemId))
    .toEqual([gemini,gemini]);
  expect(requestNativeLibrary(catalog,prompt,[gemini]).some(i=>i.libraryItemId===gemini)).toBe(true);
});
