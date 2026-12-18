import { z } from 'zod';
import type {Graph} from './illustrate';
import { graphSchema } from '../../src/lib/excalidraw/library/graph';

const name = z.string().trim().min(1).max(80);
export const pathSchema = z.object({
  style:z.enum(['sketch','cards']).optional(),
  title: graphSchema.shape.title,
  direction: graphSchema.shape.direction,
  paths: z.array(z.array(name).min(2).max(40)).min(1).max(40)
    .describe('Each path lists node names in flow order. Use the same name to share nodes across branches.'),
  symbols: z.array(z.object({node:name,role:name})).max(40).optional()
    .describe('Optional generic roles, e.g. {"node":"Catalog","role":"Search engine"}. Uses editable sketches when available.'),
});

export function compilePaths(input:z.infer<typeof pathSchema>): Graph {
  const names = new Map<string,Graph['nodes'][number]>();
  const edges = new Map<string,Graph['edges'][number]>();
  const roles = new Map(input.symbols?.map(s=>[s.node,s.role]));
  if (roles.size !== (input.symbols?.length ?? 0)) throw Error('Duplicate symbol assignment');
  for (const [index,path] of input.paths.entries()) {
    let prev:string|undefined;
    for (const label of path) {
      if (!names.has(label)) {
        names.set(label,{id:'n'+(names.size+1),label,role:roles.get(label),
          emphasis:index===0 && names.size===0 ? 'focus' : undefined});
      }
      const id = names.get(label)!.id;
      if (prev===id) throw Error('Adjacent identical path nodes');
      if (prev && !edges.has(prev+'-'+id)) edges.set(prev+'-'+id,{from:prev,to:id,emphasis:index===0?'focus':'support'});
      prev=id;
    }
  }
  for (const key of roles.keys()) if (!names.has(key)) throw Error('Unknown symbol node: '+key);
  return {style:input.style,...graphSchema.parse({title:input.title,direction:input.direction,nodes:[...names.values()],edges:[...edges.values()]})};
}
