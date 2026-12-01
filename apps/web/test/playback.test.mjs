// Frontend-Logik ohne Browser: Wiedergabe der Events und Baum-/Graph-Layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createViz } from '@sepj/visualization-api';
import { getSteps, stateAt } from '../src/tracePlayback.js';
import { layoutGraph } from '../src/graphLayout.js';

const traceFrom = (build) => {
  const { viz, events } = createViz();
  build(viz);
  return JSON.parse(JSON.stringify({ version: '1.0', events }));
};

test('stateAt spielt Baum-Operationen nach und hält die Deklarationsreihenfolge', () => {
  const trace = traceFrom((viz) => {
    viz.array('a', [5, 3]);
    viz.tree('t', { nodes: [], edges: [] });
    viz.scalar('k', 0);
    viz.step({ explanation: 'Start' });
    viz.addNode('t', { id: 'n0', label: '5' });
    viz.addNode('t', { id: 'n1', label: '3' });
    viz.addEdge('t', { id: 'e', from: 'n0', to: 'n1', side: 'left' });
    viz.nodeState('t', 'n1', 'active');
    viz.setScalar('k', 2);
    viz.step({ explanation: 'Eingefügt' });
    viz.swap('a', 0, 1);
    viz.setLabel('t', 'n0', '3');
    viz.setLabel('t', 'n1', '5');
    viz.step({ explanation: 'Getauscht' });
    viz.removeNode('t', 'n1');
    viz.step({ explanation: 'Entfernt' });
  });
  const steps = getSteps(trace);
  assert.equal(steps.length, 4);

  const s0 = stateAt(steps, 0);
  assert.deepEqual(s0.structures, [{ id: 'a', kind: 'array' }, { id: 't', kind: 'graph' }, { id: 'k', kind: 'scalar' }]);
  assert.equal(s0.graphs.t.layout, 'tree');
  assert.equal(s0.graphs.t.nodes.length, 0);

  const s1 = stateAt(steps, 1);
  assert.deepEqual(s1.graphs.t.nodes.map((n) => [n.id, n.label, n.state]), [['n0', '5', 'default'], ['n1', '3', 'active']]);
  assert.equal(s1.graphs.t.edges[0].side, 'left');
  assert.equal(s1.scalars.k, 2);

  const s2 = stateAt(steps, 2);
  assert.deepEqual(s2.arrays.a, [3, 5]);
  assert.deepEqual(s2.graphs.t.nodes.map((n) => n.label), ['3', '5']);

  const s3 = stateAt(steps, 3);
  assert.deepEqual(s3.graphs.t.nodes.map((n) => n.id), ['n0']);
  assert.equal(s3.graphs.t.edges.length, 0);
  // Ein späterer Zustand verändert frühere nicht (Rückwärtsnavigation).
  assert.equal(stateAt(steps, 1).graphs.t.nodes.length, 2);
});

test('Baum-Layout: Wurzel oben, linkes Kind links, einzelnes rechtes Kind rechts', () => {
  const nodes = ['8', '3', '10', '14'].map((id) => ({ id }));
  const edges = [
    { id: 'a', from: '8', to: '3', side: 'left' },
    { id: 'b', from: '8', to: '10', side: 'right' },
    { id: 'c', from: '10', to: '14', side: 'right' },
  ];
  const { positions } = layoutGraph({ nodes, edges, layout: 'tree' });
  const p = (id) => positions.get(id);
  assert.ok(p('8').y < p('3').y && p('3').y === p('10').y && p('10').y < p('14').y, 'Ebenen');
  assert.ok(p('3').x < p('8').x && p('8').x < p('10').x, 'links/rechts der Wurzel');
  assert.ok(p('14').x > p('10').x, 'einzelnes rechtes Kind steht rechts');
});

test('Baum-Layout ohne side: Eltern mittig über den Kindern; Zyklen hängen nicht', () => {
  const nodes = ['r', 'a', 'b', 'c'].map((id) => ({ id }));
  const { positions } = layoutGraph({ nodes, edges: [{ id: '1', from: 'r', to: 'a' }, { id: '2', from: 'r', to: 'b' }, { id: '3', from: 'r', to: 'c' }], layout: 'tree' });
  assert.equal(positions.get('r').x, positions.get('b').x);
  const cyc = layoutGraph({ nodes: [{ id: 'x' }, { id: 'y' }], edges: [{ id: '1', from: 'x', to: 'y' }, { id: '2', from: 'y', to: 'x' }], layout: 'tree' });
  assert.equal(cyc.positions.size, 2);
});

test('Graph-Layout: alle Knoten auf verschiedenen Positionen innerhalb der Fläche', () => {
  const nodes = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id }));
  const { positions, width, height } = layoutGraph({ nodes, edges: [], layout: 'graph' });
  const keys = new Set([...positions.values()].map((p) => `${Math.round(p.x)},${Math.round(p.y)}`));
  assert.equal(keys.size, 5);
  for (const p of positions.values()) assert.ok(p.x > 0 && p.y > 0 && p.x < width && p.y < height);
});

test('Array-Identitäten bleiben bei gleichen Werten, set und Rückwärtsnavigation korrekt', () => {
  const steps = getSteps(traceFrom(viz => {
    viz.array('a', [5, 5, 2]);
    viz.step({ explanation: 'Start' });
    viz.swap('a', 0, 1);
    viz.step({ explanation: 'Tausch gleicher Werte' });
    viz.set('a', 1, 7);
    viz.step({ explanation: 'Neuer Wert' });
  }));
  const initial = stateAt(steps, 0).arrayKeys.a;
  const swapped = stateAt(steps, 1);
  assert.deepEqual(swapped.arrays.a, [5, 5, 2]);
  assert.deepEqual(swapped.arrayKeys.a, [initial[1], initial[0], initial[2]]);
  assert.deepEqual(stateAt(steps, 2).arrayKeys.a, swapped.arrayKeys.a);
  assert.deepEqual(stateAt(steps, 2).arrays.a, [5, 7, 2]);
  assert.deepEqual(stateAt(steps, 0).arrayKeys.a, initial);
});
