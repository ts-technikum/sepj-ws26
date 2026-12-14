
// Einheitliche Schnittstelle zwischen React und Backend.
// Im Entwicklungsmodus leitet Vite /api an Port 3001 weiter.

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('Backend nicht erreichbar. Läuft npm run dev:api?');
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      payload.message ||
      (Array.isArray(payload.errors)
        ? payload.errors.join('; ')
        : '') ||
      `HTTP ${response.status}`;

    const error = new Error(message);
    error.details = Array.isArray(payload.details)
      ? payload.details
      : Array.isArray(payload.errors)
        ? payload.errors
        : [];
    error.code = payload.error || '';
    error.status = response.status;
    throw error;
  }

  return payload;
}

export const getApiHealth = () =>
  request('/api/health');

export const validateTraceOnServer = trace =>
  request('/api/traces/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trace),
  });

// fields: ausgefüllte Eingabefelder aus suggestFields als [{ name, label, value }].
export const generateTrace = ({ prompt, data, fields }) =>
  request('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      ...(data ? { data } : {}),
      ...(fields?.length ? { fields } : {}),
    }),
  });

// Welche Eingabefelder braucht der Algorithmus? Die KI schlägt sie vor.
// Wird vom Frontend seit dem Feedback vom 01.12. nicht mehr genutzt (ein Button statt zwei).
export const suggestFields = ({ prompt }) =>
  request('/api/fields', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });

// Bereits generierten Code mit neuen Werten ausführen. Kein KI-Aufruf,
// deshalb bleibt die Darstellung gleich und es entstehen keine Kosten.
export const runTrace = ({ algorithm, code, input }) =>
  request('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ algorithm, code, input }),
  });
