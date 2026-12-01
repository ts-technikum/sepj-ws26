// Ablauf von POST /api/fields: Welche Eingabefelder braucht der Algorithmus?
//
// 1. Anfrage prüfen ({ prompt }).
// 2. Modell mit FIELDS_PROMPT und FIELDS_SCHEMA aufrufen.
// 3. Antwort prüfen; bei Fehlern eine Korrekturrunde mit den Meldungen.

import { LIMITS } from './limits.mjs';
import { GenerateError } from './generate.mjs';
import { FIELDS_PROMPT, FIELDS_SCHEMA, FIELDS_PROMPT_VERSION, FIELD_TYPES, buildFieldsMessage } from '../llm/fieldsPrompt.mjs';
import { buildRepairMessage } from '../llm/systemPrompt.mjs';

const IDENT = /^[a-z_][a-z0-9_]*$/;

export function validateFieldsRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return ['Anfrage muss ein JSON-Objekt sein'];
  const errors = [];
  const extra = Object.keys(body).filter((k) => k !== 'prompt');
  if (extra.length) errors.push(`Unbekannte Felder: ${extra.join(', ')}. Erlaubt: prompt`);
  if (typeof body.prompt !== 'string' || body.prompt.trim() === '') errors.push('prompt: muss ein nicht leerer String sein');
  else if (body.prompt.length > LIMITS.maxPromptChars) errors.push(`prompt: höchstens ${LIMITS.maxPromptChars} Zeichen`);
  return errors;
}

/** Prüft eine Modellantwort für /api/fields. Rückgabe: { result } oder { errors }. */
export function checkFieldsAnswer(text) {
  let out;
  try { out = JSON.parse(text); }
  catch { return { errors: ['Antwort ist kein gültiges JSON'] }; }
  if (out === null || typeof out !== 'object') return { errors: ['Antwort muss ein JSON-Objekt sein'] };

  if (out.status === 'clarify') {
    if (typeof out.question !== 'string' || out.question.trim() === '') return { errors: ['question: bei status "clarify" ist eine Rückfrage nötig'] };
    return { result: { status: 'clarify', question: out.question.trim() } };
  }
  if (out.status !== 'ok') return { errors: [`status: "${out.status}" nicht erlaubt. Erlaubt: ok, clarify`] };

  const errors = [];
  if (typeof out.algorithm !== 'string' || out.algorithm.trim() === '') errors.push('algorithm: Anzeigename fehlt');
  const fields = out.fields;
  if (!Array.isArray(fields) || fields.length === 0) errors.push('fields: mindestens ein Eingabefeld nötig');
  else if (fields.length > LIMITS.maxFields) errors.push(`fields: höchstens ${LIMITS.maxFields} Felder, sind ${fields.length}`);
  else {
    const names = new Set();
    fields.forEach((f, i) => {
      const p = `fields[${i}]`;
      if (!f || typeof f !== 'object') { errors.push(`${p}: muss ein Objekt sein`); return; }
      if (typeof f.name !== 'string' || !IDENT.test(f.name)) errors.push(`${p}.name: Bezeichner in Kleinbuchstaben wie values oder target`);
      else if (names.has(f.name)) errors.push(`${p}.name: "${f.name}" kommt doppelt vor`);
      else names.add(f.name);
      if (typeof f.label !== 'string' || f.label.trim() === '' || f.label.length > LIMITS.maxFieldLabelChars) errors.push(`${p}.label: 1 bis ${LIMITS.maxFieldLabelChars} Zeichen`);
      if (!FIELD_TYPES.includes(f.type)) errors.push(`${p}.type: "${f.type}" nicht erlaubt. Erlaubt: ${FIELD_TYPES.join(', ')}`);
      if (typeof f.example !== 'string' || f.example.length > LIMITS.maxFieldValueChars) errors.push(`${p}.example: String mit höchstens ${LIMITS.maxFieldValueChars} Zeichen`);
      if (f.type === 'number' && typeof f.example === 'string' && f.example.trim() !== '' && !Number.isFinite(Number(f.example.trim().replace(',', '.')))) errors.push(`${p}.example: bei type "number" muss das Beispiel eine Zahl sein`);
    });
  }
  if (errors.length) return { errors };
  return {
    result: {
      status: 'ok',
      algorithm: out.algorithm.trim(),
      fields: fields.map((f) => ({
        name: f.name, label: f.label.trim(), type: f.type, example: f.example.trim(),
        help: typeof f.help === 'string' ? f.help.trim() : '',
      })),
    },
  };
}

export async function suggestFields(body, { llm, maxAttempts = LIMITS.maxAttempts, now = Date.now } = {}) {
  const requestErrors = validateFieldsRequest(body);
  if (requestErrors.length) throw new GenerateError('INVALID_REQUEST', 400, requestErrors);

  const request = { prompt: body.prompt, purpose: 'fields' };
  const started = now();
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const meta = (attempts) => ({
    provider: llm.provider, model: llm.model, promptVersion: FIELDS_PROMPT_VERSION,
    attempts, durationMs: now() - started, usage: { ...usage },
  });

  const messages = [{ role: 'user', content: buildFieldsMessage(request) }];
  let lastErrors = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let reply;
    try {
      reply = await llm.complete({ system: FIELDS_PROMPT, messages, request, schema: FIELDS_SCHEMA });
    } catch (err) {
      if (err.code?.startsWith?.('LLM_')) throw new GenerateError(err.code, err.status, [err.message], meta(attempt));
      throw new GenerateError('LLM_ERROR', 502, [err.message], meta(attempt));
    }
    for (const k of Object.keys(usage)) usage[k] += reply.usage?.[k] ?? 0;
    const { result, errors } = checkFieldsAnswer(reply.text);
    if (result) return { ...result, meta: meta(attempt) };
    lastErrors = errors;
    messages.push(
      { role: 'assistant', content: reply.assistantContent },
      { role: 'user', content: buildRepairMessage(errors) },
    );
  }
  throw new GenerateError('GENERATION_FAILED', 422, lastErrors, meta(maxAttempts));
}
