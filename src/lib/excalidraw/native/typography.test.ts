import { expect, it } from 'vitest';
import { nativeTextFont } from './typography';
import { normalizeSkeleton } from './normalizeSkeleton';
import { skeletonSchema } from './protocol';

it('allows a real heavier Latin display face while retaining Chinese and body handwriting', () => {
  expect(nativeTextFont({ text: 'RAG', fontFamily: 7, fontSize: 44 })).toBe(7);
  expect(nativeTextFont({ text: 'RAG 原理', fontFamily: 7, fontSize: 44 })).toBe(5);
  expect(nativeTextFont({ text: 'Body', fontFamily: 7, fontSize: 20 })).toBe(5);
  const source = { id: 'title', type: 'text', x: 0, y: 0, text: 'RAG', fontFamily: 7, fontSize: 44 };
  expect(skeletonSchema.parse(normalizeSkeleton(source))).toMatchObject(source);
  expect(normalizeSkeleton({ ...source, fontFamily: 2 })).toMatchObject({ fontFamily: 5 });
});
