import React from 'react';

// Eingabefelder für die aktuelle Visualisierung. Die Felder ergeben sich aus
// dem input, den die KI gewählt hat (Liste, Suche, Graph/Baum, Einzelwerte).
// „Mit diesen Werten ausführen“ nutzt denselben Code ohne neuen KI-Aufruf.
export default function InstanceEditor({ form, onChange, onSubmit, onReset, running, disabled, errors, note, promptChanged }) {
  const set = (key, value) => onChange({ ...form, [key]: value });
  const setParam = (name, value) => onChange({ ...form, params: form.params.map(p => (p.name === name ? { ...p, value } : p)) });
  const busy = running || disabled;

  return (
    <form className="instance-editor" onSubmit={onSubmit}>
      <fieldset disabled={busy}>
        <legend>Eingabe ändern <span className="muted">(ohne neuen KI-Aufruf)</span></legend>

        {(form.kind === 'array' || form.kind === 'search') && (
          <div className="ai-field">
            <label htmlFor="instance-values">Werte</label>
            <input id="instance-values" type="text" value={form.values} maxLength={1000} onChange={e => set('values', e.target.value)} />
            <small className="muted">Durch Kommas getrennt, z. B. 5, 3, 8, 1</small>
          </div>
        )}

        {form.kind === 'search' && (
          <>
            <div className="ai-field">
              <label htmlFor="instance-target">Gesuchter Wert</label>
              <input id="instance-target" type="text" value={form.target} maxLength={20} onChange={e => set('target', e.target.value)} />
            </div>
            <label className="checkbox">
              <input type="checkbox" checked={form.sortValues} onChange={e => set('sortValues', e.target.checked)} />
              Werte vor dem Ausführen aufsteigend sortieren (nötig für binäre Suche)
            </label>
          </>
        )}

        {form.kind === 'graph' && (
          <>
            <div className="ai-field">
              <label htmlFor="instance-nodes">Knoten</label>
              <input id="instance-nodes" type="text" value={form.nodes} maxLength={1000} onChange={e => set('nodes', e.target.value)} />
              <small className="muted">Durch Kommas getrennt. Mit Beschriftung als Bezeichner=Wert, z. B. n0=8, n1=3</small>
            </div>
            <div className="ai-field">
              <label htmlFor="instance-edges">Kanten</label>
              <textarea id="instance-edges" rows={2} value={form.edges} maxLength={2000} onChange={e => set('edges', e.target.value)} />
              <small className="muted">von-nach, durch Kommas getrennt. Gewicht mit :4, bei Bäumen links oder rechts dahinter, z. B. n0-n1 links</small>
            </div>
            <div className="instance-row">
              <div className="ai-field">
                <label htmlFor="instance-start">Startknoten / Wurzel</label>
                <input id="instance-start" type="text" value={form.start} maxLength={40} onChange={e => set('start', e.target.value)} />
              </div>
              <label className="checkbox">
                <input type="checkbox" checked={form.directed} onChange={e => set('directed', e.target.checked)} />
                gerichtet
              </label>
            </div>
          </>
        )}

        {form.kind === 'scalar' && form.params.map(p => (
          <div key={p.name} className="ai-field">
            <label htmlFor={`instance-param-${p.name}`}>{p.name}</label>
            <input id={`instance-param-${p.name}`} type="text" inputMode="decimal" value={p.value} maxLength={30} onChange={e => setParam(p.name, e.target.value)} />
          </div>
        ))}

        <div className="form-actions">
          <button type="submit">{running ? 'Wird ausgeführt …' : 'Mit diesen Werten ausführen'}</button>
          <button type="button" className="button-secondary" onClick={onReset}>Zurücksetzen</button>
        </div>
      </fieldset>

      {promptChanged && (
        <p className="notice notice-warning">Der Wunsch oben hat sich geändert. Diese Felder gehören noch zur bisherigen Visualisierung. Für einen anderen Algorithmus klicke oben auf „Visualisierung generieren“.</p>
      )}
      {note && <p className="success" role="status">{note}</p>}
      {errors.length > 0 && (
        <div className="notice notice-error" role="alert">
          <strong>{errors[0]}</strong>
          {errors.length > 1 && <ul>{errors.slice(1).map((e, i) => <li key={i}>{String(e)}</li>)}</ul>}
        </div>
      )}
    </form>
  );
}
