import React from 'react';

const COLORS = { compare: '#fef08a', swap: '#fca5a5', active: '#93c5fd', sorted: '#86efac', range: '#c4b5fd', excluded: '#cbd5e1' };
const LEGEND = { compare: 'Vergleich', swap: 'Tausch', active: 'Aktiv', sorted: 'Sortiert', range: 'Bereich', excluded: 'Ausgeschlossen' };

export default function ArrayCanvas({ values = [], itemKeys = [], highlights = [], pointers = [] }) {
  if (!values.length) return <p className="muted graph-empty">Keine Array-Daten vorhanden.</p>;
  const cell = 76, gap = 12, margin = 24;
  const width = Math.max(280, 2 * margin + values.length * (cell + gap) - gap);
  const x = i => margin + i * (cell + gap);
  return (
    <div className="array-visual">
      <svg className="array-svg" width={width} height={160} viewBox={`0 0 ${width} 160`}
           role="img" aria-label={`Array: ${values.join(', ')}`}>
        {values.map((_, i) => <text key={i} className="array-index" x={x(i) + cell / 2} y={142} textAnchor="middle">{i}</text>)}
        {values.map((value, i) => {
          const marker = highlights.find(h => h.target?.indices?.includes(i) || (h.target?.range && i >= h.target.range[0] && i <= h.target.range[1]));
          const label = String(value);
          return (
            <g key={itemKeys[i] ?? i} className="array-item" style={{ transform: `translate(${x(i)}px, 44px)` }}>
              <title>{label}</title>
              <rect width={cell} height={72} rx={10} fill={COLORS[marker?.style] || '#e2e8f0'} stroke="#94a3b8" />
              <text className="array-value" x={cell / 2} y={42} textAnchor="middle" style={{ fontSize: label.length > 5 ? 13 : 21 }}>{label.length > 9 ? `${label.slice(0, 8)}…` : label}</text>
            </g>
          );
        })}
        {values.map((_, i) => {
          const labels = pointers.filter(p => p.index === i).map(p => p.name).join(', ');
          return labels && <text key={i} className="array-pointer" x={x(i) + cell / 2} y={30} textAnchor="middle">{labels}</text>;
        })}
      </svg>
      <ul className="legend" aria-label="Array-Legende">
        {Object.entries(LEGEND).map(([state, label]) => <li key={state}><span className="swatch" style={{ background: COLORS[state] }} />{label}</li>)}
      </ul>
    </div>
  );
}
