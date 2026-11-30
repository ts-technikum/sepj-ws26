// Positionen für Graph- und Baumknoten. Reine Funktion, ohne React, damit
// sie sich mit node --test prüfen lässt.
//
// layout "tree": Wurzel oben, Kinder eine Ebene tiefer. Haben die Kanten
//   eine Seite (side: left/right), wird wie bei einer Inorder-Traversierung
//   angeordnet: linker Teilbaum links vom Knoten, rechter rechts. Ein einzelnes
//   rechtes Kind steht dadurch auch rechts. Ohne Seite steht der Knoten mittig
//   über seinen Kindern.
// layout "graph": Knoten gleichmäßig auf einem Kreis, in Deklarationsreihenfolge.

export const NODE_RADIUS = 22;
const MARGIN = 36;
const GAP_X = 58;
const GAP_Y = 78;

export function layoutGraph({ nodes = [], edges = [], layout = 'graph' } = {}) {
  if (nodes.length === 0) return { positions: new Map(), width: 2 * MARGIN + GAP_X, height: 2 * MARGIN };
  return layout === 'tree' ? layoutTree(nodes, edges) : layoutCircle(nodes);
}

function layoutTree(nodes, edges) {
  const ids = nodes.map(n => String(n.id));
  const known = new Set(ids);
  const children = new Map(ids.map(id => [id, []]));
  const hasParent = new Set();
  for (const e of edges) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
    children.get(e.from).push(e);
    hasParent.add(e.to);
  }
  const slots = new Map();
  const depthOf = new Map();
  let next = 0;
  const visited = new Set();

  const place = (id, depth) => {
    if (visited.has(id)) return;
    visited.add(id);
    depthOf.set(id, depth);
    const kids = children.get(id).filter(e => !visited.has(e.to));
    if (kids.some(e => e.side)) {
      for (const e of kids.filter(k => k.side === 'left')) place(e.to, depth + 1);
      slots.set(id, next++);
      for (const e of kids.filter(k => k.side !== 'left')) place(e.to, depth + 1);
      return;
    }
    if (kids.length === 0) { slots.set(id, next++); return; }
    for (const e of kids) place(e.to, depth + 1);
    const xs = kids.map(e => slots.get(e.to)).filter(x => x !== undefined);
    slots.set(id, xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : next++);
  };

  // Wurzeln zuerst; was danach übrig ist (Zyklen, lose Knoten), als eigene Bäume.
  for (const id of ids) if (!hasParent.has(id)) place(id, 0);
  for (const id of ids) place(id, 0);

  const maxSlot = Math.max(0, ...slots.values());
  const maxDepth = Math.max(0, ...depthOf.values());
  const positions = new Map(ids.map(id => [id, { x: MARGIN + slots.get(id) * GAP_X, y: MARGIN + depthOf.get(id) * GAP_Y }]));
  return { positions, width: 2 * MARGIN + maxSlot * GAP_X, height: 2 * MARGIN + maxDepth * GAP_Y };
}

function layoutCircle(nodes) {
  const n = nodes.length;
  const r = n === 1 ? 0 : Math.max(90, (n * (2 * NODE_RADIUS + 26)) / (2 * Math.PI));
  const c = MARGIN + r;
  const positions = new Map(nodes.map((node, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [String(node.id), { x: c + r * Math.cos(angle), y: c + r * Math.sin(angle) }];
  }));
  return { positions, width: 2 * c, height: 2 * c };
}
