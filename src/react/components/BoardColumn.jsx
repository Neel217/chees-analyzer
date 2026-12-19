import { Board } from './Board.jsx';
import { EvalBar } from './EvalBar.jsx';
import { PlayerBar } from './PlayerBar.jsx';

/**
 * Board with the two player strips and (optionally) an evaluation bar - the left column of every board page.
 * Children are rendered underneath (controls, info ...).
 */
export function BoardColumn({ top, bottom, orientation = 'white', view, input, animate = true, label, evalWhite, evalScore, children }) {
  return (
    <section className="board-col" aria-label="Board">
      {/* On phones this block stays pinned while the coach / lesson text scrolls underneath */}
      <div className="board-sticky">
        <PlayerBar {...top} />
        <div className="board-wrap">
          <EvalBar winWhite={evalWhite ?? 50} score={evalScore ?? null} pending={evalWhite == null} orientation={orientation} />
          <Board view={view} orientation={orientation} input={input} animate={animate} label={label} />
        </div>
        <PlayerBar {...bottom} />
        {children}
      </div>
    </section>
  );
}
