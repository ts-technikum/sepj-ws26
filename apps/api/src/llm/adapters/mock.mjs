// Mock-Adapter für Entwicklung und Tests. Kein Netz, kein Schlüssel, keine Kosten.
//
// Zwei Betriebsarten:
// - Standard: erkennt einige Wünsche an Stichwörtern und liefert feste,
//   geprüfte Antworten (Bubble Sort, binäre Suche, binärer Suchbaum,
//   Heap aus Array, Inorder-Traversierung Baum zu Array, sonst eine
//   Rückfrage) und passende Eingabefelder für /api/fields. Das ist
//   KEINE KI; die Endpunkte melden das über meta.provider = "mock".
// - script: Liste vorgegebener Antworten (Objekt, String oder Error), die
//   der Reihe nach zurückkommen. Für Tests der Korrekturrunde.

const BUBBLE_SORT = `const a = [...input.values];
viz.array('a', a);
viz.step({ explanation: \`Ausgangslage: \${a.join(', ')}\` });
for (let end = a.length - 1; end > 0; end--) {
  for (let i = 0; i < end; i++) {
    viz.highlight('a', { indices: [i, i + 1] }, 'compare');
    if (a[i] > a[i + 1]) {
      viz.step({ explanation: \`\${a[i]} > \${a[i + 1]}, also tauschen.\` });
      [a[i], a[i + 1]] = [a[i + 1], a[i]];
      viz.swap('a', i, i + 1);
      viz.highlight('a', { indices: [i, i + 1] }, 'swap');
      viz.step({ explanation: \`Getauscht: \${a.join(', ')}\` });
    } else {
      viz.step({ explanation: \`\${a[i]} ≤ \${a[i + 1]}, kein Tausch.\` });
    }
  }
  viz.highlight('a', { range: [end, a.length - 1] }, 'sorted');
  viz.step({ explanation: \`\${a[end]} steht an seinem endgültigen Platz.\` });
}
viz.highlight('a', { range: [0, a.length - 1] }, 'sorted');
viz.step({ explanation: \`Fertig sortiert: \${a.join(', ')}\` });`;

const BINARY_SEARCH = `const a = [...input.values];
const target = input.target;
viz.array('a', a);
viz.scalar('gesucht', target);
viz.step({ explanation: \`Gesucht wird \${target}.\` });
let lo = 0;
let hi = a.length - 1;
let found = -1;
while (lo <= hi) {
  const mid = Math.floor((lo + hi) / 2);
  viz.highlight('a', { range: [lo, hi] }, 'range');
  viz.pointer('a', 'mid', mid);
  viz.step({ explanation: \`Suchbereich \${lo} bis \${hi}, Mitte bei Index \${mid} mit Wert \${a[mid]}.\` });
  if (a[mid] === target) { found = mid; break; }
  if (a[mid] < target) {
    viz.highlight('a', { range: [lo, mid] }, 'excluded');
    viz.step({ explanation: \`\${a[mid]} < \${target}, also rechts weitersuchen.\` });
    lo = mid + 1;
  } else {
    viz.highlight('a', { range: [mid, hi] }, 'excluded');
    viz.step({ explanation: \`\${a[mid]} > \${target}, also links weitersuchen.\` });
    hi = mid - 1;
  }
}
if (found >= 0) {
  viz.highlight('a', { indices: [found] }, 'active');
  viz.step({ explanation: \`\${target} gefunden an Index \${found}.\` });
} else {
  viz.step({ explanation: \`\${target} ist nicht im Array enthalten.\` });
}`;

