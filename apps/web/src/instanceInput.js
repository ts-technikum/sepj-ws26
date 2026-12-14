// Eingabe-Editor für eine bereits generierte Visualisierung.
//
// Nach /api/generate kennt das Frontend den Code der KI und das Eingabeobjekt
// input. Der Editor zeigt input als Formularfelder an. Geänderte Werte gehen
// über /api/run mit demselben Code in die Sandbox, ohne neuen KI-Aufruf.
// So bleibt die Darstellung gleich, nur die Instanz ändert sich.
//
// input hat vier Formen (siehe apps/api/src/generate/validateInput.mjs):
//   array:  { values }
//   search: { values, target, sorted }
//   graph:  { nodes: [{ id, label? }], edges: [{ id, from, to, weight?, side? }], directed, start }
//   scalar: { params: { name: zahl } }

const SIDE_TO_TEXT = { left: 'links', right: 'rechts' };
const TEXT_TO_SIDE = { links: 'left', l: 'left', left: 'left', rechts: 'right', r: 'right', right: 'right' };

const splitList = (text) => String(text).split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

function parseValue(token) {
  const n = Number(token);
  return token !== '' && Number.isFinite(n) ? n : token;
}

function parseNumber(text) {
  const t = String(text).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const isSortedAsc = (values) => values.every((v, i) => i === 0 || values[i - 1] <= v);

const formatValues = (values) => values.map(String).join(', ');

function formatNodes(nodes) {
  return nodes.map((n) => (n.label === undefined || n.label === n.id ? n.id : `${n.id}=${n.label}`)).join(', ');
}

function formatEdges(edges) {
  return edges.map((e) => {
    let s = `${e.from}-${e.to}`;
    if (e.weight !== undefined) s += `:${e.weight}`;
    if (e.side) s += ` ${SIDE_TO_TEXT[e.side]}`;
    return s;
  }).join(', ');
}

/** Formularwerte aus einem (normalisierten) input-Objekt. */
export function inputToForm(input) {
  switch (input?.kind) {
    case 'array':
      return { kind: 'array', values: formatValues(input.values) };
    case 'search':
      return { kind: 'search', values: formatValues(input.values), target: String(input.target), sortValues: Boolean(input.sorted) };
    case 'graph':
      return { kind: 'graph', nodes: formatNodes(input.nodes), edges: formatEdges(input.edges), start: input.start, directed: input.directed };
    case 'scalar':
      return { kind: 'scalar', params: Object.entries(input.params).map(([name, value]) => ({ name, value: String(value) })) };
    default:
      return null;
  }
}

function parseValues(text, errors) {
  const values = splitList(text).map(parseValue);
  if (values.length === 0) errors.push('Werte: mindestens ein Wert nötig, getrennt durch Kommas');
  return values;
}

function parseGraph(form, original, errors) {
  const nodes = [];
  const seen = new Set();
  for (const token of splitList(form.nodes)) {
    const [id, ...rest] = token.split('=');
    const nodeId = id.trim();
    const label = rest.join('=').trim();
    if (!nodeId) { errors.push(`Knoten "${token}": Bezeichner fehlt`); continue; }
    if (seen.has(nodeId)) { errors.push(`Knoten "${nodeId}" kommt doppelt vor`); continue; }
    seen.add(nodeId);
    nodes.push(label ? { id: nodeId, label } : { id: nodeId });
  }
  if (nodes.length === 0) errors.push('Knoten: mindestens ein Knoten nötig');

  // Kanten-IDs der KI behalten, wo dieselbe Verbindung noch existiert.
  const oldIds = new Map((original?.edges ?? []).map((e) => [`${e.from}\u0000${e.to}`, e.id]));
  const usedIds = new Set();
  const edges = [];
  const pattern = /^(.+?)\s*-\s*(.+?)(?:\s*:\s*(-?\d+(?:[.,]\d+)?))?(?:\s+(links|rechts|left|right|l|r))?$/i;
  for (const token of splitList(form.edges)) {
    const m = token.match(pattern);
    if (!m) { errors.push(`Kante "${token}": Format von-nach, z. B. A-B, A-B:4 oder A-B links`); continue; }
    const [, from, to, weight, side] = m;
    for (const end of [from, to]) if (!seen.has(end)) errors.push(`Kante "${token}": Knoten "${end}" existiert nicht`);
    let id = oldIds.get(`${from}\u0000${to}`);
    if (!id || usedIds.has(id)) { let i = edges.length; while (usedIds.has(`e${i}`) || [...oldIds.values()].includes(`e${i}`)) i++; id = `e${i}`; }
    usedIds.add(id);
    edges.push({
      id, from, to,
      ...(weight === undefined ? {} : { weight: Number(weight.replace(',', '.')) }),
      ...(side === undefined ? {} : { side: TEXT_TO_SIDE[side.toLowerCase()] }),
    });
  }
  const start = String(form.start ?? '').trim();
  if (!seen.has(start)) errors.push(`Startknoten "${start}" existiert nicht`);
  return { kind: 'graph', nodes, edges, directed: Boolean(form.directed), start };
}

/**
 * Formularwerte zurück in ein input-Objekt für /api/run.
 * Rückgabe: { input, errors, notes }. Bei Fehlern ist input null.
 * original: das input der letzten Ausführung (für Kanten-IDs).
 */
export function formToInput(form, original) {
  const errors = [];
  const notes = [];
  let input = null;
  switch (form?.kind) {
    case 'array':
      input = { kind: 'array', values: parseValues(form.values, errors) };
      break;
    case 'search': {
      let values = parseValues(form.values, errors);
      const target = String(form.target ?? '').trim();
      if (target === '') errors.push('Gesuchter Wert fehlt');
      if (form.sortValues && !isSortedAsc(values)) {
        values = [...values].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))));
        notes.push('Die Werte wurden aufsteigend sortiert.');
      }
      input = { kind: 'search', values, target: parseValue(target) };
      break;
    }
    case 'graph':
      input = parseGraph(form, original, errors);
      break;
    case 'scalar': {
      const params = {};
      for (const p of form.params) {
        const n = parseNumber(p.value);
        if (n === null) errors.push(`${p.name}: muss eine Zahl sein`);
        else params[p.name] = n;
      }
      input = { kind: 'scalar', params };
      break;
    }
    default:
      errors.push('Unbekannte Eingabeform');
  }
  return errors.length ? { input: null, errors, notes } : { input, errors, notes };
}
