import { useEffect, useRef } from 'react';
import { moveNumberOf } from '../../core/game.js';
import { Badge } from './Icon.jsx';

const SHOWN = new Set(['brilliant', 'great', 'book', 'inaccuracy', 'mistake', 'blunder', 'missed']);

/** Two-column move list with classification badges. */
export function MoveList({ game, moves = [], current, onSelect }) {
  const activeRef = useRef(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);
  if (!game) return <div className="movelist"><p className="muted pad">Load a game to see its moves here.</p></div>;

  const rows = [];
  game.moves.forEach((mv, i) => {
    if (mv.color === 'w' || !rows.length) rows.push({ num: moveNumberOf(mv), cells: [], blackFirst: mv.color === 'b' && i === 0 });
    rows.at(-1).cells.push({ mv, i });
  });
  return (
    <div className="movelist">
      {rows.map((row) => (
        <div className="move-row" key={row.cells[0].i}>
          <span className="move-num">{row.num}.</span>
          {row.blackFirst ? <span className="move-cell empty">…</span> : null}
          {row.cells.map(({ mv, i }) => {
            const ply = i + 1;
            const a = moves[i];
            const active = ply === current;
            return (
              <button key={ply} ref={active ? activeRef : null} type="button" className={`mv${a ? ` cls-${a.cls}` : ''}${active ? ' active' : ''}`} aria-current={active ? 'true' : undefined} aria-label={`${mv.color === 'w' ? 'White' : 'Black'} ${mv.san}${a ? `, ${a.cls}` : ''}`} onClick={() => onSelect(ply)}>
                <span className="mv-san">{mv.san}</span>
                {a && SHOWN.has(a.cls) ? <Badge cls={a.cls} size="xs" title={false} /> : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
