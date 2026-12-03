import { expect, it } from 'vitest';
import { nativeFailure, nativeFailureMessage, NativeSceneFailure } from './failure';

it('keeps detailed format evidence out of ordinary chat while retaining it in diagnostics', () => {
  const diagnostic = { stage: 'format' as const, code: 'invalid-scene', reason: 'internal r2 contentRows detail' };
  const wrapped = new Error('failed', { cause: new NativeSceneFailure('internal r2 contentRows detail', diagnostic) });
  expect(nativeFailure(wrapped)).toEqual(diagnostic);
  expect(nativeFailureMessage(nativeFailure(wrapped))).toBe('这次生成的图形结构未能完成，原画布已保留。请重试。');
});

it('explains rejected connector channels without publishing internal element IDs', () => {
  expect(nativeFailureMessage({stage:'render',code:'invalid-connection-channel',elementId:'arrow-internal-3'}))
    .toBe('这次生成的连线布局存在冲突，未保存结果；原画布已保留。');
});
