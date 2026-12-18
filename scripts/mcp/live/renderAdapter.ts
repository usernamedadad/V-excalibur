import type { SceneElement } from '../../../src/lib/excalidraw/native/design';
import { LiveError } from './state';

export type LiveRenderer=(elements:SceneElement[],selectedIds:string[],changes:unknown[])=>Promise<SceneElement[]>;
export function liveErrorMessage(_error:unknown): never {
  throw new LiveError('native-edit-not-possible','The native renderer could not apply this scoped change. No changes were stored.',422);
}
