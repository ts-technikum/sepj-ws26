import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.mjs';
import { createMockAdapter } from '../src/llm/adapters/mock.mjs';
import { createRateLimiter } from '../src/rateLimit.mjs';

async function withApi(options, fn) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}
const post = (base, path, body) => fetch(base + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});

// Mock, der zählt, wie oft das Modell aufgerufen wird.
function countingMock() {
  const inner = createMockAdapter();
  const llm = { ...inner, calls: 0, complete: async (args) => { llm.calls++; return inner.complete(args); } };
  return llm;
}

const arrayValues = (trace) => trace.events.find((e) => e.op === 'array').values;

test('run: derselbe Code mit neuen Werten, ohne erneuten Modellaufruf', () => {
  const llm = countingMock();
  return withApi({ llm }, async (base) => {
    const gen = await (await post(base, '/api/generate', { prompt: 'Zeig mir Bubble Sort', data: '5, 3, 8, 1' })).json();
    assert.equal(gen.status, 'ok');
    assert.equal(llm.calls, 1);

    const res = await post(base, '/api/run', { algorithm: gen.algorithm, code: gen.code, input: { kind: 'array', values: [9, 7, 4, 2, 1] } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(llm.calls, 1, 'run darf das Modell nicht aufrufen');
    assert.equal(body.status, 'ok');
    assert.equal(body.code, gen.code);
    assert.equal(body.trace.source, gen.code);
    assert.equal(body.trace.algorithm, gen.algorithm);
    assert.deepEqual(arrayValues(body.trace), [9, 7, 4, 2, 1]);
    assert.deepEqual(body.input, { kind: 'array', values: [9, 7, 4, 2, 1] });
    assert.equal(body.execution.enabled, true);
  });
});

test('run: gleiche Werte ergeben denselben Trace (Darstellung bleibt stabil)', () => withApi({}, async (base) => {
  const gen = await (await post(base, '/api/generate', { prompt: 'Zeig mir Bubble Sort', data: '4, 1, 3' })).json();
  const a = await (await post(base, '/api/run', { algorithm: gen.algorithm, code: gen.code, input: gen.input })).json();
  const b = await (await post(base, '/api/run', { algorithm: gen.algorithm, code: gen.code, input: gen.input })).json();
  assert.deepEqual(a.trace, b.trace);
  assert.deepEqual(a.trace.events, gen.trace.events);
}));

test('run: scalar.params darf normalisiert als Objekt kommen', () => withApi({}, async (base) => {
  const code = "viz.scalar('n', input.params.n);\nviz.step({ explanation: 'n gesetzt' });";
  const res = await post(base, '/api/run', { algorithm: 'Test', code, input: { kind: 'scalar', params: { n: 7 } } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.input, { kind: 'scalar', params: { n: 7 } });
  assert.equal(body.trace.events.find((e) => e.op === 'scalar').value, 7);
}));

test('run: Baum als graph mit links/rechts', () => withApi({}, async (base) => {
  const code = [
    "viz.tree('t', { nodes: input.nodes, edges: input.edges });",
    "viz.nodeState('t', input.start, 'visited');",
    "viz.step({ explanation: 'Wurzel' });",
  ].join('\n');
  const input = {
    kind: 'graph', directed: true, start: 'a',
    nodes: [{ id: 'a', label: '8' }, { id: 'b', label: '3' }, { id: 'c', label: '10' }],
    edges: [{ id: 'e0', from: 'a', to: 'b', side: 'left' }, { id: 'e1', from: 'a', to: 'c', side: 'right' }],
  };
  const res = await post(base, '/api/run', { algorithm: 'Baum', code, input });
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.deepEqual(body.input, input);
}));

test('run: ungültige Anfragen und Eingaben werden abgelehnt', () => withApi({}, async (base) => {
  const code = "viz.array('a', [...input.values]);\nviz.step({ explanation: 'x' });";
  let res = await post(base, '/api/run', { code });
  assert.equal(res.status, 400);
  res = await post(base, '/api/run', { code, input: { kind: 'array', values: [1] }, prompt: 'x' });
  assert.equal(res.status, 400);
  res = await post(base, '/api/run', { code, input: { kind: 'array', values: [] } });
  assert.equal(res.status, 422);
  let body = await res.json();
  assert.equal(body.error, 'INVALID_INPUT');
  assert.ok(body.details.some((d) => d.includes('input.values')));
  res = await post(base, '/api/run', { code: "fetch('x');", input: { kind: 'array', values: [1] } });
  assert.equal(res.status, 422);
  body = await res.json();
  assert.equal(body.error, 'INVALID_INPUT');
  assert.equal((await fetch(base + '/api/run')).status, 405);
}));

test('run: Laufzeitfehler im Code ergibt "Visualisierung gescheitert"', () => withApi({}, async (base) => {
  const code = "const a = [...input.values];\nviz.array('a', a);\nif (a.length > 2) throw new Error('zu viele Werte');\nviz.step({ explanation: 'ok' });";
  const okRes = await post(base, '/api/run', { code, input: { kind: 'array', values: [1, 2] } });
  assert.equal(okRes.status, 200);
  const res = await post(base, '/api/run', { code, input: { kind: 'array', values: [1, 2, 3] } });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error, 'SANDBOX_RUNTIME_ERROR');
  assert.equal(body.message, 'Visualisierung gescheitert');
  assert.ok(body.details[0].includes('zu viele Werte'));
}));

test('run: eigenes Anfragelimit, unabhängig vom KI-Limit', () => withApi({
  rateLimit: createRateLimiter({ perMinute: 1, perDay: 0 }),
  runRateLimit: createRateLimiter({ perMinute: 2, perDay: 0 }),
}, async (base) => {
  const body = { code: "viz.array('a', [...input.values]);\nviz.step({ explanation: 'x' });", input: { kind: 'array', values: [1] } };
  assert.equal((await post(base, '/api/generate', { prompt: 'Bubble Sort', data: '2, 1' })).status, 200);
  assert.equal((await post(base, '/api/generate', { prompt: 'Bubble Sort', data: '2, 1' })).status, 429);
  assert.equal((await post(base, '/api/run', body)).status, 200);
  assert.equal((await post(base, '/api/run', body)).status, 200);
  assert.equal((await post(base, '/api/run', body)).status, 429);
}));
