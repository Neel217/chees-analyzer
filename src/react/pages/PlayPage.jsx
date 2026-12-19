import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { animationFor, checkSquareOf } from '../../app/helpers.js';
import { materialDiff } from '../../core/tactics.js';
import { BOT_LEVELS, botById, botLabel } from '../../play/bots.js';
import { PlaySession } from '../../play/session.js';
import { loadGame, userNames } from '../../state/game.js';
import { settingsStore } from '../../state/settings.js';
import { toast } from '../../state/toast.js';
import { BoardColumn } from '../components/BoardColumn.jsx';
import { CoachCard } from '../components/CoachCard.jsx';
import { useSpeakMessage, useVoice } from '../hooks/useVoice.js';
import { engineService, sound, voice } from '../services.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sideName = (c) => (c === 'w' ? 'White' : 'Black');
const REASONS = { checkmate: 'checkmate', resignation: 'resignation', stalemate: 'stalemate', 'insufficient material': 'insufficient material', 'threefold repetition': 'threefold repetition', 'the fifty-move rule': 'the fifty-move rule' };

function MovesGrid({ history, startFen }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [history.length]);
  const parts = (startFen ?? START_FEN).split(' ');
  const rows = [];
  let num = Number(parts[5]) || 1;
  history.forEach((m, i) => {
    if (m.color === 'w' || !rows.length) {
      rows.push({ num: num++, cells: [], blackFirst: m.color === 'b' && i === 0 });
    }
    rows.at(-1).cells.push(m.san);
  });
  return (
    <div className="play-moves" ref={ref}>
      {rows.map((r) => (
        <div className="move-row" key={r.num}>
          <span className="move-num">{r.num}.</span>
          {r.blackFirst ? <span className="move-cell empty">…</span> : null}
          {r.cells.map((san, k) => <span className="mv static" key={k}>{san}</span>)}
        </div>
      ))}
    </div>
  );
}

