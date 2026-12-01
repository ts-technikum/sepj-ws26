// Bäume, Umwandlungen (Array <-> Baum) und KI-generierte Eingabefelder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createViz } from '@sepj/visualization-api';
import { validateTrace } from '@sepj/trace-schema';
import { createApp } from '../src/app.mjs';
import { createMockAdapter } from '../src/llm/adapters/mock.mjs';
import { generate as runGenerate, validateRequest } from '../src/generate/generate.mjs';
import { suggestFields, checkFieldsAnswer } from '../src/generate/fields.mjs';
import { buildUserMessage } from '../src/llm/systemPrompt.mjs';
import { FIELDS_SCHEMA, FIELDS_PROMPT_VERSION } from '../src/llm/fieldsPrompt.mjs';
import { evaluateCase } from '../eval/evaluate.mjs';

const schema = JSON.parse(readFileSync(new URL('../../../packages/trace-schema/trace.schema.json', import.meta.url), 'utf8'));
const { cases } = JSON.parse(readFileSync(new URL('../eval/cases.json', import.meta.url), 'utf8'));

async function withApi(options, fn) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}
const post = (base, path, body) => fetch(base + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const traceOf = (events) => JSON.parse(JSON.stringify({ version: '1.0', events }));

// --- viz-Laufzeit: Baum-Operationen ---------------------------------------

test('viz.tree und schrittweises Ändern erzeugen gültige Events mit prev', () => {
  const { viz, events } = createViz();
  viz.tree('t', { nodes: [{ id: 'a', label: 5 }], edges: [] });
  viz.addNode('t', { id: 'b', label: '3' });
  viz.addEdge('t', { id: 'a-b', from: 'a', to: 'b', side: 'left' });
  viz.setLabel('t', 'b', 4);
  viz.step({ explanation: 'x' });
  viz.removeEdge('t', 'a-b');
  viz.addEdge('t', { from: 'a', to: 'b', side: 'right' });
  viz.removeNode('t', 'b');
  viz.step({ explanation: 'y' });

  assert.deepEqual(validateTrace(traceOf(events), schema), []);
  assert.deepEqual(events[0], { op: 'graph', id: 't', nodes: [{ id: 'a', label: '5' }], edges: [], directed: true, layout: 'tree', group: 0 });
  assert.deepEqual(events.find((e) => e.op === 'setLabel'), { op: 'setLabel', id: 't', nodeId: 'b', label: '4', prev: '3', group: 0 });
  assert.equal(events.find((e) => e.op === 'removeEdge').prev.side, 'left');
  // Kante ohne id bekommt "von-nach".
  assert.equal(events.filter((e) => e.op === 'addEdge')[1].edge.id, 'a-b');
  const removed = events.find((e) => e.op === 'removeNode');
  assert.equal(removed.prev.node.label, '4');
  assert.deepEqual(removed.prev.edges.map((e) => e.id), ['a-b']);
});

test('viz-Laufzeit lehnt falsche Baum-Operationen mit klarer Meldung ab', () => {
  const { viz } = createViz();
  viz.tree('t', { nodes: [{ id: 'a' }], edges: [] });
  assert.throws(() => viz.addNode('t', { id: 'a' }), /existiert schon/);
  assert.throws(() => viz.addEdge('t', { from: 'a', to: 'x' }), /Knoten "x" existiert nicht/);
  assert.throws(() => viz.addEdge('t', { from: 'a', to: 'a', side: 'mitte' }), /Erlaubt: left, right/);
  assert.throws(() => viz.setLabel('t', 'x', 1), /existiert nicht/);
  assert.throws(() => viz.removeNode('t', 'x'), /existiert nicht/);
  assert.throws(() => viz.graph('g', { nodes: [], edges: [], layout: 'kreis' }), /Erlaubt: graph, tree/);
  assert.throws(() => viz.graph('g', { nodes: [{ id: 'a' }, { id: 'a' }], edges: [] }), /doppelt/);
  viz.array('a', [1]);
  assert.throws(() => viz.addNode('a', { id: 'b' }), /Kein Graph/);
});

test('Trace-Schema kennt side und layout und lehnt Tippfehler ab', () => {
  const bad = traceOf([{ op: 'graph', id: 't', nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', from: 'a', to: 'b', side: 'links' }], layout: 'baum', group: 0 }]);
  const errors = validateTrace(bad, schema).join('\n');
  assert.match(errors, /"links" nicht erlaubt/);
  assert.match(errors, /"baum" nicht erlaubt/);
});

// --- Umwandlungen über die echte Sandbox ----------------------------------

test('Array zu Baum: Heap aus Array, Array und Baum bleiben in jedem Schritt gleich', () => withApi({}, async (base) => {
  const res = await post(base, '/api/generate', { prompt: 'Max-Heap aus Array aufbauen', data: '3, 9, 2, 1, 4, 5' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.input, { kind: 'array', values: [3, 9, 2, 1, 4, 5] });
  assert.deepEqual(validateTrace(body.trace, schema), []);

  // Nachspielen und nach jedem Schritt vergleichen: Knoten ni zeigt a[i].
  let a = [];
  const labels = new Map();
  for (const e of body.trace.events) {
    if (e.op === 'array') a = [...e.values];
    if (e.op === 'swap') [a[e.i], a[e.j]] = [a[e.j], a[e.i]];
    if (e.op === 'graph') e.nodes.forEach((n) => labels.set(n.id, n.label));
    if (e.op === 'setLabel') labels.set(e.nodeId, e.label);
    if (e.op === 'step') a.forEach((v, i) => assert.equal(labels.get('n' + i), String(v), `Schritt ${e.group}, Index ${i}`));
  }
  assert.ok(a.every((v, i) => i === 0 || a[(i - 1) >> 1] >= v), `kein Max-Heap: ${a}`);
}));

test('Baum zu Array: Eingabefelder holen, ausfüllen, Inorder ergibt sortiertes Array', () => withApi({}, async (base) => {
  const fieldsRes = await post(base, '/api/fields', { prompt: 'Inorder-Traversierung, Baum zu Array' });
  assert.equal(fieldsRes.status, 200);
  const suggestion = await fieldsRes.json();
  assert.equal(suggestion.status, 'ok');
  assert.deepEqual(suggestion.fields.map((f) => [f.name, f.type]), [['edges', 'graph'], ['root', 'text']]);

  const fields = [
    { name: 'edges', label: 'Kanten des Baums', value: '20-10, 20-30, 10-15' },
    { name: 'root', label: 'Wurzel', value: '20' },
  ];
  const body = await (await post(base, '/api/generate', { prompt: 'Inorder-Traversierung, Baum zu Array', fields })).json();
  assert.equal(body.status, 'ok');
  assert.equal(body.inputSource, 'user');
  assert.equal(body.input.start, '20');
  assert.deepEqual(body.input.edges.map((e) => e.side), ['left', 'right', 'right']);
  assert.deepEqual(validateTrace(body.trace, schema), []);
  let out = [];
  for (const e of body.trace.events) {
    if (e.op === 'array') out = [...e.values];
    if (e.op === 'set') out[e.index] = e.value;
  }
  assert.deepEqual(out, ['10', '15', '20', '30']);
}));

test('Eval-Fälle für Bäume bestehen mit dem Mock', async () => {
  for (const id of ['tree-heap-user', 'tree-inorder-user', 'tree-bst-from-array']) {
    const c = cases.find((x) => x.id === id);
    const result = await runGenerate({ prompt: c.prompt, data: c.data }, { llm: createMockAdapter() });
    const { pass, checks } = evaluateCase(c, result);
    assert.equal(pass, true, `${id}: ${JSON.stringify(checks)}`);
  }
});

// --- /api/fields ------------------------------------------------------------

test('/api/fields: binäre Suche braucht Werte und gesuchten Wert', () => withApi({}, async (base) => {
  const res = await post(base, '/api/fields', { prompt: 'Binäre Suche' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.algorithm, 'Binäre Suche');
  assert.deepEqual(body.fields.map((f) => f.name), ['values', 'target']);
  assert.equal(body.fields[1].type, 'number');
  assert.equal(body.meta.provider, 'mock');
  assert.equal(body.meta.promptVersion, FIELDS_PROMPT_VERSION);

  // Mit den ausgefüllten Feldern generieren: target kommt aus dem zweiten Feld.
  const gen = await (await post(base, '/api/generate', {
    prompt: 'Binäre Suche',
    fields: [{ name: 'values', label: 'Sortierte Werte', value: '2, 4, 6, 8' }, { name: 'target', label: 'Gesuchter Wert', value: '6' }],
  })).json();
  assert.deepEqual(gen.input, { kind: 'search', values: [2, 4, 6, 8], target: 6, sorted: true });
}));

test('/api/fields: Rückfrage, ungültige Anfrage, falsche Methode', () => withApi({}, async (base) => {
  const clarify = await (await post(base, '/api/fields', { prompt: 'Mach was Schönes' })).json();
  assert.equal(clarify.status, 'clarify');
  assert.ok(clarify.question.length > 0);

  const bad = await post(base, '/api/fields', { prompt: '', data: 'x' });
  assert.equal(bad.status, 400);
  const badBody = await bad.json();
  assert.equal(badBody.error, 'INVALID_REQUEST');
  assert.equal(badBody.details.length, 2);

  const get = await fetch(base + '/api/fields');
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
}));

test('/api/fields: Korrekturrunde nach ungültigen Feldern', async () => {
  const wrong = { status: 'ok', algorithm: 'X', question: '', fields: [{ name: 'Werte!', label: '', type: 'zahl', example: 'abc', help: '' }] };
  const right = { status: 'ok', algorithm: 'X', question: '', fields: [{ name: 'n', label: 'n', type: 'number', example: '5', help: '' }] };
  const llm = createMockAdapter({ script: [wrong, right] });
  const seen = [];
  const spy = { ...llm, complete: (args) => { seen.push(args); return llm.complete(args); } };
  const out = await suggestFields({ prompt: 'Fakultät' }, { llm: spy });
  assert.equal(out.meta.attempts, 2);
  assert.deepEqual(out.fields, right.fields);
  assert.equal(seen[0].schema, FIELDS_SCHEMA);
  const repair = seen[1].messages.at(-1).content;
  assert.match(repair, /fields\[0\]\.name/);
  assert.match(repair, /fields\[0\]\.type: "zahl" nicht erlaubt/);
});

test('checkFieldsAnswer: Grenzen und Zahlenbeispiel', () => {
  const field = (o) => ({ name: 'n', label: 'n', type: 'number', example: '5', help: '', ...o });
  const many = Array.from({ length: 6 }, (_, i) => field({ name: 'f' + i }));
  assert.match(checkFieldsAnswer(JSON.stringify({ status: 'ok', algorithm: 'X', fields: many })).errors[0], /höchstens 5/);
  assert.match(checkFieldsAnswer(JSON.stringify({ status: 'ok', algorithm: 'X', fields: [field({ example: 'fünf' })] })).errors[0], /muss das Beispiel eine Zahl sein/);
  assert.match(checkFieldsAnswer(JSON.stringify({ status: 'ok', algorithm: 'X', fields: [field(), field()] })).errors[0], /doppelt/);
  assert.deepEqual(checkFieldsAnswer('kein json').errors, ['Antwort ist kein gültiges JSON']);
});

test('FIELDS_SCHEMA erfüllt die Regeln der Structured Outputs', () => {
  const walk = (s, path) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false, path);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), path);
      for (const [k, v] of Object.entries(s.properties)) walk(v, `${path}.${k}`);
    }
    for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']) assert.ok(!(key in s), `${path}: ${key}`);
    if (s.items) walk(s.items, `${path}[]`);
  };
  walk(FIELDS_SCHEMA, 'fields');
});

// --- /api/generate mit Feldern --------------------------------------------

test('validateRequest prüft ausgefüllte Felder', () => {
  assert.deepEqual(validateRequest({ prompt: 'x', fields: [{ name: 'values', label: 'Werte', value: '1, 2' }] }), []);
  assert.match(validateRequest({ prompt: 'x', fields: 'a' })[0], /Liste/);
  const errs = validateRequest({ prompt: 'x', fields: [{ name: 'A b', label: '', value: 3, extra: 1 }] }).join('\n');
  assert.match(errs, /unbekannte Felder extra/);
  assert.match(errs, /\.name/);
  assert.match(errs, /\.label/);
  assert.match(errs, /\.value: muss ein String sein/);
  assert.match(validateRequest({ prompt: 'x', fields: [{ name: 'a', label: 'A', value: 'x'.repeat(1001) }] }).join('\n'), /höchstens 1000 Zeichen/);
  const six = Array.from({ length: 6 }, (_, i) => ({ name: 'f' + i, label: 'F', value: '' }));
  assert.match(validateRequest({ prompt: 'x', fields: six }).join('\n'), /höchstens 5 Felder/);
});

test('buildUserMessage schreibt Felder mit Bezeichnung und lässt leere weg', () => {
  const msg = buildUserMessage({
    prompt: 'Binäre Suche', data: '',
    fields: [{ name: 'values', label: 'Werte', value: ' 1, 2 ' }, { name: 'target', label: 'Gesuchter Wert', value: '' }],
  });
  assert.equal(msg, '<wunsch>\nBinäre Suche\n</wunsch>\n\n<daten>\nWerte (values): 1, 2\n</daten>');
  assert.match(buildUserMessage({ prompt: 'x', data: '', fields: [{ name: 'a', label: 'A', value: ' ' }] }), /keine eigenen Daten/);
});
