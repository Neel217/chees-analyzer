
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { animationFor, checkSquareOf, destsFrom, downloadJson, isPromotionMove, tryMove, uciFromMove } from '../../app/helpers.js';
import { PHASES, PHASE_LABEL, PATTERNS } from '../../core/patterns.js';
import { settingsStore } from '../../state/settings.js';
import { toast } from '../../state/toast.js';
import { exportBackup, importBackup } from '../../training/backup.js';
import { isAcceptableMove } from '../../training/attempt.js';
import { dueList, dueText, review, trainerStats } from '../../training/srs.js';
import { aggregate } from '../../training/stats.js';
import { BoardColumn } from '../components/BoardColumn.jsx';
import { CoachCard } from '../components/CoachCard.jsx';
import { Badge, Icon } from '../components/Icon.jsx';
import { useSpeakMessage, useVoice } from '../hooks/useVoice.js';
import { sound, trainingStore, voice } from '../services.js';

const pct = (n) => (n == null ? '–' : `${Math.round(n)}%`);
const sideName = (c) => (c === 'w' ? 'White' : 'Black');

function Meter({ label, value, note }) {
  const level = value == null ? 'none' : value >= 80 ? 'good' : value >= 65 ? 'warn' : 'bad';
  return (
    <div className="meter-row">
      <span className="meter-label">{label}</span>
      <div className={`meter meter-${level}`} style={{ '--v': `${Math.max(0, Math.min(100, value ?? 0))}%` }}><span className="meter-fill" /></div>
      <span className="meter-val">{pct(value)}</span>
      {note ? <span className="meter-note">{note}</span> : null}
    </div>
  );
}