const BST_INSERT = `const left = new Map();
const right = new Map();
const label = new Map();
viz.tree('t', { nodes: [], edges: [] });
viz.step({ explanation: \`Leerer Baum. Einzufügen: \${input.values.join(', ')}\` });
let root = null;
input.values.forEach((value, k) => {
  const id = 'n' + k;
  label.set(id, value);
  if (root === null) {
    root = id;
    viz.addNode('t', { id, label: String(value) });
    viz.nodeState('t', id, 'frontier');
    viz.step({ explanation: \`\${value} wird die Wurzel.\` });
    viz.nodeState('t', id, 'default');
    return;
  }
  let cur = root;
  let parent = null;
  let side = 'left';
  while (cur !== undefined) {
    viz.nodeState('t', cur, 'active');
    side = value < label.get(cur) ? 'left' : 'right';
    viz.step({ explanation: \`\${value} mit \${label.get(cur)} vergleichen: weiter nach \${side === 'left' ? 'links' : 'rechts'}.\` });
    viz.nodeState('t', cur, 'default');
    parent = cur;
    cur = side === 'left' ? left.get(cur) : right.get(cur);
  }
  (side === 'left' ? left : right).set(parent, id);
  viz.addNode('t', { id, label: String(value) });
  viz.addEdge('t', { id: parent + '-' + id, from: parent, to: id, side });
  viz.nodeState('t', id, 'frontier');
  viz.step({ explanation: \`\${value} als \${side === 'left' ? 'linkes' : 'rechtes'} Kind von \${label.get(parent)} eingefügt.\` });
  viz.nodeState('t', id, 'default');
});
viz.step({ explanation: \`Fertig: Der Suchbaum enthält \${input.values.length} Knoten.\` });`;

const HEAP_BUILD = `const a = [...input.values];
const node = (i) => 'n' + i;
viz.array('a', a);
viz.tree('t', {
  nodes: a.map((v, i) => ({ id: node(i), label: String(v) })),
  edges: a.slice(1).map((_, k) => {
    const i = k + 1;
    return { id: node((i - 1) >> 1) + '-' + node(i), from: node((i - 1) >> 1), to: node(i), side: i % 2 === 1 ? 'left' : 'right' };
  }),
});
viz.step({ explanation: \`Ausgangslage: Das Array \${a.join(', ')} als Binärbaum. Kinder von Index i liegen bei 2i+1 und 2i+2.\` });
const swap = (i, j) => {
  [a[i], a[j]] = [a[j], a[i]];
  viz.swap('a', i, j);
  viz.setLabel('t', node(i), a[i]);
  viz.setLabel('t', node(j), a[j]);
};
const siftDown = (i, n) => {
  while (true) {
    const l = 2 * i + 1;
    const r = 2 * i + 2;
    let max = i;
    if (l < n && a[l] > a[max]) max = l;
    if (r < n && a[r] > a[max]) max = r;
    viz.nodeState('t', node(i), 'active');
    viz.highlight('a', { indices: [i, l, r].filter((k) => k < n) }, 'compare');
    if (max === i) {
      viz.step({ explanation: \`\${a[i]} hat kein größeres Kind, Heap-Eigenschaft an dieser Stelle erfüllt.\` });
      viz.nodeState('t', node(i), 'default');
      return;
    }
    viz.step({ explanation: \`\${a[max]} ist das größte Kind von \${a[i]}, also tauschen.\` });
    viz.nodeState('t', node(i), 'default');
    swap(i, max);
    viz.highlight('a', { indices: [i, max] }, 'swap');
    viz.step({ explanation: \`Getauscht: \${a.join(', ')}\` });
    i = max;
  }
};
for (let i = Math.floor(a.length / 2) - 1; i >= 0; i--) siftDown(i, a.length);
a.forEach((_, i) => viz.nodeState('t', node(i), 'visited'));
viz.step({ explanation: \`Max-Heap fertig: \${a.join(', ')}. Die Wurzel \${a[0]} ist das Maximum.\` });`;

const INORDER = `const { nodes, edges, start } = input;
const label = new Map(nodes.map((n) => [n.id, n.label ?? n.id]));
const child = (id, side) => edges.find((e) => e.from === id && e.side === side)?.to;
viz.tree('t', { nodes, edges });
const out = nodes.map(() => '');
viz.array('out', out);
viz.step({ explanation: \`Ausgangslage: Baum mit Wurzel \${label.get(start)}, Ergebnis-Array noch leer.\` });
let k = 0;
const visit = (id) => {
  if (id === undefined) return;
  viz.nodeState('t', id, 'frontier');
  viz.step({ explanation: \`Bei \${label.get(id)}: zuerst den linken Teilbaum durchlaufen.\` });
  visit(child(id, 'left'));
  viz.nodeState('t', id, 'active');
  out[k] = label.get(id);
  viz.set('out', k, out[k]);
  viz.highlight('out', { indices: [k] }, 'active');
  viz.step({ explanation: \`\${label.get(id)} kommt an Index \${k} ins Array.\` });
  k++;
  visit(child(id, 'right'));
  viz.nodeState('t', id, 'visited');
};
visit(start);
viz.highlight('out', { range: [0, out.length - 1] }, 'sorted');
viz.step({ explanation: \`Fertig: Inorder ergibt \${out.join(', ')}.\` });`;

