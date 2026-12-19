import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { animationFor, checkSquareOf, destsFrom, isPromotionMove } from '../../app/helpers.js';
import { tacticsInGame } from '../../core/takeaways.js';
import { TACTICS, tacticById } from '../../data/tactics.js';
import { gameStore, setPly } from '../../state/game.js';
import { learnStore, markLearn } from '../../state/learn.js';
import { settingsStore } from '../../state/settings.js';
import { useStore } from '../../state/store.js';
import { aggregate } from '../../training/stats.js';
import { Badge } from '../components/Icon.jsx';
import { BoardColumn } from '../components/BoardColumn.jsx';
import { CoachCard } from '../components/CoachCard.jsx';
import { BackLink, Bullets, SpeakButton } from '../components/Section.jsx';
import { useSpeakMessage, useVoice } from '../hooks/useVoice.js';
import { sound, trainingStore, voice } from '../services.js';

const RECOMMEND = { 'allowed-fork': 'fork', 'missed-tactic': 'fork', 'walked-into-pin': 'pin', 'allowed-mate': 'back-rank', 'missed-mate': 'ladder-mate' };

function TacticsList() {
  const g = useStore(gameStore);
  const progress = useStore(learnStore);
  const navigate = useNavigate();
  const inGame = g.status === 'done' ? tacticsInGame(g.moves) : [];
  const top = useMemo(() => aggregate(Object.values(trainingStore.games())).patterns[0]?.key, []);
  const recommended = RECOMMEND[top] ?? null;
  return (
    <main className="page">
      <h1 className="page-title">Tactics</h1>
      <p className="muted">Tactics decide most games. Learn each motif, then practise it on the board - the coach explains every solution.</p>

      {g.game ? (
        <section className="card">
          <h3 className="card-title">Tactics in this game <span className="muted small">({g.title || 'loaded game'})</span></h3>
          {!inGame.length ? <p className="muted small">No notable tactics found{g.status === 'done' ? '.' : ' (yet) - they appear when the analysis finishes.'}</p> : null}
          <div className="tactic-moments">
            {inGame.slice(0, 14).map((t, i) => (
              <button key={i} className={`moment kind-${t.kind}`} type="button" onClick={() => { setPly(t.ply); navigate('/review'); }}>
                <Badge cls={t.cls} size="xs" title={false} />
                <span className="moment-text">{Math.ceil(t.ply / 2)}{t.color === 'w' ? '.' : '...'} {t.san}</span>
                <span className="moment-cls">{t.label}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <p className="muted small">Load a game on the <Link to="/review">Review page</Link> to see the tactics found in it.</p>
      )}

      <div className="lesson-grid wide">
        {TACTICS.map((t) => {
          const done = t.puzzles.filter((p) => progress.solved[p.id]).length;
          return (
            <Link key={t.id} className={`lesson-card${recommended === t.id ? ' recommended' : ''}`} to={`/tactics/${t.id}`}>
              <span className="lc-icon">{t.icon}</span>
              <span className="lc-title">{t.title}</span>
              <span className="lc-blurb">{t.blurb}</span>
              <span className="lc-meta">{t.puzzles.length ? `${done}/${t.puzzles.length} puzzles${done === t.puzzles.length ? ' ✓' : ''}` : 'lesson'}</span>
              {recommended === t.id ? <span className="lc-flag">recommended for you</span> : null}
            </Link>
          );
        })}
      </div>
    </main>
  );
}

function TacticDetail() {
  const { id } = useParams();
  const theme = tacticById(id);
  const navigate = useNavigate();
  const vc = useVoice();
  const [i, setI] = useState(0);
  const [fen, setFen] = useState(theme?.puzzles[0]?.fen ?? 'start');
  const [step, setStep] = useState(0);
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState(null);
  const [status, setStatus] = useState('playing'); // playing | replying | solved | revealed
  const [note, setNote] = useState('');
  const [anim, setAnim] = useState(null);
  const [lastMove, setLastMove] = useState(null);

  const p = theme?.puzzles[i] ?? null;
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // (re)load the puzzle
  useEffect(() => {
    setI(0);
  }, [id]);
  useEffect(() => {
    setFen(p ? p.fen : START);
    setStep(0);
    setTries(0);
    setHint(null);
    setStatus('playing');
    setNote('');
    setAnim(null);
    setLastMove(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, i]);

  const startColor = useMemo(() => (p ? new Chess(p.fen).turn() : 'w'), [p]);

  const solvedNow = useCallback(() => {
    markLearn('solved', p.id);
    sound.play('correct');
    setStatus('solved');
  }, [p]);

  const attempt = useCallback(
    (from, to, promo) => {
      if (!p || status !== 'playing') return false;
      const expected = p.solution[step];
      const probe = new Chess(fen);
      let move;
      try {
        move = probe.move({ from, to, promotion: promo ?? 'q' });
      } catch {
        return false;
      }
      const uci = move.from + move.to + (move.promotion || '');
      const expMate = (() => {
        const c = new Chess(fen);
        return c.move({ from: expected.slice(0, 2), to: expected.slice(2, 4), promotion: expected[4] }).san.endsWith('#');
      })();
      if (uci !== expected && !(expMate && move.san.endsWith('#'))) {
        sound.play('wrong');
        const n = tries + 1;
        setTries(n);
        setNote(` ${move.san} isn't it - think about forcing moves: checks, captures, threats.`);
        if (n >= 3) setStatus('revealed');
        return false;
      }
      sound.playMove(move, null);
      setHint(null);
      setNote('');
      setAnim(null);
      setLastMove({ from: move.from, to: move.to });
      setFen(move.after);
      if (step + 1 >= p.solution.length || probe.isGameOver()) {
        markLearn('solved', p.id);
        sound.play('correct');
        setStatus('solved');
      } else {
        setStep(step + 1);
        setStatus('replying');
      }
      return true;
    },
    [p, status, step, fen, tries],
  );

  // the opponent's scripted reply
  useEffect(() => {
    if (status !== 'replying' || !p) return undefined;
    const t = setTimeout(() => {
      const reply = p.solution[step];
      const c = new Chess(fen);
      const mv = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      sound.playMove(mv, null);
      setAnim(animationFor(mv));
      setLastMove({ from: mv.from, to: mv.to });
      setFen(c.fen());
      if (step + 1 >= p.solution.length) {
        markLearn('solved', p.id);
        sound.play('correct');
        setStatus('solved');
      } else {
        setStep(step + 1);
        setStatus('playing');
      }
    }, 650);
    return () => clearTimeout(t);
  }, [status, p, step, fen]);

  const view = useMemo(() => {
    const arrows = status === 'revealed' && p ? [{ from: p.solution[step].slice(0, 2), to: p.solution[step].slice(2, 4), color: '#81b64c', opacity: 0.92 }] : [];
    return { fen, anim, highlight: lastMove, check: checkSquareOf(fen), arrows, hint };
  }, [fen, anim, lastMove, status, p, step, hint]);

  const input = useMemo(() => (status === 'playing' && p ? { color: new Chess(fen).turn(), getDests: (sq) => destsFrom(fen, sq), isPromotion: (f, t) => isPromotionMove(fen, f, t), onMove: attempt } : null), [status, p, fen, attempt]);

  let message;
  if (p) {
    const hasNext = i + 1 < theme.puzzles.length;
    const next = hasNext ? { label: 'Next puzzle', primary: true, onClick: () => setI(i + 1) } : { label: 'Back to tactics', primary: true, onClick: () => navigate('/tactics') };
    if (status === 'solved') message = { title: 'Solved!', text: p.explain, tone: 'ok', engineLabel: 'Tactics trainer', actions: [next] };
    else if (status === 'revealed') message = { title: 'The solution', text: p.explain, tone: 'bad', engineLabel: 'Tactics trainer', actions: [next, { label: 'Try again', onClick: () => { setI(i); setFen(p.fen); setStep(0); setTries(0); setStatus('playing'); setLastMove(null); setNote(''); } }] };
    else message = { title: `${theme.title} · puzzle ${i + 1}/${theme.puzzles.length}`, text: `${p.prompt}${note}`, tone: note ? 'bad' : 'info', engineLabel: 'Tactics trainer', speak: false, actions: [{ label: 'Hint', onClick: () => setHint(p.solution[step].slice(0, 2)) }, { label: 'Show solution', onClick: () => setStatus('revealed') }] };
  } else {
    message = { title: theme?.title, text: theme?.why ?? '', tone: 'info', engineLabel: 'Tactics lesson', actions: [] };
  }
  useSpeakMessage(message);

  if (!theme) return <main className="page"><BackLink to="/tactics">All tactics</BackLink><p>That tactic does not exist.</p></main>;

  return (
    <main className="layout">
      <BoardColumn top={{ name: 'Opponent', color: startColor === 'w' ? 'b' : 'w' }} bottom={{ name: `You (${startColor === 'w' ? 'White' : 'Black'})`, color: startColor }} orientation={startColor === 'w' ? 'white' : 'black'} view={view} input={input} animate={settingsStore.get().animate} label={`${theme.title} puzzle`} />
      <aside className="side-col">
        <CoachCard message={message} engineLabel="Tactics trainer" voiceOn={vc.settings.enabled} voiceSupported={vc.supported} voiceSpeaking={vc.speaking} onVoiceToggle={() => voice.set({ enabled: !voice.settings.enabled })} />
        <div className="panel learn" style={{ flex: 'none', maxHeight: 'none' }}>
          <BackLink to="/tactics">All tactics</BackLink>
          <div className="card">
            <h3 className="card-title">{theme.icon} {theme.title}</h3>
            <p className="lead">{theme.blurb}</p>
            <h4 className="sub-title">Why it works</h4>
            <p>{theme.why}</p>
            <h4 className="sub-title">How to spot it</h4>
            <Bullets items={theme.spot} />
            <div className="row wrap">
              {!theme.puzzles.length ? <span className="muted small">Look for this motif in your own games - it appears in the "Tactics in this game" list.</span> : null}
              <SpeakButton onClick={() => voice.speak(`${theme.title}. ${theme.blurb} ${theme.why}`, { force: true })} />
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}

export default function TacticsPage() {
  return (
    <Routes>
      <Route index element={<TacticsList />} />
      <Route path=":id" element={<TacticDetail />} />
    </Routes>
  );
}