function Sparkline({ points }) {
  const pts = points.filter((p) => p.accuracy != null);
  if (pts.length < 2) return null;
  const W = 260;
  const H = 54;
  const min = Math.min(...pts.map((p) => p.accuracy), 50);
  const max = Math.max(...pts.map((p) => p.accuracy), 100);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * (W - 8) + 4).toFixed(1)},${(H - 6 - ((p.accuracy - min) / (max - min || 1)) * (H - 12)).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Accuracy trend over your last ${pts.length} games`}>
      <path d={d} fill="none" />
    </svg>
  );
}

// ====================================================================== overview + dashboard
function Overview() {
  const navigate = useNavigate();
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const puzzles = useMemo(() => Object.values(trainingStore.puzzles()), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const stats = useMemo(() => aggregate(Object.values(trainingStore.games())), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const trainer = trainerStats(puzzles);
  const next = [...puzzles].sort((a, b) => a.due - b.due)[0];
  const fileRef = useRef(null);

  const onImport = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (f.size > 8_000_000) throw new Error('That backup file is too large.');
      const r = importBackup(trainingStore, await f.text());
      toast(`Imported ${r.games} games and ${r.puzzles} puzzles${r.skipped ? ` (${r.skipped} invalid entries skipped)` : ''}.`);
      refresh();
    } catch (err) {
      toast(err.message);
    }
  };
  const reset = () => {
    if (window.confirm('Delete all saved games, puzzles and statistics from this browser? Export a backup first if you want to keep them.')) {
      trainingStore.clearAll();
      refresh();
      toast('Training data cleared.');
    }
  };

  return (
    <main className="page">
      <h1 className="page-title">Training</h1>
      <div className="page-grid">
        <section className="card">
          <h3 className="card-title">Retry my mistakes</h3>
          <div className="train-stats">
            <div><b>{trainer.due}</b><span>due</span></div>
            <div><b>{trainer.learning}</b><span>learning</span></div>
            <div><b>{trainer.mastered}</b><span>mastered</span></div>
          </div>
          <button className="btn primary big" type="button" disabled={trainer.due === 0} onClick={() => navigate('/training/session')}>
            {trainer.due ? `Retry ${Math.min(trainer.due, 20)} mistake${trainer.due === 1 ? '' : 's'}` : 'Nothing due'}
          </button>
          <p className="muted small">
            {trainer.total
              ? trainer.due ? 'Find the best move in positions where you went wrong. Right answers come back later; misses come back soon.' : `Next puzzle ${next ? dueText(next) : ''}. Analyse more of your games to add positions.`
              : <>Analyse a game you played (fetch it from chess.com or Lichess on the <Link to="/review">Review page</Link> using your username). Your Mistakes, Blunders and Missed Wins are collected here automatically.</>}
          </p>
        </section>

        <section className="card">
          <h3 className="card-title">Weakness dashboard</h3>
          {!stats.games ? (
            <p className="muted small">No analysed games of yours yet. Stats appear after you review a game as yourself (set "I played as" in the Review page, or fetch games by username).</p>
          ) : (
            <>
              <div className="dash-top">
                <div className="kpi"><b>{stats.games}</b><span>{stats.games === 1 ? 'game' : 'games'}</span></div>
                <div className="kpi"><b>{stats.record.wins}-{stats.record.draws}-{stats.record.losses}</b><span>W-D-L</span></div>
                <div className="kpi"><b>{pct(stats.accuracy)}</b><span>accuracy</span></div>
                <div className="kpi"><b>{stats.estimatedElo ? Math.round(stats.estimatedElo / 10) * 10 : '–'}</b><span>est. Elo</span></div>
              </div>
              <div className="trend"><span className="muted small">Accuracy trend</span><Sparkline points={stats.trend} /></div>
              <h4 className="sub-title">Accuracy by phase</h4>
              {PHASES.map((p) => <Meter key={p} label={PHASE_LABEL[p]} value={stats.phases[p].accuracy} note={p === stats.weakestPhase ? 'weakest' : ''} />)}
              {stats.openings.length ? (
                <>
                  <h4 className="sub-title">Win rate by opening</h4>
                  <div className="otable" role="table">
                    <div className="orow head" role="row"><span>Opening</span><span>Games</span><span>W-D-L</span><span>Score</span></div>
                    {stats.openings.slice(0, 8).map((o) => (
                      <div className="orow" role="row" key={`${o.color}-${o.name}`}>
                        <span className="oname" title={o.name} role="cell"><i className={`dot ${o.color === 'w' ? 'white' : 'black'}`} />{o.name}</span>
                        <span role="cell">{o.games}</span>
                        <span role="cell">{o.w}-{o.d}-{o.l}</span>
                        <span role="cell" className={o.winRate >= 0.55 ? 'pos' : o.winRate < 0.45 ? 'neg' : ''}>{Math.round(o.winRate * 100)}%</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
              <h4 className="sub-title">Recurring mistake patterns</h4>
              {!stats.patterns.length ? <p className="muted small">No mistakes recorded - nice.</p> : null}
              {stats.patterns.slice(0, 5).map((p) => (
                <div className="pattern" key={p.key}>
                  <div className="pattern-head"><b>{p.label}</b><span className="count">×{p.count}</span></div>
                  <div className="muted small">{PATTERNS[p.key]?.tip ?? p.tip}</div>
                </div>
              ))}
              <div className="class-strip" aria-label="Your move quality">
                {['brilliant', 'great', 'best', 'mistake', 'blunder', 'missed'].map((k) => <span className="cs" key={k}><Badge cls={k} size="xs" />{stats.classCounts[k] ?? 0}</span>)}
              </div>
            </>
          )}
        </section>

        <section className="card">
          <h3 className="card-title">Backup</h3>
          <p className="muted small">Everything is stored in this browser only. Export a JSON backup to keep it safe or move it to another device.</p>
          <div className="row wrap">
            <button className="btn" type="button" onClick={() => downloadJson(`chess-coach-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(trainingStore))}><Icon name="download" /> Export backup</button>
            <label className="btn" htmlFor="backup-file"><Icon name="upload" /> Import backup</label>
            <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" id="backup-file" onChange={onImport} />
            <button className="btn danger" type="button" onClick={reset}><Icon name="trash" /> Reset</button>
          </div>
        </section>
      </div>
    </main>
  );
}

// ====================================================================== puzzle session
const SESSION_SIZE = 20;
const MAX_TRIES = 2;

