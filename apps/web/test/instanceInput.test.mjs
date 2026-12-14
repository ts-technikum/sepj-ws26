// Eingabe-Editor: Umwandlung zwischen input-Objekt und Formularfeldern.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inputToForm, formToInput } from '../src/instanceInput.js';

const roundTrip = (input) => formToInput(inputToForm(input), input);

test('array: Werte hin und zurück, Zahlen bleiben Zahlen', () => {
  const input = { kind: 'array', values: [5, 3, 8, 1] };
  assert.deepEqual(inputToForm(input), { kind: 'array', values: '5, 3, 8, 1' });
  assert.deepEqual(roundTrip(input).input, input);
  const { input: changed } = formToInput({ kind: 'array', values: '9; 2, 7\n1' });
  assert.deepEqual(changed.values, [9, 2, 7, 1]);
  assert.deepEqual(formToInput({ kind: 'array', values: 'B, A' }).input.values, ['B', 'A']);
  assert.ok(formToInput({ kind: 'array', values: ' , ' }).errors.length);
});

test('search: sortiert auf Wunsch, Ziel wird Zahl', () => {
  const input = { kind: 'search', values: [1, 3, 5], target: 3, sorted: true };
  const form = inputToForm(input);
  assert.equal(form.sortValues, true);
  assert.deepEqual(roundTrip(input).input, { kind: 'search', values: [1, 3, 5], target: 3 });
  const r = formToInput({ ...form, values: '9, 2, 5', target: '5' });
  assert.deepEqual(r.input.values, [2, 5, 9]);
  assert.equal(r.input.target, 5);
  assert.equal(r.notes.length, 1);
  assert.deepEqual(formToInput({ ...form, sortValues: false, values: '9, 2' }).input.values, [9, 2]);
  assert.ok(formToInput({ ...form, target: ' ' }).errors.length);
});

test('scalar: ein Feld je Parameter, Komma als Dezimaltrennzeichen', () => {
  const input = { kind: 'scalar', params: { n: 5, k: 2 } };
  assert.deepEqual(inputToForm(input).params, [{ name: 'n', value: '5' }, { name: 'k', value: '2' }]);
  assert.deepEqual(roundTrip(input).input, input);
  assert.equal(formToInput({ kind: 'scalar', params: [{ name: 'x', value: '1,5' }] }).input.params.x, 1.5);
  assert.ok(formToInput({ kind: 'scalar', params: [{ name: 'n', value: 'abc' }] }).errors[0].includes('n'));
});

test('graph: Baum mit Beschriftung, links/rechts und Gewicht', () => {
  const input = {
    kind: 'graph', directed: true, start: 'n0',
    nodes: [{ id: 'n0', label: '8' }, { id: 'n1', label: '3' }, { id: 'n2', label: '10' }],
    edges: [{ id: 'k1', from: 'n0', to: 'n1', side: 'left' }, { id: 'k2', from: 'n0', to: 'n2', weight: 4, side: 'right' }],
  };
  const form = inputToForm(input);
  assert.equal(form.nodes, 'n0=8, n1=3, n2=10');
  assert.equal(form.edges, 'n0-n1 links, n0-n2:4 rechts');
  assert.deepEqual(roundTrip(input).input, input);
});

test('graph: neue Knoten und Kanten bekommen eindeutige IDs, Fehler werden genannt', () => {
  const original = { kind: 'graph', directed: false, start: 'A', nodes: [{ id: 'A' }, { id: 'B' }], edges: [{ id: 'e0', from: 'A', to: 'B' }] };
  const r = formToInput({ kind: 'graph', nodes: 'A, B, C', edges: 'A-B, B-C:2', start: 'A', directed: false }, original);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.input.edges, [{ id: 'e0', from: 'A', to: 'B' }, { id: 'e1', from: 'B', to: 'C', weight: 2 }]);
  const bad = formToInput({ kind: 'graph', nodes: 'A, A', edges: 'A-X, kaputt', start: 'Z', directed: false }, original);
  assert.equal(bad.input, null);
  assert.ok(bad.errors.some((e) => e.includes('doppelt')));
  assert.ok(bad.errors.some((e) => e.includes('"X"')));
  assert.ok(bad.errors.some((e) => e.includes('kaputt')));
  assert.ok(bad.errors.some((e) => e.includes('Startknoten')));
});