// Beispielbaum für die Inorder-Traversierung (binärer Suchbaum 8, 3, 10, 1, 6, 14).
const EXAMPLE_TREE_EDGES = '8-3, 8-10, 3-1, 3-6, 10-14';

/**
 * Kanten aus Text wie "8-3, 8-10, 3-1" als Binärbaum. Die Seite ergibt sich
 * aus dem Vergleich mit dem Elternknoten (Suchbaum-Regel). Nur für den Mock.
 */
export function treeFromEdgeText(text, rootText = '') {
  const pairs = [...text.matchAll(/([A-Za-z0-9]+)\s*-\s*([A-Za-z0-9]+)/g)].map((m) => [m[1], m[2]]);
  if (pairs.length === 0) return null;
  const ids = [];
  for (const [a, b] of pairs) for (const x of [a, b]) if (!ids.includes(x)) ids.push(x);
  const cmp = (x, y) => (Number.isFinite(Number(x)) && Number.isFinite(Number(y)) ? Number(x) - Number(y) : x.localeCompare(y));
  const edges = pairs.map(([from, to]) => ({ id: `${from}-${to}`, from, to, side: cmp(to, from) < 0 ? 'left' : 'right' }));
  const root = rootText.trim() || ids.find((id) => !pairs.some(([, to]) => to === id));
  if (!ids.includes(root)) return null;
  return { kind: 'graph', nodes: ids.map((id) => ({ id })), edges, directed: true, start: root };
}

