import { useLayoutEffect, useRef, useState } from 'react';

// Knoten und Kanten verwenden dieselben interpolierten Koordinaten.
export function useAnimatedLayout(target) {
  const [frame, setFrame] = useState(target);
  const displayed = useRef(target);
  useLayoutEffect(() => {
    const from = displayed.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const moving = [...target.positions].some(([id, p]) => {
      const old = from.positions.get(id);
      return old && (old.x !== p.x || old.y !== p.y);
    });
    const publish = next => { displayed.current = next; setFrame(next); };
    if (reduced || !moving) { publish(target); return; }
    let request;
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / 420);
      const eased = 1 - (1 - t) ** 3;
      if (t >= 1) { publish(target); return; }
      const positions = new Map([...target.positions].map(([id, p]) => {
        const old = from.positions.get(id) ?? p;
        return [id, { x: old.x + (p.x - old.x) * eased, y: old.y + (p.y - old.y) * eased }];
      }));
      publish({ positions, width: Math.max(from.width, target.width), height: Math.max(from.height, target.height) });
      request = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(request);
  }, [target]);
  return frame;
}
