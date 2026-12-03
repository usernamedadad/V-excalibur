import { expect, it, vi } from 'vitest';
import { prepareAutoImage } from './prepareAutoImage';
import { attachmentJson } from './run';
vi.mock('./run', () => ({ attachmentJson: vi.fn(async () => ({ kind: 'native_scene', scene: {} })) }));

it('keeps image requests and selected instructions within the same 20000-character server budget', async () => {
  const prompt = 'a'.repeat(3500), text = 'b'.repeat(3000);
  await prepareAutoImage({ kind: 'auto_image', mode: 'excalidraw', prompt,
    item: { id: 'image', name: 'image.png', file: new File(['image'], 'image.png', { type: 'image/png' }) } },
  new AbortController().signal, { drawingInstruction: { id: 'user:example', name: 'Example', description: '', text } });
  const form = vi.mocked(attachmentJson).mock.calls[0][1].body as FormData;
  expect(vi.mocked(attachmentJson).mock.calls[0][0]).toBe('/api/visual/prepare');
  expect(String(form.get('prompt'))).toContain(prompt);
  expect(String(form.get('prompt'))).toContain(text);
  expect(String(form.get('prompt')).length).toBeLessThan(20_000);
});
