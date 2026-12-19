import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { destsFrom, isPromotionMove, tryMove, uciFromMove } from '../../app/helpers.js';
import { CLASS_META, ERROR_CLASSES, winForColor } from '../../core/classify.js';
import { acceptableAlternatives, isAcceptableMove } from '../../training/attempt.js';
import { sound } from '../services.js';

const MAX_TRIES = 2;
const side = (c) => (c === 'w' ? 'White' : 'Black');

/**
 * Coach Quiz mode: on critical turns the answer is hidden until the user finds the best move on the board.
 * @param {{enabled: boolean, game: object|null, moves: object[], positions: object[], ply: number, userColor: 'w'|'b'|null, onContinue: () => void}} p
 */
export function useQuiz({ enabled, game, moves, positions, ply, userColor, onContinue }) {
  const [current, setCurrent] = useState(null); // { idx, tries, hinted }
  const [result, setResult] = useState(null); // coach message shown after answering
  const [reveal, setReveal] = useState(null); // { idx, uci }
  const [score, setScore] = useState({ right: 0, asked: 0 });
  const [note, setNote] = useState('');
  const solved = useRef(new Set());
  const [, bump] = useState(0);
  const cur = useRef(null);
  cur.current = current;

  const isCritical = useCallback(
    (idx) => {
      const m = moves[idx];
      if (!m) return false;
      if (userColor && m.color !== userColor) return false;
      return ERROR_CLASSES.includes(m.cls) || m.cls === 'great' || m.cls === 'brilliant';
    },
    [moves, userColor],
  );

  const willPrompt = useCallback((idx) => enabled && !solved.current.has(idx) && isCritical(idx), [enabled, isCritical]);

  // A new game or quiz restart wipes the progress.
  useEffect(() => {
    solved.current = new Set();
    setScore({ right: 0, asked: 0 });
    setCurrent(null);
    setResult(null);
    setReveal(null);
  }, [game, enabled]);

  // Navigating clears the previous question / answer.
  useEffect(() => {
    setCurrent(null);
    setResult(null);
    setNote('');
    setReveal((r) => (r && r.idx === ply ? r : null));
  }, [ply]);

  // Arriving at a critical position starts the question (as soon as that move has been analysed).
  useEffect(() => {
    if (!enabled || !game || current || result || ply >= game.moves.length) return;
    if (solved.current.has(ply) || !isCritical(ply)) return;
    setCurrent({ idx: ply, tries: 0, hinted: false });
  }, [enabled, game, current, result, ply, isCritical]);

  useEffect(() => {
    document.body.classList.toggle('quiz-active', current != null);
    return () => document.body.classList.remove('quiz-active');
  }, [current]);

  const finishWith = useCallback((idx, ok, text, cls) => {
    solved.current.add(idx);
    bump((n) => n + 1);
    setCurrent(null);
    setResult({ title: text.title, text: text.body, tone: ok ? 'ok' : 'bad', cls, engineLabel: 'Coach quiz', actions: [{ label: 'Continue', primary: true, onClick: () => onContinue() }] });
  }, [onContinue]);

  const attempt = useCallback(
    (from, to, promo) => {
      const c = cur.current;
      if (!c) return false;
      const m = moves[c.idx];
      const move = tryMove(m.fenBefore, from, to, promo);
      if (!move) return false;
      const uci = uciFromMove(move);
      const alts = acceptableAlternatives(positions[c.idx]?.lines, (l) => winForColor(l, m.color), 3);
      const ok = isAcceptableMove(uci, { bestUci: m.bestUci, alts });
      const tries = c.tries + 1;
      if (ok) {
        sound.play('correct');
        const right = tries === 1 && !c.hinted;
        setScore((s) => ({ right: s.right + (right ? 1 : 0), asked: s.asked + 1 }));
        finishWith(c.idx, true, { title: uci === m.bestUci ? 'Correct!' : 'Good find!', body: `${uci === m.bestUci ? '' : `${move.san} is also strong - the engine's top pick was ${m.bestSan}. `}${m.bestWhy} In the game ${side(m.color)} played ${m.san} (${CLASS_META[m.cls].label}).` }, m.cls);
        return true;
      }
      sound.play('wrong');
      setCurrent({ ...c, tries, hinted: c.hinted || tries >= MAX_TRIES });
      setNote(` ${move.san} isn't it - try again.`);
      return false;
    },
    [moves, positions, finishWith],
  );

  const hint = useCallback(() => setCurrent((c) => (c ? { ...c, hinted: true } : c)), []);
  const showAnswer = useCallback(() => {
    const c = cur.current;
    if (!c) return;
    const m = moves[c.idx];
    setScore((s) => ({ ...s, asked: s.asked + 1 }));
    setReveal({ idx: c.idx, uci: m.bestUci });
    finishWith(c.idx, false, { title: `Answer: ${m.bestSan}`, body: `${m.bestWhy} In the game ${side(m.color)} played ${m.san} (${CLASS_META[m.cls].label}).` }, m.cls);
  }, [moves, finishWith]);
  const skip = useCallback(() => {
    const c = cur.current;
    if (!c) return;
    solved.current.add(c.idx);
    setCurrent(null);
    onContinue();
  }, [onContinue]);

  const scoreText = score.asked ? ` Score: ${score.right}/${score.asked}.` : '';
  const m = current ? moves[current.idx] : null;

  const message = useMemo(() => {
    if (current && m) {
      return {
        title: 'Quiz time!',
        text: `Find the best move for ${side(m.color)}.${note}${current.hinted ? ' (The highlighted piece is the one to move.)' : ''}${scoreText}`,
        tone: 'info',
        engineLabel: 'Coach quiz',
        actions: [{ label: current.hinted ? 'Hint shown' : 'Hint', disabled: current.hinted, onClick: hint }, { label: 'Show answer', onClick: showAnswer }, { label: 'Skip', onClick: skip }],
      };
    }
    return result ? { ...result, text: `${result.text}${scoreText}` } : null;
  }, [current, m, note, scoreText, result, hint, showAnswer, skip]);

  const input = useMemo(() => {
    if (!current || !m) return null;
    return { color: m.color, getDests: (sq) => destsFrom(m.fenBefore, sq), isPromotion: (f, t) => isPromotionMove(m.fenBefore, f, t), onMove: attempt };
  }, [current, m, attempt]);

  return { prompting: current != null, message, input, hintSquare: current?.hinted && m ? m.bestUci.slice(0, 2) : null, reveal, willPrompt };
}
