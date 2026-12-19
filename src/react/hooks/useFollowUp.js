import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animationFor, checkSquareOf } from '../../app/helpers.js';
import { pvPrefix } from '../../core/pv.js';
import { sound } from '../services.js';

const MAX_PLIES = 8;

/**
 * "Show Follow-Up": animate an engine line on the board, one move at a time.
 * @param {{fen: string, pv: string[]|undefined, title: string, startHighlight?: {from: string, to: string}|null}} p
 */
export function useFollowUp({ fen, pv, title, startHighlight = null }) {
  const [follow, setFollow] = useState(null); // { steps, i, title, prefix, fen, highlight }
  const timer = useRef(null);

  const start = useCallback(() => {
    if (!pv?.length) return false;
    const chess = new Chess(fen);
    const steps = [];
    for (const uci of pv.slice(0, MAX_PLIES)) {
      try {
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        steps.push({ san: move.san, move, fen: chess.fen() });
      } catch {
        break;
      }
    }
    if (!steps.length) return false;
    setFollow({ steps, i: 0, title, prefix: pvPrefix(fen), fen, highlight: startHighlight });
    return true;
  }, [fen, pv, title, startHighlight]);

  const stop = useCallback(() => setFollow(null), []);
  const replay = useCallback(() => setFollow((f) => (f ? { ...f, i: 0 } : f)), []);

  // advance one move at a time
  useEffect(() => {
    clearTimeout(timer.current);
    if (!follow) return undefined;
    if (follow.i > 0) sound.playMove(follow.steps[follow.i - 1].move, null, { quiet: true });
    if (follow.i < follow.steps.length) {
      const at = follow.i;
      timer.current = setTimeout(() => setFollow((f) => (f && f.i === at ? { ...f, i: at + 1 } : f)), at === 0 ? 450 : 1000);
    }
    return () => clearTimeout(timer.current);
  }, [follow]);

  const view = useMemo(() => {
    if (!follow) return null;
    if (follow.i === 0) return { fen: follow.fen, highlight: follow.highlight, check: checkSquareOf(follow.fen), arrows: [] };
    const st = follow.steps[follow.i - 1];
    return { fen: st.fen, anim: animationFor(st.move), highlight: { from: st.move.from, to: st.move.to }, check: checkSquareOf(st.fen), arrows: [] };
  }, [follow]);

  const coachFollow = useMemo(() => (follow ? { title: follow.title, prefix: follow.prefix, san: follow.steps.map((s) => s.san), index: follow.i, done: follow.i >= follow.steps.length } : null), [follow]);

  return { active: follow != null, view, coachFollow, start, stop, replay };
}
