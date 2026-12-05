import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { FeedbackError } from './security';

export type FeedbackItem = {
  id: string; content: string; contact: string; page: string; browser: string; release: string;
  createdAt: string; state: 'pending' | 'done'; screenshot: boolean;
};
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function directory() { return path.resolve(process.env.FEEDBACK_STORAGE_DIR || '.data/feedback'); }
function filename(id: string, suffix = '.json') {
  if (!idPattern.test(id)) throw new FeedbackError('反馈不存在', 404);
  return path.join(directory(), id + suffix);
}
async function remove(id: string) {
  await Promise.all(['.json', '.jpg'].map(suffix => unlink(filename(id, suffix)).catch(() => {})));
}
export async function listFeedback(): Promise<FeedbackItem[]> {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const files = (await readdir(directory())).filter(file => file.endsWith('.json') && idPattern.test(file.slice(0, -5)));
  const items: FeedbackItem[] = [];
  for (const file of files) {
    const item = JSON.parse(await readFile(path.join(directory(), file), 'utf8')) as FeedbackItem;
    if (Date.parse(item.createdAt) < Date.now() - 90 * 86400_000) continue;
    items.push(item);
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function feedbackImage(id: string) {
  try { return await readFile(filename(id, '.jpg')); }
  catch (error) { if (error instanceof FeedbackError) throw error; throw new FeedbackError('截图不存在', 404); }
}
export async function saveFeedback(data: Omit<FeedbackItem, 'id' | 'createdAt' | 'state' | 'screenshot'>, image?: File) {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const existing = await readdir(directory());
  for (const file of existing.filter(file => file.endsWith('.json') && idPattern.test(file.slice(0, -5)))) {
    const item = JSON.parse(await readFile(path.join(directory(), file), 'utf8')) as FeedbackItem;
    if (Date.parse(item.createdAt) < Date.now() - 90 * 86400_000) await remove(item.id);
  }
  if ((await listFeedback()).length >= 500) throw new FeedbackError('反馈暂时已满，请稍后再试', 503);
  let jpeg: Buffer | undefined;
  if (image) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > 4 * 1024 * 1024) {
      throw new FeedbackError('截图请使用不超过 4MB 的 PNG、JPEG 或 WebP 图片', 422);
    }
    try {
      jpeg = await sharp(Buffer.from(await image.arrayBuffer()), { limitInputPixels: 16_000_000 })
        .rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 65 }).toBuffer();
    } catch { throw new FeedbackError('无法读取这张截图，请换一张图片', 422); }
    if (jpeg.length > 512_000) throw new FeedbackError('截图内容过大，请裁剪后重试', 422);
  }
  const item: FeedbackItem = { ...data, id: randomUUID(), createdAt: new Date().toISOString(), state: 'pending', screenshot: Boolean(jpeg) };
  try {
    if (jpeg) await writeFile(filename(item.id, '.jpg'), jpeg, { mode: 0o600, flag: 'wx' });
    await writeFile(filename(item.id), JSON.stringify(item), { mode: 0o600, flag: 'wx' });
    return item.id;
  } catch (error) { await remove(item.id); throw error; }
}
export async function updateFeedback(id: string, state: FeedbackItem['state']) {
  let item: FeedbackItem;
  try { item = JSON.parse(await readFile(filename(id), 'utf8')); }
  catch (error) { if (error instanceof FeedbackError) throw error; throw new FeedbackError('反馈不存在', 404); }
  const temporary = filename(id, '.' + randomUUID() + '.tmp');
  await writeFile(temporary, JSON.stringify({ ...item, state }), { mode: 0o600, flag: 'wx' });
  try { await rename(temporary, filename(id)); }
  finally { await unlink(temporary).catch(() => {}); }
}