/** Play against Stockfish bots (800 → full strength), or finish a position from your review against a bot. */
export default function PlayPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const vc = useVoice();
  const [, bump] = useState(0);
  const rerender = () => bump((n) => n + 1);
  const psRef = useRef(null);
  const [startFrom, setStartFrom] = useState(() => (location.state?.fen ? { fen: location.state.fen, label: location.state.label, turn: location.state.fen.split(' ')[1] } : null));
  const [levelId, setLevelId] = useState('improver');
  const [colorChoice, setColorChoice] = useState(() => location.state?.fen?.split(' ')[1] ?? 'w');
  const [phase, setPhase] = useState('setup'); // setup | playing | over
  const [loading, setLoading] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [anim, setAnim] = useState(null);
  const [introText, setIntroText] = useState('');

  const level = botById(levelId);
  const ps = psRef.current;

  useEffect(() => () => psRef.current?.engine?.stop(), []);

  const userName = userNames()[0] || 'You';
  const status = ps?.status();

  const gameOver = useCallback(() => {
    const s = psRef.current;
    setPhase('over');
    setThinking(false);
    sound.play('end');
    rerender();
    return s;
  }, []);

  const botTurn = useCallback(async () => {
    const mine = psRef.current;
    setThinking(true);
    let move = null;
    try {
      move = await mine.botMove();
    } catch (err) {
      console.error(err);
      toast('The bot engine stopped responding. Try starting a new game.');
    }
    if (psRef.current !== mine) return; // left the game meanwhile
    setThinking(false);
    if (move) {
      setAnim(animationFor(move));
      sound.playMove(move, null);
    }
    if (mine.status().over) gameOver();
    else rerender();
  }, [gameOver]);

  const start = async () => {
    setLoading(true);
    let engine;
    try {
      engine = await engineService.playEngine();
    } catch (err) {
      setLoading(false);
      toast(`Could not start the bot engine: ${err.message}`);
      return;
    }
    setLoading(false);
    const userColor = colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice;
    psRef.current = new PlaySession({ engine, level, userColor, startFen: startFrom?.fen ?? null, userName });
    setAnim(null);
    setPhase('playing');
    setThinking(false);
    setIntroText(`You are ${sideName(userColor)} against ${botLabel(level)}.${startFrom ? ` Starting from ${startFrom.label}.` : ''}`);
    sound.play('start');
    rerender();
    if (!psRef.current.isUserTurn) botTurn();
  };

  const onUserMove = useCallback(
    (from, to, promo) => {
      const s = psRef.current;
      const move = s?.userMove({ from, to, promotion: promo });
      if (!move) return false;
      setAnim(null);
      sound.playMove(move, null);
      if (s.status().over) gameOver();
      else {
        rerender();
        botTurn();
      }
      return true;
    },
    [botTurn, gameOver],
  );

  const takeBack = () => {
    const s = psRef.current;
    if (!s || phase !== 'playing') return;
    if (thinking) s.engine.stop();
    if (!s.takeBack()) return;
    setThinking(false);
    setAnim(null);
    setIntroText('Move taken back.');
    rerender();
  };
  const resign = () => {
    psRef.current?.resign();
    gameOver();
  };
  const analyse = async () => {
    const s = psRef.current;
    if (!s) return;
    const pgn = s.pgn(botLabel(level));
    await loadGame({ pgn, title: `You vs ${botLabel(level)}`, source: 'play', id: `play:${Date.now()}`, userColor: s.userColor });
    navigate('/review');
  };
  const newGame = () => {
    psRef.current?.engine?.stop();
    psRef.current = null;
    setStartFrom(null);
    setPhase('setup');
    setAnim(null);
    rerender();
  };

  // ---- board
  const fen = ps ? ps.fen : startFrom?.fen ?? START_FEN;
  const history = ps ? ps.history : [];
  const last = history.at(-1) ?? null;
  const view = useMemo(() => ({ fen, anim, highlight: last ? { from: last.from, to: last.to } : null, check: checkSquareOf(fen) }), [fen, anim, last]);
  const userTurn = ps && phase === 'playing' && ps.isUserTurn && !thinking;
  const input = useMemo(() => (userTurn ? { color: ps.userColor, getDests: (sq) => ps.legalDests(sq), isPromotion: (f, t) => ps.isPromotion(f, t), onMove: onUserMove } : null), [userTurn, ps, fen, onUserMove]); // eslint-disable-line react-hooks/exhaustive-deps

  const userColor = ps?.userColor ?? (colorChoice === 'b' ? 'b' : 'w');
  const diff = ps ? materialDiff(new Chess(ps.fen), ps.userColor) : 0;
  const oppColor = userColor === 'w' ? 'b' : 'w';
  const botSide = { name: ps ? botLabel(level) : 'Opponent', color: oppColor, adv: diff < 0 ? -diff : 0 };
  const youSide = { name: userName, color: userColor, adv: diff > 0 ? diff : 0 };

  // ---- coach message
  let message;
  if (phase === 'setup') message = { title: startFrom ? 'Finish this position' : 'Play against Stockfish', text: startFrom ? `Pick a bot and your colour, then play on from ${startFrom.label}.` : 'Choose a bot from 800 to full-strength Stockfish and start a game. Tip: while reviewing a game, press "Play on vs bot" under the coach to spar from any position.', tone: 'info', engineLabel: 'Bots', speak: false, actions: [] };
  else if (phase === 'over') {
    const o = ps.outcome();
    const why = REASONS[status.reason] ?? status.reason;
    const text = o === 'win' ? `You win by ${why}!` : o === 'loss' ? `You lose by ${why}.` : `Draw by ${why}.`;
    message = { title: o === 'win' ? 'You won!' : o === 'loss' ? 'Game over' : 'Draw', text, tone: o === 'win' ? 'ok' : o === 'loss' ? 'bad' : 'info', engineLabel: `vs ${botLabel(level)}`, actions: [{ label: 'Analyse this game', primary: true, onClick: analyse }, { label: 'New game', onClick: newGame }] };
  } else message = { title: thinking ? 'Thinking…' : history.length ? 'Your move' : 'Game on!', text: thinking ? `${botLabel(level)} is considering its reply.` : history.length ? `Your move (${sideName(ps.userColor)}).` : introText, tone: 'info', engineLabel: `vs ${botLabel(level)}`, speak: false, actions: [] };
  useSpeakMessage(message);

  const canTakeBack = Boolean(ps && phase === 'playing' && history.length >= (ps.turn === ps.userColor ? 2 : 1));
  const note = BOT_LEVELS.find((b) => b.id === levelId);

  return (
    <main className="layout">
      <BoardColumn top={botSide} bottom={youSide} orientation={userColor === 'b' ? 'black' : 'white'} view={view} input={input} animate={settingsStore.get().animate} label="Game against a bot" />
      <aside className="side-col">
        <CoachCard message={message} engineLabel="Bots" voiceOn={vc.settings.enabled} voiceSupported={vc.supported} voiceSpeaking={vc.speaking} onVoiceToggle={() => voice.set({ enabled: !voice.settings.enabled })} />
        <div className="panel play" style={{ flex: 'none', maxHeight: 'none' }}>
          {phase === 'setup' ? (
            <div className="card">
              <h3 className="card-title">{startFrom ? 'Finish this position vs a bot' : 'Play against Stockfish'}</h3>
              {startFrom ? (
                <div className="banner"><span>Starting from {startFrom.label}</span><button className="link" type="button" onClick={() => setStartFrom(null)}>start a normal game instead</button></div>
              ) : null}
              <label className="field stack">Opponent
                <select className="input" name="bot" aria-label="Bot strength" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                  {BOT_LEVELS.map((b) => <option key={b.id} value={b.id}>{botLabel(b)}</option>)}
                </select>
              </label>
              <div className="field stack">You play
                <div className="segmented three" role="radiogroup" aria-label="Your colour">
                  {[['w', 'White'], ['b', 'Black'], ['random', 'Random']].map(([v, label]) => (
                    <button key={v} className={`seg${colorChoice === v ? ' active' : ''}`} type="button" role="radio" aria-checked={colorChoice === v} onClick={() => setColorChoice(v)}>{label}</button>
                  ))}
                </div>
              </div>
              <p className="muted small">{note?.mode === 'sample' ? 'Makes human-like beginner mistakes (shallow search with random weaker moves).' : note?.mode === 'limit' ? `Stockfish with UCI_LimitStrength at ~${note.elo} Elo.` : 'Unrestricted Stockfish - good luck.'}</p>
              <button className="btn primary big" type="button" disabled={loading} onClick={start}>{loading ? 'Loading engine…' : 'Start game'}</button>
            </div>
          ) : (
            <div className="card">
              <div className="play-head"><b>vs {botLabel(level)}</b>{thinking ? <span className="thinking">thinking…</span> : null}</div>
              <p className={`play-status${phase === 'over' ? ' over' : ''}`} aria-live="polite">{phase === 'over' ? message.text : thinking ? `${botLabel(level)} is thinking…` : ps?.isUserTurn ? `Your move (${sideName(ps.userColor)}).` : 'Waiting for the bot…'}</p>
              <MovesGrid history={history} startFen={ps?.startFen} />
              <div className="row wrap">
                {phase === 'playing' ? <button className="btn" type="button" disabled={!canTakeBack} onClick={takeBack}>Take back</button> : null}
                {phase === 'playing' ? <button className="btn danger" type="button" onClick={resign}>Resign</button> : null}
                {phase === 'over' || history.length >= 4 ? <button className="btn primary" type="button" onClick={analyse}>Analyse this game</button> : null}
                <button className="btn" type="button" onClick={newGame}>{phase === 'over' ? 'New game' : 'Leave game'}</button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </main>
  );
}
