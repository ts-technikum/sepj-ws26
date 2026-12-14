import React, { useEffect, useMemo, useState } from 'react';
import ArrayCanvas from './ArrayCanvas.jsx';
import GraphView from './GraphView.jsx';
import { demoTrace } from './demoTrace.js';
import { getSteps, stateAt } from './tracePlayback.js';
import { generateTrace, getApiHealth, runTrace, validateTraceOnServer } from './apiClient.js';
import InstanceEditor from './InstanceEditor.jsx';
import { formToInput, inputToForm } from './instanceInput.js';

const AUTOPLAY_SECONDS = [2, 5, 10];

export default function App() {
  const [prompt, setPrompt] = useState('Visualisiere Bubble Sort');
  const [data, setData] = useState('5, 3, 8, 1');
  const [trace, setTrace] = useState(demoTrace);
  const [traceRevision, setTraceRevision] = useState(0);
  const [position, setPosition] = useState(0);
  const [traceOrigin, setTraceOrigin] = useState('demo');
  const [inputNote, setInputNote] = useState('');
  const [exampleData, setExampleData] = useState(false);
  const [question, setQuestion] = useState('');
  const [generationError, setGenerationError] = useState('');
  const [generationDetails, setGenerationDetails] = useState([]);
  const [generalError, setGeneralError] = useState('');
  const [apiStatus, setApiStatus] = useState('Noch nicht geprüft');
  const [validation, setValidation] = useState('');
  const [generating, setGenerating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [checking, setChecking] = useState(false);
  // Letztes Ergebnis der KI: { prompt, algorithm, code, input }. Mit dem Code
  // lässt sich die Visualisierung über /api/run mit neuen Werten ausführen.
  const [program, setProgram] = useState(null);
  // Formularwerte des Eingabe-Editors, siehe instanceInput.js.
  const [instanceForm, setInstanceForm] = useState(null);
  const [instanceErrors, setInstanceErrors] = useState([]);
  const [instanceNote, setInstanceNote] = useState('');
  const [running, setRunning] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playSeconds, setPlaySeconds] = useState(5);

  const steps = useMemo(() => getSteps(trace), [trace]);
  const current = useMemo(() => stateAt(steps, position), [steps, position]);
  const atEnd = position >= steps.length - 1;

  // Automatisch abspielen: ein Schritt pro Intervall, stoppt am Ende.
  // Jeder manuelle Schritt startet das Intervall neu.
  useEffect(() => {
    if (!playing) return undefined;
    if (atEnd) { setPlaying(false); return undefined; }
    const timer = setTimeout(() => setPosition(value => value + 1), playSeconds * 1000);
    return () => clearTimeout(timer);
  }, [playing, atEnd, position, playSeconds]);

  function showTrace(next, origin) {
    setTrace(next);
    setTraceRevision(value => value + 1);
    setTraceOrigin(origin);
    setPosition(0);
    setPlaying(false);
  }

  function togglePlay() {
    if (playing) { setPlaying(false); return; }
    if (atEnd) setPosition(0);
    setPlaying(steps.length > 1);
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (generating || !prompt.trim()) return;
    setGenerating(true);
    setGenerationError('');
    setGenerationDetails([]);
    setGeneralError('');
    setQuestion('');
    setValidation('');

    try {
      const result = await generateTrace({ prompt: prompt.trim(), ...(data.trim() ? { data: data.trim() } : {}) });
      if (result.status === 'clarify') {
        setQuestion(result.question || 'Bitte beschreibe deinen Wunsch genauer.');
        return;
      }
      if (result.status !== 'ok' || !result.trace || !Array.isArray(result.trace.events)) {
        throw new Error('Das Backend hat keinen gültigen Visualisierungs-Trace geliefert.');
      }
      showTrace(result.trace, 'generated');
      setExampleData(result.inputSource === 'example');
      setInputNote(result.inputNote || '');
      setProgram({ prompt: prompt.trim(), algorithm: result.algorithm, code: result.code, input: result.input });
      setInstanceForm(inputToForm(result.input));
      setInstanceErrors([]);
      setInstanceNote('');
    } catch (error) {
      setGenerationError(error.message || 'Visualisierung gescheitert');
      setGenerationDetails(Array.isArray(error.details) ? error.details : []);
    } finally {
      setGenerating(false);
    }
  }

  // Gleicher Code, neue Werte: kein KI-Aufruf, nur Sandbox.
  async function handleRun(event) {
    event.preventDefault();
    if (!program || running) return;
    const { input, errors, notes } = formToInput(instanceForm, program.input);
    setInstanceErrors(errors);
    setInstanceNote('');
    if (errors.length) return;
    setRunning(true);
    try {
      const result = await runTrace({ algorithm: program.algorithm, code: program.code, input });
      showTrace(result.trace, 'generated');
      setProgram(value => ({ ...value, input: result.input }));
      setInstanceForm(form => ({ ...inputToForm(result.input), ...(form.kind === 'search' ? { sortValues: form.sortValues } : {}) }));
      setExampleData(false);
      setInputNote('');
      setInstanceNote([...notes, 'Mit deinen Werten neu ausgeführt, ohne neuen KI-Aufruf.'].join(' '));
    } catch (error) {
      setInstanceErrors([error.message || 'Visualisierung gescheitert', ...(Array.isArray(error.details) ? error.details : [])]);
    } finally {
      setRunning(false);
    }
  }

  function resetInstance() {
    setInstanceForm(inputToForm(program.input));
    setInstanceErrors([]);
  }

  async function checkBackend() {
    setChecking(true);
    setApiStatus('Prüfung läuft …');
    try {
      const health = await getApiHealth();
      const provider = health.llmConnected ? `KI aktiv (${health.llmProvider || 'verbunden'})` : 'Mock-Modus (keine echte KI)';
      setApiStatus(`Verbunden · Schema ${health.traceVersion} · ${provider}`);
      setGeneralError('');
    } catch (error) {
      setApiStatus('Nicht erreichbar');
      setGeneralError(error.message);
    } finally {
      setChecking(false);
    }
  }

  async function validateCurrentTrace() {
    setValidating(true);
    setValidation('');
    setGeneralError('');
    try {
      const result = await validateTraceOnServer(trace);
      setValidation(`Trace gültig · ${result.summary.eventCount} Events · ${result.summary.stepCount} Schritte`);
    } catch (error) {
      setGeneralError(`Backend-Validierung: ${error.message}`);
    } finally {
      setValidating(false);
    }
  }

  async function loadTrace(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.version !== '1.0' || !Array.isArray(parsed.events)) {
        throw new Error('Trace benötigt version 1.0 und ein events-Array');
      }
      if (parsed.events.some(item => !Number.isInteger(item.group) || item.group < 0 || typeof item.op !== 'string')) {
        throw new Error('Ungültige Event-Gruppe oder Operation');
      }
      showTrace(parsed, 'upload');
      setProgram(null);
      setInstanceForm(null);
      setExampleData(false);
      setInputNote('');
      setQuestion('');
      setGenerationError('');
      setGenerationDetails([]);
      setGeneralError('');
      setValidation('');
    } catch (error) {
      setGeneralError(`Trace konnte nicht geladen werden: ${error.message}`);
    }
  }

  return (
    <main className="shell">
      <header className="page-header">
        <span className="eyebrow">SE Projekt · KI-gestützte Visualisierung</span>
        <h1>Algorithmusvisualisierung</h1>
        <p>Beschreibe einen Algorithmus, lass ihn generieren und gehe die Visualisierung Schritt für Schritt durch.</p>
      </header>

      <section className="panel generate-panel" aria-labelledby="generate-title">
        <h2 id="generate-title">Visualisierung generieren</h2>
        <p className="muted">Gib einen Wunsch ein und klicke auf „Visualisierung generieren“. Die KI erzeugt die Visualisierung und passende Eingabefelder. Die Werte änderst du danach unten, ohne dass die KI neu startet. Ohne Daten wählt die KI ein Beispiel.</p>
        <form onSubmit={handleGenerate} className="generate-form">
          <label htmlFor="algorithm-prompt">Was möchtest du visualisieren?</label>
          <textarea
            id="algorithm-prompt"
            value={prompt}
            onChange={event => setPrompt(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="z. B. Visualisiere Bubble Sort"
            disabled={generating}
            required
          />
          <label htmlFor="algorithm-data">Daten (optional)</label>
          <input
            id="algorithm-data"
            type="text"
            value={data}
            onChange={event => setData(event.target.value)}
            maxLength={5000}
            placeholder="z. B. 5, 3, 8, 1"
            disabled={generating}
          />
          <div className="form-actions">
            <button type="submit" disabled={generating || running || !prompt.trim()}>
              {generating ? 'Visualisierung wird generiert …' : 'Visualisierung generieren'}
            </button>
            {generating && <span className="muted" role="status">KI und Sandbox verarbeiten deine Anfrage …</span>}
          </div>
        </form>
        {question && (
          <div className="notice notice-info" role="status">
            <strong>Die KI hat eine Rückfrage:</strong>
            <p>{question}</p>
            <p>Ergänze die Beschreibung oder Daten oben und starte die Generierung erneut.</p>
          </div>
        )}
        {generationError && (
          <div className="notice notice-error" role="alert">
            <strong>{generationError}</strong>
            <p>Überprüfe deine Eingabe und versuche es erneut.</p>
            {generationDetails.length > 0 && (
              <details>
                <summary>Technische Details anzeigen</summary>
                <ul>{generationDetails.map((detail, index) => <li key={index}>{String(detail)}</li>)}</ul>
              </details>
            )}
          </div>
        )}
      </section>

      <section className="panel api-panel" aria-label="Backend-Integration">
        <div className="topline">
          <div><h2>API-Integration</h2><p>Backend-Status: <strong role="status">{apiStatus}</strong></p></div>
          <div className="api-actions">
            <button type="button" className="button-secondary" onClick={checkBackend} disabled={checking}>
              {checking ? 'Prüfe …' : 'Backend prüfen'}
            </button>
            <button type="button" className="button-secondary" onClick={validateCurrentTrace} disabled={validating}>
              {validating ? 'Validiere …' : 'Trace validieren'}
            </button>
          </div>
        </div>
        {validation && <p className="success" role="status">{validation}</p>}
        {generalError && <p className="error" role="alert">{generalError}</p>}
      </section>

      <section className="panel visualization-panel" aria-labelledby="visualization-title">
        <div className="topline">
          <div>
            <span className="eyebrow">{traceOrigin === 'generated' ? 'KI-Ergebnis' : traceOrigin === 'upload' ? 'Geladener JSON-Trace' : 'Demo-Trace'}</span>
            <h2 id="visualization-title">{trace.algorithm || 'Unbenannter Algorithmus'}</h2>
          </div>
          <label className="upload">Trace-JSON laden
            <input type="file" accept=".json,application/json" onChange={loadTrace} />
          </label>
        </div>

        {program && instanceForm && (
          <InstanceEditor
            form={instanceForm}
            onChange={setInstanceForm}
            onSubmit={handleRun}
            onReset={resetInstance}
            running={running}
            disabled={generating}
            errors={instanceErrors}
            note={instanceNote}
            promptChanged={program.prompt !== prompt.trim()}
          />
        )}

        {exampleData && <p className="notice notice-info">Die KI hat Beispieldaten verwendet, weil keine konkreten Daten angegeben wurden.</p>}
        {inputNote && <p className="muted input-note">{inputNote}</p>}
        {trace.truncated && <p className="notice notice-warning">Teilergebnis: Der Trace wurde wegen eines Limits gekürzt.</p>}

        {current.structures.some(s => s.kind === 'scalar') && (
          <ul className="scalars" aria-label="Einzelwerte">
            {current.structures.filter(s => s.kind === 'scalar').map(({ id }) => (
              <li key={id}><span>{id}</span><strong>{String(current.scalars[id])}</strong></li>
            ))}
          </ul>
        )}
        {current.structures.some(s => s.kind !== 'scalar') ? (
          <div className="structures" key={traceRevision}>
            {current.structures.filter(s => s.kind !== 'scalar').map(({ id, kind }) => (
              <div key={id} className="array-section">
                <h3>{kind === 'array' ? 'Array' : current.graphs[id].layout === 'tree' ? 'Baum' : 'Graph'} „{id}“</h3>
                <div className="canvas-wrap">
                  {kind === 'array'
                    ? <ArrayCanvas itemKeys={current.arrayKeys[id]} values={current.arrays[id]} highlights={current.highlights[id]} pointers={current.pointers[id]} />
                    : <GraphView graph={current.graphs[id]} />}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="notice notice-info">Dieser Trace enthält im aktuellen Schritt noch keine Struktur.</p>
        )}

        <div className="controls">
          <button type="button" className="button-secondary" disabled={position <= 0} onClick={() => setPosition(0)}>Zum Anfang</button>
          <button type="button" className="button-secondary" disabled={position <= 0} onClick={() => setPosition(value => value - 1)}>← Zurück</button>
          <strong>Schritt {steps.length ? position + 1 : 0} / {steps.length}</strong>
          <button type="button" className="button-secondary" disabled={position >= steps.length - 1} onClick={() => setPosition(value => value + 1)}>Weiter →</button>
          <button type="button" className="button-secondary" disabled={position >= steps.length - 1} onClick={() => setPosition(steps.length - 1)}>Zum Ende</button>
        </div>
        <div className="controls autoplay">
          <button type="button" onClick={togglePlay} disabled={steps.length < 2} aria-pressed={playing}>
            {playing ? '⏸ Anhalten' : atEnd && steps.length > 1 ? '↻ Von vorn abspielen' : '▶ Automatisch abspielen'}
          </button>
          <label>
            Abstand{' '}
            <select value={playSeconds} onChange={event => setPlaySeconds(Number(event.target.value))}>
              {AUTOPLAY_SECONDS.map(seconds => <option key={seconds} value={seconds}>{seconds} s</option>)}
            </select>
          </label>
        </div>
        <input
          aria-label="Schritt auswählen"
          className="timeline"
          type="range"
          min="0"
          max={Math.max(0, steps.length - 1)}
          value={Math.min(position, Math.max(0, steps.length - 1))}
          onChange={event => setPosition(Number(event.target.value))}
          disabled={!steps.length}
        />
        <div className="explanation" aria-live="polite">
          <strong>Erklärung{current.line != null ? ` · Code-Zeile ${current.line}` : ''}</strong>
          <p>{current.explanation || 'Keine Erklärung für diesen Schritt.'}</p>
        </div>
      </section>
      <footer>Visualisierung anhand von Trace-Events · Generierter Code wird nur im Backend ausgeführt.</footer>
    </main>
  );
}
