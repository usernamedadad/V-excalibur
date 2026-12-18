import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workspace } from '@/lib/local/database';
import { getProjectHistory, listProjects, updateProject } from '@/lib/projectApi';
import { createTemplateProject } from './templateProject';
import { drawingTemplates } from './templates';

beforeEach(async () => {
  await Promise.all([workspace.projects.clear(), workspace.versions.clear()]);
});
afterEach(() => { vi.restoreAllMocks(); });

const open = (id: string) => createTemplateProject(id, false, new AbortController().signal);
const file = (path: string) => readFileSync('public' + path, 'utf8');

it('opens each bundled drawing with its original element IDs, bindings, motion and first version', async () => {
  const fetchFile = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => new Response(file(String(url))));
  const templates = drawingTemplates.filter(item => item.nativeFile && !item.archived);
  expect(templates.length).toBeGreaterThan(0);
  for (const item of templates) {
    const project = await open(item.id);
    const original = JSON.parse(file(item.nativeFile!));
    expect(fetchFile).toHaveBeenLastCalledWith(item.nativeFile, expect.anything());
    expect(project.name).toBe(item.title[0]);
    expect(project.excalidrawSource).toBe('native');
    expect(project.excalidrawData?.elements).toEqual(original.elements);
    const history = await getProjectHistory(project.id);
    expect(history).toHaveLength(1);
    expect(history[0].snapshot).toEqual(project);
  }
  expect(fetchFile).toHaveBeenCalledTimes(templates.length);
});

it('keeps edits and version numbers independent between copies, including gaps in history', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => new Response(file(String(url))));
  const a = await open('air-quality-platform');
  const b = await open('air-quality-platform');
  expect(a.id).not.toBe(b.id);
  await updateProject(a.id, { name: 'Local draft' });
  const [latest] = await getProjectHistory(a.id);
  await workspace.versions.update(latest.id, { versionNumber: 8 });
  await updateProject(a.id, { name: 'Revised' });
  expect((await getProjectHistory(a.id)).map(v => v.versionNumber)).toEqual([9, 8, 1]);
  expect((await getProjectHistory(b.id)).map(v => v.snapshot.name)).toEqual([b.name]);
});

it('never fetches a URL supplied as an ID or creates an empty project after failure', async () => {
  const fetchFile = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}'))
    .mockResolvedValueOnce(new Response('', { status: 404 }));
  await expect(open('https://example.invalid')).rejects.toThrow();
  expect(fetchFile).not.toHaveBeenCalled();
  await expect(open('azure-aks')).rejects.toThrow();
  await expect(open('azure-aks')).rejects.toThrow();
  fetchFile.mockResolvedValueOnce(new Response(file('/gallery/azure-aks.excalidraw')));
  vi.spyOn(workspace.versions, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'));
  await expect(open('azure-aks')).rejects.toThrow('QuotaExceededError');
  expect(await listProjects()).toEqual([]);
  expect(await workspace.versions.count()).toBe(0);
});