/** Zahlen aus einem Freitext, z. B. "5, 3; 8 und -1" -> [5, 3, 8, -1]. */
export const numbersIn = (text = '') => (text.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((s) => Number(s.replace(',', '.')));

function answer(fields) {
  return { status: 'ok', question: '', inputNote: '', ...fields };
}

const field = (fields, name) => fields.find((f) => f.name === name)?.value ?? '';

export function mockRespond({ prompt, data = '', fields = [] }) {
  // Ausgefüllte Felder wie Freitext behandeln; target und edges gezielt lesen.
  const target = numbersIn(field(fields, 'target'));
  const own = numbersIn([data, ...fields.filter((f) => f.name !== 'target').map((f) => f.value)].join(' '));
  const p = prompt.toLowerCase();

  if (/bubble/.test(p)) {
    return answer({
      algorithm: 'Bubble Sort',
      inputSource: own.length ? 'user' : 'example',
      input: { kind: 'array', values: own.length ? own : [5, 1, 4, 2, 8] },
      code: BUBBLE_SORT,
    });
  }
  if (/(bin(ä|ae)re?\s*suche|binary\s*search)/.test(p)) {
    const all = target.length ? [...own, target[0]] : own;
    const values = all.length >= 2 ? all.slice(0, -1) : [1, 3, 4, 7, 9, 12, 15];
    const wanted = all.length >= 2 ? all.at(-1) : 9;
    const sorted = [...values].sort((x, y) => x - y);
    const changed = sorted.some((v, i) => v !== values[i]);
    return answer({
      algorithm: 'Binäre Suche',
      inputSource: all.length >= 2 ? 'user' : 'example',
      inputNote: changed ? 'Die Werte wurden aufsteigend sortiert, weil die binäre Suche das voraussetzt.' : '',
      input: { kind: 'search', values: sorted, target: wanted },
      code: BINARY_SEARCH,
    });
  }
  if (/heap/.test(p)) {
    return answer({
      algorithm: 'Max-Heap aus Array aufbauen',
      inputSource: own.length ? 'user' : 'example',
      input: { kind: 'array', values: own.length ? own : [3, 9, 2, 1, 4, 5] },
      code: HEAP_BUILD,
    });
  }
  if (/(inorder|in-order|traversierung|baum\s*(zu|in|->|→)\s*(ein\s*)?array)/.test(p)) {
    const ownTree = treeFromEdgeText(field(fields, 'edges') || data, field(fields, 'root'));
    return answer({
      algorithm: 'Inorder-Traversierung: Baum zu Array',
      inputSource: ownTree ? 'user' : 'example',
      input: ownTree ?? treeFromEdgeText(EXAMPLE_TREE_EDGES),
      code: INORDER,
    });
  }
  if (/(bin(ä|ae)r(er)?\s*(such)?baum|suchbaum|\bbst\b|binary\s*(search\s*)?tree)/.test(p)) {
    return answer({
      algorithm: 'Binärer Suchbaum: Einfügen',
      inputSource: own.length ? 'user' : 'example',
      input: { kind: 'array', values: own.length ? own : [8, 3, 10, 1, 6, 14] },
      code: BST_INSERT,
    });
  }
  return {
    status: 'clarify',
    algorithm: '',
    question: MOCK_QUESTION,
    inputSource: 'none',
    inputNote: '',
    input: null,
    code: '',
  };
}

const MOCK_QUESTION = 'Der Mock-Modus kennt nur Bubble Sort, binäre Suche, binären Suchbaum, Heap und Inorder-Traversierung. Welchen davon möchtest du sehen?';

const values = (example, label = 'Werte') => ({ name: 'values', label, type: 'list', example, help: 'Zahlen, durch Kommas getrennt.' });

/** Antwort für /api/fields: welche Eingabefelder der Algorithmus braucht. */
export function mockFields({ prompt }) {
  const p = prompt.toLowerCase();
  const ok = (algorithm, fields) => ({ status: 'ok', algorithm, question: '', fields });
  if (/bubble/.test(p)) return ok('Bubble Sort', [values('5, 1, 4, 2, 8')]);
  if (/(bin(ä|ae)re?\s*suche|binary\s*search)/.test(p)) {
    return ok('Binäre Suche', [
      values('1, 3, 4, 7, 9, 12, 15', 'Sortierte Werte'),
      { name: 'target', label: 'Gesuchter Wert', type: 'number', example: '9', help: '' },
    ]);
  }
  if (/heap/.test(p)) return ok('Max-Heap aus Array aufbauen', [values('3, 9, 2, 1, 4, 5', 'Array')]);
  if (/(inorder|in-order|traversierung|baum\s*(zu|in|->|→)\s*(ein\s*)?array)/.test(p)) {
    return ok('Inorder-Traversierung: Baum zu Array', [
      { name: 'edges', label: 'Kanten des Baums', type: 'graph', example: EXAMPLE_TREE_EDGES, help: 'Eltern-Kind, durch Kommas getrennt.' },
      { name: 'root', label: 'Wurzel', type: 'text', example: '8', help: '' },
    ]);
  }
  if (/(bin(ä|ae)r(er)?\s*(such)?baum|suchbaum|\bbst\b|binary\s*(search\s*)?tree)/.test(p)) {
    return ok('Binärer Suchbaum: Einfügen', [values('8, 3, 10, 1, 6, 14', 'Einzufügende Werte')]);
  }
  return { status: 'clarify', algorithm: '', question: MOCK_QUESTION, fields: [] };
}

export function createMockAdapter({ script } = {}) {
  const queue = script ? [...script] : null;
  return {
    provider: 'mock',
    model: 'mock-v1',
    async complete({ request }) {
      let next;
      if (queue) {
        if (queue.length === 0) throw new Error('Mock-Skript ist aufgebraucht');
        next = queue.shift();
        if (next instanceof Error) throw next;
      } else {
        next = request.purpose === 'fields' ? mockFields(request) : mockRespond(request);
      }
      const text = typeof next === 'string' ? next : JSON.stringify(next);
      return { text, assistantContent: text, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } };
    },
  };
}
