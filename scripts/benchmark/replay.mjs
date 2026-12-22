import { openRenderer } from '../renderer/session.ts';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const workbench = process.argv.slice(2).includes('--workbench');
const [tag, ...inputs] = process.argv.slice(2).filter(arg => arg !== '--workbench');
if (!tag || !/^[\w-]+$/.test(tag)) throw Error('Specify a run tag');
const suite = !inputs.length;
const holdout = inputs.length === 1 && inputs[0] === '--holdout';
if (holdout) inputs.splice(0,1,...JSON.parse(readFileSync('scripts/benchmark/holdout/sources.json','utf8'))
  .map(({name})=>'scripts/benchmark/holdout/'+name));
const field = inputs.length === 1 && inputs[0] === '--field';
if (field) inputs.splice(0, 1, ...['airflow','billing','cloudhunt','foodloop','intellidoc','observe','rollout','vod','weather']
  .map(name=>'scripts/benchmark/field/'+name));
const expectations = JSON.parse(readFileSync('scripts/benchmark/expected.json', 'utf8'));
if (suite) inputs.push(...Object.keys(expectations).map(name => 'scripts/benchmark/cases/' + name));
const { page, close } = await openRenderer();
const target = resolve('output/benchmark', tag);
mkdirSync(target, { recursive: true });
try {
  for (const prefix of inputs) {
    const read = suffix => JSON.parse(readFileSync(prefix + suffix + '.json', 'utf8'));
    const input = { ...read('.request'), records: read('.records'), workbench };
    if (input.fixture === 'order') input.elements = JSON.parse(readFileSync('scripts/benchmark/cases/order.excalidraw','utf8')).elements;
    const { data, report, png } = await page.evaluate(args => window.benchmark.replay(args), input);
    const file = resolve(target, prefix.split(/[/\\]/).at(-1));
    writeFileSync(file + '.excalidraw', JSON.stringify(data));
    writeFileSync(file + '.json', JSON.stringify(report, null, 2));
    writeFileSync(file + '.png', Buffer.from(png, 'base64'));
    console.log(prefix, JSON.stringify(report.metrics), 'omitted', report.omitted.length);
    if (field || holdout) {
      const edges = input.records.flatMap(record=>record.elements ?? []).filter(e=>e.connection);
      assert.deepEqual(report.omitted,[]);
      for (const metrics of [report.metrics, report.restored]) {
        assert.equal(metrics.dangling,0,prefix);
        assert.ok(metrics.bound >= edges.length,prefix);
        assert.equal(metrics.arrows, input.records.flatMap(record=>record.elements ?? []).filter(e=>e.type==='arrow').length,prefix);
      }
      for (const { id, connection } of edges) {
        const arrow = data.elements.find(e=>e.id===id);
        assert.equal(arrow?.startBinding?.elementId,connection.start.id,id);
        assert.equal(arrow?.endBinding?.elementId,connection.end.id,id);
      }
    }
    if (suite) {
      const name = prefix.split('/').at(-1);
      const expected = expectations[name];
      assert.deepEqual(report.omitted, []);
      for (const metrics of [report.metrics, report.restored]) {
        for (const key of ['textOverlap','lineText','lineNode','conflictPairs','dangling']) assert.equal(metrics[key], 0, name + ': ' + key);
        assert.equal(metrics.bound, expected.edges, name + ': bound edges');
        assert.equal(metrics.arrows, expected.edges, name + ': arrows');
        assert.equal(metrics.measured, expected.edges, name + ': measured edges');
      }
      for (const { connection, id } of input.records.flatMap(record => record.elements ?? [])) {
        if (!connection) continue;
        const edge = data.elements.find(e => e.id === id);
        assert.equal(edge?.startBinding?.elementId, connection.start.id, id);
        assert.equal(edge?.endBinding?.elementId, connection.end.id, id);
      }
      if (expected.edit) assert.deepEqual(report.edits.flatMap(g => g.ids).sort(), expected.edit);
    }
  }
} finally { await close(); }
