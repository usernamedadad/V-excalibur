import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { workspace } from './database';
import { createProject, getProject, updateProject } from '../projectApi';
import { writeImageChat } from './attachmentChat';
import { mergeImageChat } from '../attachments/chat';
import { attachmentProjectRevision } from '../attachments/destination';
import { commitPreparedImage } from './attachmentImage';
import type { ChatMessage } from '../shared/types';

beforeEach(async () => { await Promise.all(workspace.tables.map(table => table.clear())); });
const image = (id = 'one', batchId = 'batch'): ChatMessage => ({ id: `image-${id}`, role: 'user', content: 'photo.png',
  imageUrl: 'data:image/png;base64,AAAA', attachment: { id, batchId, name: 'photo.png', status: 'processing' } });
it('posts and retries an image without duplicating it or losing newer conversation', async () => {
  const project = await createProject();
  await writeImageChat(project.id, null, { messages: [image()] });
  await updateProject(project.id, { messages: [image(), { role: 'assistant', content: '后续消息' }] });
  await writeImageChat(project.id, null, { batchId: 'batch', status: 'error', error: '识别失败' });
  await writeImageChat(project.id, null, { messages: [image()] });
  const saved = await getProject(project.id);
  expect(saved.messages).toHaveLength(2);
  expect(saved.messages?.[0].attachment?.status).toBe('processing');
  expect(saved.messages?.[1].content).toBe('后续消息');
});
it('rejects writes to a switched draft without changing its messages', async () => {
  const project = await createProject(); await updateProject(project.id, { draftSessionId: 'new-session' } as never);
  await expect(writeImageChat(project.id, null, { messages: [image()] })).rejects.toThrow('图稿已切换');
  expect((await getProject(project.id)).messages).toEqual([]);
});
it('keeps image chat stable throughout preparation, so current-canvas revision checks still pass', async () => {
  const project = await createProject();
  await writeImageChat(project.id, null, { messages: [image()] });
  const captured = await getProject(project.id), revision = await attachmentProjectRevision(captured);
  await commitPreparedImage(project.id, revision, { kind: 'native_scene', scene: { elements: [
    { id: 'card', type: 'rectangle', x: 0, y: 0, width: 100, height: 80 },
  ] }, summary: '已加入图形' }, new File(['bytes'], 'photo.png', { type: 'image/png' }), 'insert', new AbortController().signal);
  const committed = await getProject(project.id);
  await writeImageChat(project.id, committed.draftSessionId || committed.draftId || null, { batchId: 'batch', status: 'done' });
  const saved = await getProject(project.id);
  expect(saved.messages?.[0].attachment?.status).toBe('done');
  expect(saved.messages?.at(-1)?.content).toBe('已加入图形');
  expect(saved.excalidrawData?.elements).toEqual([expect.objectContaining({type:'rectangle',width:100,height:80})]);
  expect(saved.excalidrawData?.elements?.[0].id).toEqual(expect.any(String));
  expect(saved.excalidrawData?.elements?.[0].id).not.toBe('card'); // Imports remap IDs to avoid collisions.
});
it('retains the new image input when an explicit replacement starts another draft', async () => {
  const project = await createProject(); await updateProject(project.id, { messages: [{ role: 'user', content: '旧问题' }] });
  await writeImageChat(project.id, null, { messages: [image()] });
  const captured = await getProject(project.id);
  await commitPreparedImage(project.id, await attachmentProjectRevision(captured), { kind: 'native_scene', scene: { elements: [] } },
    new File(['x'], 'photo.png', { type: 'image/png' }), 'replace', new AbortController().signal);
  const saved = await getProject(project.id);
  expect(saved.messages?.filter(message => message.role === 'user')).toEqual([image()]);
  expect(saved.draftSessionId).toBeTruthy();
});
it('rejects an image commit if the original project changed during preparation', async () => {
  const project = await createProject(); await writeImageChat(project.id, null, { messages: [image()] });
  const revision = await attachmentProjectRevision(await getProject(project.id));
  await updateProject(project.id, { excalidrawData: { elements: [{ id: 'manual-edit', type: 'text', text: '保留' }] } });
  await expect(commitPreparedImage(project.id, revision, { kind: 'native_scene', scene: { elements: [] } },
    new File(['x'], 'photo.png', { type: 'image/png' }), 'insert', new AbortController().signal)).rejects.toThrow('项目已改变');
  expect((await getProject(project.id)).excalidrawData?.elements?.[0].id).toBe('manual-edit');
});
it('updates only image status in optimistic UI, preserving concurrent text turns', () => {
  const live = [image(), { role: 'user' as const, content: '新问题' }];
  const patched = mergeImageChat(live, [{ ...image(), attachment: { ...image().attachment!, status: 'cancelled' } }]);
  expect(patched[1]).toEqual(live[1]); expect(patched[0].attachment?.status).toBe('cancelled');
});
