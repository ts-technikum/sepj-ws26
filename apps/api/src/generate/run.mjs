// Ablauf von POST /api/run: bereits generierten Code mit neuen Werten ausführen.
//
// Kein Modellaufruf. Der Code stammt aus einer früheren Antwort von
// /api/generate und bleibt gleich, nur das Eingabeobjekt input ändert sich.
// So sieht die Visualisierung bei neuen Werten gleich aus, und es entstehen
// keine API-Kosten.
//
// 1. Anfrage prüfen ({ algorithm, code, input }).
// 2. input wie bei /api/generate prüfen und normalisieren, Code statisch prüfen.
// 3. Code in der Sandbox ausführen, Trace bauen und gegen das Schema prüfen.

import { validateInput } from './validateInput.mjs';
import { checkCode } from './checkCode.mjs';
import { buildTrace, GenerateError } from './generate.mjs';
import { runInSandbox, SandboxError } from '../sandbox/sandbox.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// /api/generate liefert scalar.params normalisiert als Objekt { n: 5 }.
// validateInput erwartet die Listenform des Modells, daher hier zurückwandeln.
function toModelForm(input) {
  if (isObj(input) && input.kind === 'scalar' && isObj(input.params)) {
    return { ...input, params: Object.entries(input.params).map(([name, value]) => ({ name, value })) };
  }
  return input;
}

export function validateRunRequest(body) {
  if (!isObj(body)) return ['Anfrage muss ein JSON-Objekt sein'];
  const errors = [];
  const extra = Object.keys(body).filter((k) => !['algorithm', 'code', 'input'].includes(k));
  if (extra.length) errors.push(`Unbekannte Felder: ${extra.join(', ')}. Erlaubt: algorithm, code, input`);
  if (body.algorithm !== undefined && (typeof body.algorithm !== 'string' || body.algorithm.length > 200)) errors.push('algorithm: String mit höchstens 200 Zeichen');
  if (typeof body.code !== 'string') errors.push('code: muss ein String sein');
  if (body.input === undefined) errors.push('input: fehlt');
  return errors;
}

export async function run(body, { execute = runInSandbox } = {}) {
  const requestErrors = validateRunRequest(body);
  if (requestErrors.length) throw new GenerateError('INVALID_REQUEST', 400, requestErrors);

  const { input, errors: inputErrors } = validateInput(toModelForm(body.input));
  const errors = [...inputErrors, ...checkCode(body.code)];
  if (errors.length) throw new GenerateError('INVALID_INPUT', 422, errors);

  const result = { algorithm: (body.algorithm ?? '').trim() || 'Algorithmus', code: body.code, input };
  try {
    const { trace, durationMs } = await buildTrace(result, execute);
    return { status: 'ok', algorithm: result.algorithm, input, code: body.code, trace, execution: { enabled: true, durationMs } };
  } catch (err) {
    if (err instanceof SandboxError) throw new GenerateError(err.code, err.status, [`Ausführung: ${err.message}`]);
    throw err;
  }
}
