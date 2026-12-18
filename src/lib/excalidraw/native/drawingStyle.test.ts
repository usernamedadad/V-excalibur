import {expect, it} from 'vitest';
import {requestedNativeLineStyle, resolveNativeDrawingStyle} from './drawingStyle';

it.each([
  ['给登录架构加一点手绘感', 'handdrawn'],
  ['画一张手绘草图', 'handdrawn'],
  ['Use a hand-drawn visual style.', 'handdrawn'],
  ['Prefer a handwritten font and visible line texture.', 'handdrawn'],
  ['用手写字体和草图风', 'handdrawn'],
  ['不要手绘，要清爽印刷体和直边。', 'plain'],
  ['不要手绘或手写字体，请表达完整关系', 'plain'],
  ['Do not use a hand-drawn style.', 'plain'],
  ['Avoid using handwritten fonts.', 'plain'],
  ['Not hand drawn.', 'plain'],
  ['先不要手绘，后来改成手绘风。', 'handdrawn'],
  ['Draw a Clean Architecture overview for payments.', undefined],
  ['给现代支付系统画架构', undefined],
] as const)('resolves the actual line style in %s', (prompt, lineStyle) => {
  expect(requestedNativeLineStyle(prompt)).toBe(lineStyle);
});

it('honors this request, then its chosen instruction, then appearance, then the standing preference', () => {
  expect(resolveNativeDrawingStyle({prompt:'Use hand-drawn illustrations.',preset:'modern',instruction:'No hand-drawn style.',preference:'现代风'}))
    .toEqual({style:'original',lineStyle:'handdrawn'});
  expect(resolveNativeDrawingStyle({prompt:'构建账单流程图',preset:'original',instruction:'不用手绘',preference:'手绘感'}))
    .toEqual({style:'original',lineStyle:'plain'});
  expect(resolveNativeDrawingStyle({prompt:'画认证系统',preset:'modern',preference:'手绘风'}))
    .toEqual({style:'modern',lineStyle:'plain'});
  expect(resolveNativeDrawingStyle({prompt:'画认证系统',preset:'original',preference:'手绘风'}))
    .toEqual({style:'original',lineStyle:'handdrawn'});
  expect(resolveNativeDrawingStyle({prompt:'不要手绘',preset:'comic'})).toEqual({style:'original',lineStyle:'plain'});
  expect(resolveNativeDrawingStyle({prompt:'手绘风',preset:'comic'})).toEqual({style:'comic',lineStyle:'handdrawn'});
  expect(resolveNativeDrawingStyle({prompt:'画数据流',preset:'original'})).toEqual({style:'original',lineStyle:'default'});
});
