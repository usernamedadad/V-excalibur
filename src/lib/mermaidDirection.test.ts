import { expect, it } from 'vitest';
import { supportsMermaidDirection, withMermaidDirection, mermaidSourceDirection } from './mermaidDirection';
it.each(['TD','LR','BT','RL'] as const)('changes only the top-level flowchart direction to %s',direction=>{
  const source='%% AutoFlow title: "Example"\nflowchart TD\nsubgraph g\ndirection RL\nA-->B\nend';
  const result=withMermaidDirection(source,direction);
  expect(result).toContain(`flowchart ${direction}`);
  expect(mermaidSourceDirection(result)).toBe(direction);
  expect(result).toContain('direction RL\nA-->B');
  expect(result).toContain('%% AutoFlow title: "Example"');
});
it('keeps nested state direction while changing the root',()=>{
  const source='stateDiagram-v2\nstate Group {\ndirection RL\nA-->B\n}\ndirection LR\nGroup-->Done';
  expect(withMermaidDirection(source,'BT')).toContain('}\n    direction BT\nGroup-->Done');
  expect(withMermaidDirection(source,'BT')).toContain('direction RL\nA-->B');
  expect(mermaidSourceDirection(source)).toBe('LR');
  expect(mermaidSourceDirection(withMermaidDirection(source,'BT'))).toBe('BT');
});
it('does not pretend a sequence, chart or mindmap can rotate',()=>{
  for(const source of ['sequenceDiagram\nA->>B:Hello','gantt\nsection Test','pie\n"A":1','mindmap\nroot((A))']) {
    expect(supportsMermaidDirection(source)).toBe(false);
    expect(withMermaidDirection(source,'RL')).toBe(source);
  }
});
