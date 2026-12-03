import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { workspace } from './database';
import { createProject } from '../projectApi';
import { lastCanvasUrl, readLastCanvas, rememberCanvas } from './lastCanvas';

beforeEach(async () => { await workspace.settings.clear(); await workspace.projects.clear(); });
it('has no destination without a visit record, even when other projects exist', async () => {
  await createProject();
  expect(await readLastCanvas()).toBeUndefined();
});
it('returns the last visited project and mode rather than the latest edited project', async () => {
  const older = await createProject({ lastMode: 'excalidraw' });
  await createProject({ lastMode: 'mermaid' });
  await rememberCanvas(older.id, 'excalidraw');
  expect(await readLastCanvas()).toEqual({ projectId: older.id, mode: 'excalidraw' });
});
it('ignores deleted projects and malformed visit records', async () => {
  await rememberCanvas('deleted', 'mermaid');
  expect(await readLastCanvas()).toBeUndefined();
  await workspace.settings.put({ id: 'last-opened-canvas', value: { projectId: 'x', mode: 'unknown' } });
  expect(await readLastCanvas()).toBeUndefined();
});
it('reopens the stored project without prompt or generation flags', () => {
  expect(lastCanvasUrl({ projectId: 'project & id', mode: 'mermaid' })).toBe('/canvas/mermaid?project=project%20%26%20id');
});
