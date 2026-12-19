import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { createBoard } from '../../ui/board.js';

/**
 * React wrapper around the imperative board widget (animated pieces, arrows, drag input).
 * `view` should be memoised: { fen, highlight, check, anim, arrows, badge, notes, hint }
 * `input` (or null): { color, getDests(sq), isPromotion?(from,to), onMove(from,to,promo) -> boolean|void }
 */
export const Board = forwardRef(function Board({ view, orientation = 'white', input = null, animate = true, label = 'Chess board' }, ref) {
  const rootRef = useRef(null);
  const boardRef = useRef(null);

  useEffect(() => {
    const board = createBoard(rootRef.current);
    boardRef.current = board;
    return () => {
      board.destroy();
      boardRef.current = null;
    };
  }, []);

  useEffect(() => boardRef.current?.setOrientation(orientation), [orientation]);
  useEffect(() => boardRef.current?.setAnimate(animate), [animate]);

  useEffect(() => {
    const b = boardRef.current;
    if (!b || !view) return;
    b.setPosition(view.fen, { move: view.anim ?? null, highlight: view.highlight ?? null, check: view.check ?? null, animateMove: Boolean(view.anim) });
    b.setArrows(view.arrows ?? []);
    b.setBadge(view.badge ?? null);
    b.setNotes(view.notes ?? []);
    b.setHint(view.hint ?? null);
  }, [view]);

  useEffect(() => {
    boardRef.current?.setInput(input);
  }, [input]);

  useEffect(() => boardRef.current?.setAriaLabel(label), [label]);

  useImperativeHandle(ref, () => ({ resync: () => boardRef.current?.resync(), clearSelection: () => boardRef.current?.clearSelection() }), []);

  return <div id="board" ref={rootRef} tabIndex={-1} />;
});
