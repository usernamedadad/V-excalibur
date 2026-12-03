/** Narrow block-grammar repairs. Preserve node labels, ordering and all relations. */
export function normalizeBlockSource(code: string): string {
  if (!/^\s*block-beta\b/m.test(code)) return code;
  let result = code.replace(/^([ \t]*([A-Za-z_][\w]*)\[[^\n]*\]):::([A-Za-z_][\w]*)[ \t]*$/gm,
    (_match, node, id, className) => `${node}\nclass ${id} ${className}`);
  // An unreferenced container sharing its child's ID creates a cyclic block tree.
  // Rename only that container; ambiguous relationship/class targets stay untouched.
  result = result.replace(/^(\s*block:)([A-Za-z_]\w*)(:\d+)?[ \t]*$/gm, (line, prefix, id, span = '') => {
    if (!new RegExp(`^\\s*${id}\\[`, 'm').test(result)) return line;
    const referenced = result.split('\n').some(row => new RegExp(`\\b${id}\\b`).test(row)
      && (/--|==|~~/.test(row) || /^\s*(?:class|style)\s/.test(row)));
    if (referenced) return line;
    let replacement = `${id}_group`;
    while (new RegExp(`\\b${replacement}\\b`).test(result)) replacement += '_';
    return `${prefix}${replacement}${span}`;
  });
  // Flowchart pipe labels are parsed as extra blocks by the block grammar.
  result = result.replace(/^([ \t]*[A-Za-z_]\w*)[ \t]+-->[ \t]*\|([^|"\r\n]+)\|[ \t]*([A-Za-z_]\w*)[ \t]*$/gm,
    (_match, from, label, to) => `${from} -- "${label}" --> ${to}`);
  return result;
}
