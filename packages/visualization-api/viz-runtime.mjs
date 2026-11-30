// Die viz-API und ihr Zustandsmodell.
//
// Der generierte Code ruft nur diese Methoden. Die Laufzeit führt den
// Zustand mit und ergänzt bei jeder Änderung den Vorgängerwert, damit
// Rückwärtsnavigation ohne Neuausführung möglich ist.

import { NODE_STATES, EDGE_STATES, HIGHLIGHT_STYLES, EDGE_SIDES, GRAPH_LAYOUTS, assertIn } from '@sepj/trace-schema';

export class EventLimitError extends Error {}

export function createViz({ maxEvents = 50000 } = {}) {
  const events = [];
  const structures = new Map();   // id -> aktueller Zustand
  let group = 0;                  // laufender Schritt

  const push = (event) => {
    if (events.length >= maxEvents) throw new EventLimitError(String(maxEvents));
    events.push({ ...event, group });
  };

  // Nur bekannte Felder übernehmen; ids als String, damit 3 und "3" gleich sind.
  const cleanNode = (n) => {
    if (!n || n.id === undefined || n.id === null || n.id === '') throw new Error('Knoten braucht eine id');
    const out = { id: String(n.id) };
    if (n.label !== undefined && n.label !== null) out.label = String(n.label);
    if (n.state !== undefined) { assertIn(n.state, NODE_STATES, 'node.state'); out.state = n.state; }
    return out;
  };
  const cleanEdge = (e) => {
    if (!e || e.from === undefined || e.to === undefined) throw new Error('Kante braucht from und to');
    const out = { id: String(e.id ?? `${e.from}-${e.to}`), from: String(e.from), to: String(e.to) };
    if (e.weight !== undefined && e.weight !== null) out.weight = Number(e.weight);
    if (e.side !== undefined && e.side !== null) { assertIn(e.side, EDGE_SIDES, 'edge.side'); out.side = e.side; }
    if (e.state !== undefined) { assertIn(e.state, EDGE_STATES, 'edge.state'); out.state = e.state; }
    return out;
  };
  const checkEdgeEnds = (id, e, nodeIds) => {
    for (const end of [e.from, e.to]) {
      if (!nodeIds.has(end)) throw new Error(`Kante "${e.id}": Knoten "${end}" existiert nicht in "${id}"`);
    }
  };

  const arr = (id) => {
    const s = structures.get(id);
    if (!s || s.kind !== 'array') throw new Error(`Kein Array mit id "${id}"`);
    return s;
  };
  const gph = (id) => {
    const s = structures.get(id);
    if (!s || s.kind !== 'graph') throw new Error(`Kein Graph mit id "${id}"`);
    return s;
  };

  const viz = {
    // --- Deklaration ---------------------------------------------------
    array(id, values) {
      const prev = structures.get(id)?.values ?? null;
      structures.set(id, { kind: 'array', values: [...values] });
      push({ op: 'array', id, values: [...values], prev });
    },
    graph(id, { nodes = [], edges = [], directed = false, layout = 'graph' } = {}) {
      assertIn(layout, GRAPH_LAYOUTS, 'graph.layout');
      const nodeList = nodes.map(cleanNode);
      const ids = new Set();
      for (const n of nodeList) {
        if (ids.has(n.id)) throw new Error(`Knoten "${n.id}" kommt in "${id}" doppelt vor`);
        ids.add(n.id);
      }
      const edgeList = edges.map(cleanEdge);
      for (const e of edgeList) checkEdgeEnds(id, e, ids);
      structures.set(id, {
        kind: 'graph',
        nodes: new Map(nodeList.map(n => [n.id, { ...n, state: n.state ?? 'default' }])),
        edges: new Map(edgeList.map(e => [e.id, { ...e, state: e.state ?? 'default' }])),
        directed,
        layout,
      });
      // Kopien ins Event: Der Aufrufer darf seine Listen danach weiter
      // verändern, ohne frühere Events nachträglich mitzuändern.
      push({ op: 'graph', id, nodes: nodeList, edges: edgeList, directed, layout });
    },
    // Kurzform für Bäume: gerichtet (Eltern -> Kind), Baum-Layout.
    tree(id, { nodes = [], edges = [] } = {}) {
      viz.graph(id, { nodes, edges, directed: true, layout: 'tree' });
    },
    scalar(id, value) {
      const prev = structures.get(id)?.value ?? null;
      structures.set(id, { kind: 'scalar', value });
      push({ op: 'scalar', id, value, prev });
    },

    // --- Zustandsänderung (Vorgängerwert wird automatisch ergänzt) ---
    set(id, index, value) {
      const s = arr(id);
      const prev = s.values[index];
      s.values[index] = value;
      push({ op: 'set', id, index, value, prev });
    },
    swap(id, i, j) {
      const s = arr(id);
      [s.values[i], s.values[j]] = [s.values[j], s.values[i]];
      push({ op: 'swap', id, i, j });            // selbstinvers, kein prev nötig
    },
    setScalar(id, value) {
      const s = structures.get(id);
      const prev = s?.value ?? null;
      if (s) s.value = value; else structures.set(id, { kind: 'scalar', value });
      push({ op: 'setScalar', id, value, prev });
    },
    nodeState(id, nodeId, state) {
      assertIn(state, NODE_STATES, 'nodeState');
      const g = gph(id);
      const n = g.nodes.get(String(nodeId));
      if (!n) throw new Error(`Knoten "${nodeId}" existiert nicht in "${id}"`);
      const prev = n.state;
      n.state = state;
      push({ op: 'nodeState', id, nodeId: n.id, state, prev });
    },
    edgeState(id, edgeId, state) {
      assertIn(state, EDGE_STATES, 'edgeState');
      const g = gph(id);
      const e = g.edges.get(String(edgeId));
      if (!e) throw new Error(`Kante "${edgeId}" existiert nicht in "${id}"`);
      const prev = e.state;
      e.state = state;
      push({ op: 'edgeState', id, edgeId: e.id, state, prev });
    },

    // --- Graph oder Baum schrittweise ändern ----------------------------
    addNode(id, node) {
      const g = gph(id);
      const n = cleanNode(node);
      if (g.nodes.has(n.id)) throw new Error(`Knoten "${n.id}" existiert schon in "${id}"`);
      g.nodes.set(n.id, { ...n, state: n.state ?? 'default' });
      push({ op: 'addNode', id, node: n });
    },
    addEdge(id, edge) {
      const g = gph(id);
      const e = cleanEdge(edge);
      if (g.edges.has(e.id)) throw new Error(`Kante "${e.id}" existiert schon in "${id}"`);
      checkEdgeEnds(id, e, g.nodes);
      g.edges.set(e.id, { ...e, state: e.state ?? 'default' });
      push({ op: 'addEdge', id, edge: e });
    },
    removeEdge(id, edgeId) {
      const g = gph(id);
      const e = g.edges.get(String(edgeId));
      if (!e) throw new Error(`Kante "${edgeId}" existiert nicht in "${id}"`);
      g.edges.delete(e.id);
      push({ op: 'removeEdge', id, edgeId: e.id, prev: { ...e } });
    },
    // Entfernt den Knoten und alle Kanten daran. prev enthält beides,
    // damit der Schritt rückwärts wiederhergestellt werden kann.
    removeNode(id, nodeId) {
      const g = gph(id);
      const n = g.nodes.get(String(nodeId));
      if (!n) throw new Error(`Knoten "${nodeId}" existiert nicht in "${id}"`);
      const removed = [...g.edges.values()].filter(e => e.from === n.id || e.to === n.id);
      for (const e of removed) g.edges.delete(e.id);
      g.nodes.delete(n.id);
      push({ op: 'removeNode', id, nodeId: n.id, prev: { node: { ...n }, edges: removed.map(e => ({ ...e })) } });
    },
    // Beschriftung (Wert) eines Knotens ändern, z.B. Tausch im Heap.
    setLabel(id, nodeId, label) {
      const g = gph(id);
      const n = g.nodes.get(String(nodeId));
      if (!n) throw new Error(`Knoten "${nodeId}" existiert nicht in "${id}"`);
      const prev = n.label ?? null;
      n.label = String(label);
      push({ op: 'setLabel', id, nodeId: n.id, label: n.label, prev });
    },

    // --- Hervorhebung, rein visuell, kein Zustand ----------------------
    highlight(id, target, style = 'active') {
      assertIn(style, HIGHLIGHT_STYLES, 'highlight');
      push({ op: 'highlight', id, target, style });
    },
    pointer(id, name, index) {
      push({ op: 'pointer', id, name, index });
    },

    // --- Schrittgrenze --------------------------------------------------
    step({ line, explanation } = {}) {
      push({ op: 'step', line, explanation });
      group++;
    },
  };

  return { viz, events, structureCount: () => structures.size };
}
