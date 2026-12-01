// Zustand deterministisch aus Events rekonstruieren; keine Ausführung von Modellcode.
export function getSteps(trace) {
  if (!trace || !Array.isArray(trace.events)) return [];
  const groups = new Map();
  for (const event of trace.events) {
    if (!Number.isInteger(event.group) || event.group < 0) continue;
    if (!groups.has(event.group)) groups.set(event.group, []);
    groups.get(event.group).push(event);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([group, events]) => ({ group, events }));
}

const toMap = (items = []) => new Map(items.map(item => [String(item.id), { ...item, state: item.state ?? 'default' }]));

// Liefert den Zustand nach Schritt `position`:
// - arrays, graphs, scalars: je Struktur-id der aktuelle Inhalt
// - structures: alle ids in der Reihenfolge ihrer ersten Deklaration, mit Art
// - highlights, pointers: nur die des aktuellen Schritts
export function stateAt(steps, position) {
  const arrays = {};
  const arrayKeys = {};
  let nextArrayKey = 0;
  const graphs = {};
  const scalars = {};
  const kinds = new Map();
  let highlights = {}, pointers = {}, explanation = '', line = null;
  const declare = (id, kind) => {
    for (const store of [arrays, arrayKeys, graphs, scalars]) delete store[id];
    kinds.delete(id);
    kinds.set(id, kind);
  };
  for (let i = 0; i <= position && i < steps.length; i++) {
    // Markierungen gelten nur für den aktuellen Schritt.
    highlights = {}; pointers = {};
    for (const event of steps[i].events) {
      const a = arrays[event.id];
      const g = graphs[event.id];
      switch (event.op) {
        case 'array':
          declare(event.id, 'array');
          arrays[event.id] = [...event.values];
          arrayKeys[event.id] = event.values.map(() => nextArrayKey++);
          break;
        case 'set': if (a && event.index >= 0 && event.index < a.length) a[event.index] = event.value; break;
        case 'swap':
          if (a && event.i >= 0 && event.j >= 0 && event.i < a.length && event.j < a.length) {
            [a[event.i], a[event.j]] = [a[event.j], a[event.i]];
            const keys = arrayKeys[event.id];
            [keys[event.i], keys[event.j]] = [keys[event.j], keys[event.i]];
          }
          break;
        case 'scalar': declare(event.id, 'scalar'); scalars[event.id] = event.value; break;
        case 'setScalar': if (!kinds.has(event.id)) kinds.set(event.id, 'scalar'); scalars[event.id] = event.value; break;
        case 'graph':
          declare(event.id, 'graph');
          graphs[event.id] = { nodes: toMap(event.nodes), edges: toMap(event.edges), directed: Boolean(event.directed), layout: event.layout === 'tree' ? 'tree' : 'graph' };
          break;
        case 'addNode': if (g && event.node) g.nodes.set(String(event.node.id), { ...event.node, state: event.node.state ?? 'default' }); break;
        case 'addEdge': if (g && event.edge) g.edges.set(String(event.edge.id), { ...event.edge, state: event.edge.state ?? 'default' }); break;
        case 'removeEdge': if (g) g.edges.delete(String(event.edgeId)); break;
        case 'removeNode':
          if (g) {
            g.nodes.delete(String(event.nodeId));
            for (const [id, edge] of g.edges) if (edge.from === event.nodeId || edge.to === event.nodeId) g.edges.delete(id);
          }
          break;
        case 'setLabel': { const n = g?.nodes.get(String(event.nodeId)); if (n) n.label = event.label; break; }
        case 'nodeState': { const n = g?.nodes.get(String(event.nodeId)); if (n) n.state = event.state; break; }
        case 'edgeState': { const e = g?.edges.get(String(event.edgeId)); if (e) e.state = event.state; break; }
        case 'highlight': (highlights[event.id] ??= []).push(event); break;
        case 'pointer': (pointers[event.id] ??= []).push(event); break;
        case 'step': explanation = event.explanation ?? ''; line = event.line ?? null; break;
      }
    }
  }
  // Für React: Kopien als einfache Listen, damit sich ältere Zustände nicht ändern.
  const graphsOut = Object.fromEntries(Object.entries(graphs).map(([id, g]) => [id, {
    nodes: [...g.nodes.values()].map(n => ({ ...n })),
    edges: [...g.edges.values()].map(e => ({ ...e })),
    directed: g.directed,
    layout: g.layout,
  }]));
  const structures = [...kinds].map(([id, kind]) => ({ id, kind }));
  return { arrays, arrayKeys, graphs: graphsOut, scalars, structures, highlights, pointers, explanation, line };
}
