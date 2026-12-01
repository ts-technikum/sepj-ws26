import React, { useId, useMemo } from 'react';
import { layoutGraph, NODE_RADIUS } from './graphLayout.js';
import { useAnimatedLayout } from './useAnimatedLayout.js';

// Farben passend zu ArrayCanvas; Zustände aus @sepj/trace-schema (vocabulary.mjs).
const NODE_FILL = { default: '#e2e8f0', active: '#93c5fd', frontier: '#fef08a', visited: '#86efac' };
const EDGE_STROKE = { default: '#94a3b8', active: '#2563eb', tree: '#16a34a', rejected: '#ef4444' };
const NODE_LEGEND = [['active', 'aktiv'], ['frontier', 'wartet'], ['visited', 'besucht']];

// Linie von Rand zu Rand der Knotenkreise, damit Pfeilspitzen sichtbar bleiben.
function edgeLine(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  return { x1: a.x + ux * NODE_RADIUS, y1: a.y + uy * NODE_RADIUS, x2: b.x - ux * (NODE_RADIUS + 3), y2: b.y - uy * (NODE_RADIUS + 3) };
}

export default function GraphView({ graph }) {
  const markerBase = `arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const target = useMemo(() => layoutGraph(graph), [graph]);
  const { positions, width, height } = useAnimatedLayout(target);
  const kind = graph.layout === 'tree' ? 'Baum' : 'Graph';

  if (graph.nodes.length === 0) return <p className="muted graph-empty">Der {kind} ist noch leer.</p>;

  return (
    <div>
      <svg
        className="graph-svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${kind} mit ${graph.nodes.length} Knoten: ${graph.nodes.map(n => n.label ?? n.id).join(', ')}`}
      >
        {graph.directed && (
          <defs>
            {Object.entries(EDGE_STROKE).map(([state, color]) => (
              <marker key={state} id={`${markerBase}-${state}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
              </marker>
            ))}
          </defs>
        )}
        {graph.edges.map(edge => {
          const a = positions.get(edge.from), b = positions.get(edge.to);
          if (!a || !b) return null;
          const line = edgeLine(a, b);
          const state = EDGE_STROKE[edge.state] ? edge.state : 'default';
          return (
            <g key={edge.id} className="graph-edge">
              <line
                {...line}
                stroke={EDGE_STROKE[state]}
                strokeWidth={state === 'default' ? 2 : 3.5}
                strokeDasharray={state === 'rejected' ? '6 4' : undefined}
                markerEnd={graph.directed ? `url(#${markerBase}-${state})` : undefined}
              />
              {edge.weight !== undefined && (
                <text className="graph-weight" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} textAnchor="middle">{edge.weight}</text>
              )}
            </g>
          );
        })}
        {graph.nodes.map(node => {
          const p = positions.get(String(node.id));
          if (!p) return null;
          return (
            <g key={node.id} className="graph-node">
              <circle cx={p.x} cy={p.y} r={NODE_RADIUS} fill={NODE_FILL[node.state] ?? NODE_FILL.default} stroke="#475569" strokeWidth="1.5" />
              <text className="graph-label" x={p.x} y={p.y + 5} textAnchor="middle">{node.label ?? node.id}</text>
            </g>
          );
        })}
      </svg>
      <ul className="legend" aria-label="Legende">
        {NODE_LEGEND.map(([state, text]) => (
          <li key={state}><span className="swatch" style={{ background: NODE_FILL[state] }} />{text}</li>
        ))}
        {graph.layout !== 'tree' && <li><span className="swatch swatch-line" style={{ background: EDGE_STROKE.tree }} />Kante im Durchlauf</li>}
      </ul>
    </div>
  );
}