function Session() {
  const navigate = useNavigate();
  const vc = useVoice();
  const [queue, setQueue] = useState(() => dueList(Object.values(trainingStore.puzzles())).slice(0, SESSION_SIZE));
  const [i, setI] = useState(0);
  const [tries, setTries] = useState(0);
  const [hinted, setHinted] = useState(false);
  const [status, setStatus] = useState('playing'); // playing | ok | fail | done
  const [note, setNote] = useState('');
  const [after, setAfter] = useState(null); // the user's correct move
  const [tally, setTally] = useState({ right: 0, answered: 0 });
  const p = queue[i];

  const grade = useCallback(
    (result) => {
      const updated = { ...p, ...review(p, result) };
      trainingStore.updatePuzzle(updated);
      setQueue((q) => q.map((x, k) => (k === i ? updated : x)));
      setTally((t) => ({ right: t.right + (result !== 'fail' ? 1 : 0), answered: t.answered + 1 }));
    },
    [p, i],
  );

  const attempt = useCallback(
    (from, to, promo) => {
      if (!p || status !== 'playing') return false;
      const move = tryMove(p.fen, from, to, promo);
      if (!move) return false;
      const n = tries + 1;
      setTries(n);
      if (isAcceptableMove(uciFromMove(move), p)) {
        sound.play('correct');
        setAfter(move);
        setStatus('ok');
        grade(n === 1 && !hinted ? 'good' : 'hint');
        return true;
      }
      sound.play('wrong');
      if (n >= MAX_TRIES) {
        setStatus('fail');
        grade('fail');
      } else setNote(` ${move.san} isn't it - try again.`);
      return false;
    },
    [p, status, tries, hinted, grade],
  );

  const next = () => {
    if (i + 1 >= queue.length) return setStatus('done');
    setI(i + 1);
    setTries(0);
    setHinted(false);
    setStatus('playing');
    setNote('');
    setAfter(null);
  };

  const view = useMemo(() => {
    if (!p) return { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' };
    if (after) return { fen: after.after, highlight: { from: after.from, to: after.to }, check: checkSquareOf(after.after), anim: animationFor(after) };
    const arrows = status === 'fail' ? [{ from: p.bestUci.slice(0, 2), to: p.bestUci.slice(2, 4), color: '#81b64c', opacity: 0.92 }] : [];
    return { fen: p.fen, check: checkSquareOf(p.fen), arrows, hint: hinted && status === 'playing' ? p.bestUci.slice(0, 2) : null };
  }, [p, after, status, hinted]);

  const input = useMemo(() => (p && status === 'playing' ? { color: p.side, getDests: (sq) => destsFrom(p.fen, sq), isPromotion: (f, t) => isPromotionMove(p.fen, f, t), onMove: attempt } : null), [p, status, attempt]);

  const exit = { label: 'Exit', onClick: () => navigate('/training') };
  let message;
  if (!queue.length) message = { title: 'Nothing due', text: 'No puzzles are due right now. Analyse more of your games or come back later.', tone: 'info', engineLabel: 'Retry my mistakes', actions: [exit] };
  else if (status === 'done') message = { title: 'Session complete', text: `You solved ${tally.right} of ${tally.answered} puzzles. Solved ones come back after a longer gap; missed ones return within minutes.`, tone: 'ok', engineLabel: 'Retry my mistakes', actions: [{ label: 'Done', primary: true, onClick: () => navigate('/training') }] };
  else if (status === 'ok') message = { title: 'Correct!', text: `${p.why || `${p.bestSan} was the move.`}${p.tags?.length ? ` (Your usual trap here: ${PATTERNS[p.tags[0]]?.label?.toLowerCase() ?? p.tags[0]}.)` : ''}`, tone: 'ok', cls: 'best', engineLabel: 'Retry my mistakes', actions: [{ label: i + 1 < queue.length ? 'Next puzzle' : 'Finish', primary: true, onClick: next }, exit] };
  else if (status === 'fail') message = { title: `The move was ${p.bestSan}`, text: `${p.why || ''} This one will come back soon.`, tone: 'bad', cls: p.cls, engineLabel: 'Retry my mistakes', actions: [{ label: i + 1 < queue.length ? 'Next puzzle' : 'Finish', primary: true, onClick: next }, exit] };
  else
    message = {
      title: `Puzzle ${i + 1} / ${queue.length}`,
      text: `Find the best move for ${sideName(p.side)}. Last time (${p.title || 'a game'}) you played ${p.playedSan} - a ${p.cls === 'missed' ? 'missed win' : p.cls}.${note}${hinted ? ' Hint: the highlighted piece moves.' : ''}`,
      tone: 'info',
      engineLabel: 'Retry my mistakes',
      speak: false,
      actions: [{ label: hinted ? 'Hint shown' : 'Hint', disabled: hinted, onClick: () => setHinted(true) }, { label: 'Give up', onClick: () => { setStatus('fail'); grade('fail'); } }, exit],
    };
  useSpeakMessage(message);

  return (
    <main className="layout">
      <BoardColumn top={{ name: 'Opponent', color: p?.side === 'w' ? 'b' : 'w' }} bottom={{ name: p ? `You (${sideName(p.side)})` : 'You', color: p?.side ?? 'w' }} orientation={p?.side === 'b' ? 'black' : 'white'} view={view} input={input} animate={settingsStore.get().animate} label="Training puzzle" />
      <aside className="side-col">
        <CoachCard message={message} engineLabel="Retry my mistakes" voiceOn={vc.settings.enabled} voiceSupported={vc.supported} voiceSpeaking={vc.speaking} onVoiceToggle={() => voice.set({ enabled: !voice.settings.enabled })} />
      </aside>
    </main>
  );
}

export default function TrainingPage() {
  return (
    <Routes>
      <Route index element={<Overview />} />
      <Route path="session" element={<Session />} />
    </Routes>
  );
}

