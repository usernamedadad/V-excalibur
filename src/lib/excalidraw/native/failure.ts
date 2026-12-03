/** Small, serializable failure context. Never contains provider bodies, keys or
 * hidden reasoning; retained with the existing local generation record. */
export interface NativeFailure {
  stage:'material'|'format'|'render'|'save';
  code:string;
  reason?:string;
  elementId?:string;
  libraryItemId?:string;
}
export class NativeSceneFailure extends Error {
  constructor(message:string,readonly diagnostic:NativeFailure){super(message);}
}
export function nativeFailure(error:unknown):NativeFailure|undefined{
  if(error instanceof NativeSceneFailure)return error.diagnostic;
  if(error instanceof Error&&error.cause&&error.cause!==error)return nativeFailure(error.cause);
}

/** Retain actionable internal evidence in diagnostics, not in ordinary chat. */
export function nativeFailureMessage(failure:NativeFailure|undefined):string|undefined {
  if (failure?.code === 'invalid-scene')
    return '这次生成的图形结构未能完成，原画布已保留。请重试。';
  if (failure && ['unbound-connector-outside','unbound-connector-inside','connector-no-corridor','invalid-connection-channel'].includes(failure.code))
    return '这次生成的连线布局存在冲突，未保存结果；原画布已保留。';
  if (failure?.code === 'library-identity-mismatch')
    return '这次生成的素材与图中对象不匹配，未保存结果；原画布已保留。';
  if (failure?.code === 'unknown-library-id')
    return '这次生成引用了不可用的素材，未保存结果；原画布已保留。';
}
