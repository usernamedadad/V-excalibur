import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

// Compile before pruning dev dependencies: next.config.ts otherwise needs
// TypeScript at runtime. Generate from the source config to avoid drift.
const filename = 'next.config.ts';
const source = await fs.readFile(filename, 'utf8');
const result = ts.transpileModule(source, {
  fileName: filename,
  reportDiagnostics: true,
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    isolatedModules: true,
  },
});
const errors = result.diagnostics?.filter(d => d.category === ts.DiagnosticCategory.Error) || [];
if (errors.length) {
  throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCanonicalFileName: name => name,
    getCurrentDirectory: () => process.cwd(),
    getNewLine: () => '\n',
  }));
}
const destination = path.resolve('output/docker/next.config.mjs');
await fs.mkdir(path.dirname(destination), { recursive: true });
await fs.writeFile(destination, result.outputText);
console.log('Prepared output/docker/next.config.mjs');
