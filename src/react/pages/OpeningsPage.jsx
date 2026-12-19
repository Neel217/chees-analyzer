import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { animationFor, checkSquareOf, destsFrom, isPromotionMove } from '../../app/helpers.js';
import { bookMovesFrom, lookupBook } from '../../core/book.js';
import { OPENINGS, openingById } from '../../data/repertoire.js';
import { fetchMasters } from '../../explorer-api.js';
import { gameStore, loadOpenings } from '../../state/game.js';
import { learnStore, markLearn } from '../../state/learn.js';
import { useStore } from '../../state/store.js';
import { BoardColumn } from '../components/BoardColumn.jsx';
import { CoachCard } from '../components/CoachCard.jsx';
import { Icon } from '../components/Icon.jsx';
import { BackLink, Bullets, SpeakButton } from '../components/Section.jsx';
import { useSpeakMessage, useVoice } from '../hooks/useVoice.js';
import { sound, voice } from '../services.js';
import { settingsStore } from '../../state/settings.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n));
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const names = { top: { name: 'Black', color: 'b' }, bottom: { name: 'White', color: 'w' } };

function useOpeningsBook() {
  const [openings, setOpenings] = useState(null);
  useEffect(() => {
    let live = true;
    loadOpenings().then((o) => live && setOpenings(o));
    return () => {
      live = false;
    };
  }, []);
  return openings;
}

function Wdl({ row, total }) {
  return (
    <div className="wdl" role="img" aria-label={`White ${pct(row.white, total)}%, draws ${pct(row.draws, total)}%, Black ${pct(row.black, total)}%`}>
      {[['w', row.white], ['d', row.draws], ['b', row.black]].map(([cls, v]) => (
        <span key={cls} className={cls} style={{ '--w': `${pct(v, total)}%` }}>{pct(v, total) >= 12 ? `${pct(v, total)}%` : ''}</span>
      ))}
    </div>
  );
}

// ====================================================================== explorer
function Explorer() {
  const g = useStore(gameStore);
  const openings = useOpeningsBook();
  const [start, setStart] = useState(START_FEN);
  const [sans, setSans] = useState([]);
  const [idx, setIdx] = useState(0);
  const [orientation, setOrientation] = useState('white');
  const [stats, setStats] = useState({ state: 'loading' });
  const [preview, setPreview] = useState(null);
  const dir = useRef(0);

  const line = useMemo(() => {
    const c = new Chess(start);
    const moves = [];
    for (const san of sans) {
      try {
        moves.push(c.move(san));
      } catch {
        break;
      }
    }
    return moves;
  }, [start, sans]);
  const fen = idx === 0 ? start : line[idx - 1]?.after ?? start;
  const last = idx > 0 ? line[idx - 1] : null;

  // master statistics for the current position (debounced, cancellable)
  useEffect(() => {
    setStats({ state: 'loading' });
    setPreview(null);
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        setStats({ state: 'ok', data: await fetchMasters(fen, { signal: ac.signal }) });
      } catch (err) {
        if (err?.name !== 'AbortError') setStats({ state: 'error', message: err.message });
      }
    }, 220);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [fen]);

  const play = useCallback(
    (from, to, promo) => {
      const c = new Chess(fen);
      let move;
      try {
        move = c.move({ from, to, promotion: promo ?? 'q' });
      } catch {
        return false;
      }
      dir.current = 1;
      sound.playMove(move, null);
      setSans((s) => [...s.slice(0, idx), move.san]);
      setIdx(idx + 1);
      return true;
    },
    [fen, idx],
  );
  const playSan = (san) => {
    const m = new Chess(fen).moves({ verbose: true }).find((x) => x.san === san);
    if (m) play(m.from, m.to, m.promotion);
  };
  const go = (n) => {
    dir.current = n === idx + 1 ? 1 : n === idx - 1 ? -1 : 0;
    setIdx(Math.max(0, Math.min(line.length, n)));
  };
  const useReviewPosition = () => {
    if (!g.game) return;
    setStart(g.game.startFen);
    setSans(g.game.moves.slice(0, g.ply).map((m) => m.san));
    setIdx(g.ply);
    dir.current = 0;
  };

  const view = useMemo(() => {
    const anim = dir.current === 1 && last ? animationFor(last, false) : dir.current === -1 && line[idx] ? animationFor(line[idx], true) : null;
    const arrows = preview ? [{ from: preview.slice(0, 2), to: preview.slice(2, 4), color: '#e8a02b', opacity: 0.85, width: 15 }] : [];
    return { fen, anim, highlight: last ? { from: last.from, to: last.to } : null, check: checkSquareOf(fen), arrows };
  }, [fen, last, line, idx, preview]);

  const input = useMemo(() => ({ color: new Chess(fen).turn(), getDests: (sq) => destsFrom(fen, sq), isPromotion: (f, t) => isPromotionMove(fen, f, t), onMove: play }), [fen, play]);

  const book = openings ? lookupBook(openings, fen) : null;
  let openingName = book ? { eco: book[0], name: book[1] } : null;
  if (!openingName && stats.state === 'ok' && stats.data.opening) openingName = stats.data.opening;
  const data = stats.state === 'ok' ? stats.data : null;
  const movesText = line.slice(0, idx).map((m, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${m.san}`).join(' ');
  const nextBook = openings && (stats.state === 'error' || (data && !data.total)) ? bookMovesFrom(openings, fen, 5) : [];

  return (
    <main className="layout">
      <BoardColumn top={orientation === 'white' ? names.top : names.bottom} bottom={orientation === 'white' ? names.bottom : names.top} orientation={orientation} view={view} input={input} animate={settingsStore.get().animate} label="Opening explorer board">
        <div className="controls" role="toolbar" aria-label="Line navigation">
          <button className="icon-btn" type="button" onClick={() => go(0)} disabled={idx === 0} aria-label="Start of the line"><Icon name="first" /></button>
          <button className="icon-btn" type="button" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Back one move"><Icon name="prev" /></button>
          <button className="icon-btn" type="button" onClick={() => go(idx + 1)} disabled={idx >= line.length} aria-label="Forward one move"><Icon name="next" /></button>
          <button className="icon-btn" type="button" onClick={() => go(line.length)} disabled={idx >= line.length} aria-label="End of the line"><Icon name="last" /></button>
          <span className="spacer" />
          <button className="icon-btn" type="button" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} aria-label="Flip board"><Icon name="flip" /></button>
        </div>
        <div className="game-info">
          <strong>Opening explorer</strong>
          <span className="muted"> · play moves on the board or click a row</span>
        </div>
      </BoardColumn>

      <aside className="side-col">
        <div className="panel explorer" style={{ flex: 'none', maxHeight: 'none' }}>
          <div className="opening-card">
            {openingName ? <><span className="eco">{openingName.eco}</span><span className="oname">{openingName.name}</span></> : <span className="muted">{idx === 0 ? 'Play a move to explore theory' : 'No named opening here'}</span>}
          </div>
          {movesText ? <div className="moves-line">{movesText}</div> : null}
          <div className="row wrap" style={{ margin: '8px 0' }}>
            <button className="btn small" type="button" onClick={() => { setStart(START_FEN); setSans([]); setIdx(0); }}>Reset</button>
            <button className="btn small" type="button" onClick={useReviewPosition} disabled={!g.game} title={g.game ? 'Jump to the position you are viewing in the Review page' : 'Load a game in the Review page first'}>Use my review position</button>
          </div>
          <h3 className="section-title">Master games from this position</h3>
          <div className="stats-area">
            {stats.state === 'loading' ? <p className="muted small">Loading master games…</p> : null}
            {stats.state === 'error' ? <p className="status error">{stats.message}</p> : null}
            {nextBook.length ? <p className="muted small">Offline book continuations: {nextBook.map((m) => m.san).join(', ')}</p> : null}
            {data && !data.total ? <p className="muted small">No master games reach this position - you are out of known theory.</p> : null}
            {data?.total ? (
              <>
                <div className="stats-head"><b>{compact(data.total)} master games</b></div>
                <div className="moves-table" role="table">
                  {data.moves.map((m) => (
                    <button key={m.uci} className={`ex-row${preview === m.uci ? ' previewing' : ''}`} type="button" role="row" title="Click to preview, double-click to play" onClick={() => setPreview(preview === m.uci ? null : m.uci)} onDoubleClick={() => playSan(m.san)}>
                      <span className="ex-san" role="cell">{m.san}</span>
                      <span className="ex-games" role="cell">{compact(m.games)} · {pct(m.games, data.total)}%</span>
                      <Wdl row={m} total={m.games} />
                      <span className="ex-rating" role="cell">{m.avgRating || ''}</span>
                    </button>
                  ))}
                </div>
                <p className="muted small">Click a move to preview it as an arrow, double-click to play it.</p>
              </>
            ) : null}
          </div>
        </div>
      </aside>
    </main>
  );
}

// ====================================================================== opening library
function LearnList() {
  const progress = useStore(learnStore);
  return (
    <main className="page">
      <h1 className="page-title">Learn openings</h1>
      <p className="muted">A small repertoire of classic openings: the ideas, the plans for both sides, a famous trap - and a practice mode where you play the moves from memory.</p>
      <div className="lesson-grid wide">
        {OPENINGS.map((o) => (
          <NavLink key={o.id} className="lesson-card nolead" to={`/openings/learn/${o.id}`}>
            <span className="lc-title">{o.name}</span>
            <span className="lc-blurb">{o.idea}</span>
            <span className="lc-meta">{o.eco} · {o.level} · as {o.side === 'w' ? 'White' : 'Black'}{progress.openings[`${o.id}:practised`] ? ' · practised ✓' : ''}</span>
          </NavLink>
        ))}
      </div>
    </main>
  );
}

function playLine(sanLine) {
  const chess = new Chess();
  const moves = [];
  const fens = [chess.fen()];
  for (const san of sanLine.split(' ')) {
    moves.push(chess.move(san));
    fens.push(chess.fen());
  }
  return { moves, fens };
}

function OpeningStudy() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const vc = useVoice();
  const o = openingById(id);
  const trapIndex = search.get('trap') != null ? Number(search.get('trap')) : null;
  const trap = o && trapIndex != null ? o.traps[trapIndex] : null;
  const { moves, fens } = useMemo(() => (o ? playLine(trap ? trap.moves : o.moves) : { moves: [], fens: [] }), [o, trap]);

  const [practice, setPractice] = useState(false);
  const [ply, setPly] = useState(0);
  const [auto, setAuto] = useState(false);
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState(null);
  const [reveal, setReveal] = useState(false);
  const [holdNote, setHoldNote] = useState(false);
  const [wrongNote, setWrongNote] = useState(false);
  const dir = useRef(0);
  const mine = o?.side === 'b' ? 'b' : 'w';

  useEffect(() => {
    setPractice(false);
    setPly(0);
    setAuto(false);
    setReveal(false);
    setHoldNote(false);
  }, [id, trapIndex]);

  const noteFor = (p) => (trap ? null : o?.notes[p]);
  const moveText = (p) => `${Math.ceil(p / 2)}${p % 2 ? '.' : '...'} ${moves[p - 1].san}`;
  const last = ply === moves.length;

  const advance = useCallback((to, d = 1) => {
    dir.current = d;
    setPly(to);
  }, []);

  // step mode: autoplay
  useEffect(() => {
    if (!auto || practice) return undefined;
    if (ply >= moves.length) {
      setAuto(false);
      return undefined;
    }
    const t = setTimeout(() => advance(ply + 1), 1600);
    return () => clearTimeout(t);
  }, [auto, practice, ply, moves.length, advance]);

  // sound + completion marks
  useEffect(() => {
    if (ply > 0 && dir.current === 1) sound.playMove(moves[ply - 1], null, { quiet: !practice });
    if (!practice && last && o) markLearn('openings', trap ? `${o.id}:trap` : `${o.id}:seen`);
    if (practice && last && o) markLearn('openings', `${o.id}:practised`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply]);

  // practice mode: the book plays the other side
  useEffect(() => {
    if (!practice || last || holdNote || reveal) return undefined;
    if (moves[ply].color === mine) return undefined;
    const t = setTimeout(() => advance(ply + 1), 650);
    return () => clearTimeout(t);
  }, [practice, ply, last, holdNote, reveal, moves, mine, advance]);

  const userTurn = practice && !last && !holdNote && !reveal && moves[ply]?.color === mine;
  const expected = moves[ply];

  const attempt = useCallback(
    (from, to, promo) => {
      if (!expected) return false;
      const ok = from === expected.from && to === expected.to && (!expected.promotion || promo === expected.promotion);
      if (!ok) {
        const legal = new Chess(fens[ply]).moves({ verbose: true }).some((m) => m.from === from && m.to === to);
        if (!legal) return false;
        sound.play('wrong');
        const n = tries + 1;
        setTries(n);
        setWrongNote(true);
        if (n >= 2) setReveal(true);
        return false;
      }
      setHint(null);
      setTries(0);
      setWrongNote(false);
      if (noteFor(ply + 1)) setHoldNote(true);
      advance(ply + 1);
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expected, fens, ply, tries, advance],
  );

  const view = useMemo(() => {
    const mv = ply > 0 ? moves[ply - 1] : null;
    const anim = dir.current === 1 && mv ? animationFor(mv, false) : dir.current === -1 && moves[ply] ? animationFor(moves[ply], true) : null;
    const arrows = reveal && expected ? [{ from: expected.from, to: expected.to, color: '#81b64c', opacity: 0.92 }] : [];
    return { fen: fens[ply] ?? START_FEN, anim, highlight: mv ? { from: mv.from, to: mv.to } : null, check: checkSquareOf(fens[ply] ?? START_FEN), arrows, hint };
  }, [ply, moves, fens, reveal, expected, hint]);

  const input = useMemo(() => (userTurn ? { color: mine, getDests: (sq) => destsFrom(fens[ply], sq), isPromotion: (f, t) => isPromotionMove(fens[ply], f, t), onMove: attempt } : null), [userTurn, mine, fens, ply, attempt]);

  const startPractice = () => {
    setPractice(true);
    setAuto(false);
    dir.current = 0;
    setPly(0);
    setTries(0);
    setReveal(false);
    setHoldNote(false);
    setHint(null);
  };

  // ---- coach message for the current state
  let message;
  if (!o) message = null;
  else if (practice) {
    const eco = `${o.eco} · practice`;
    if (last) {
      message = { title: 'Line complete!', text: `You played the whole ${o.name}. Remember the plans: ${(o.plans[mine] ?? o.plans.w).slice(0, 2).join(' ')}`, tone: 'ok', engineLabel: eco, actions: [{ label: 'Practise again', primary: true, onClick: startPractice }, { label: 'Back to openings', onClick: () => navigate('/openings/learn') }] };
    } else if (reveal) {
      message = {
        title: `The move is ${expected.san}`,
        text: noteFor(ply + 1) ?? `${expected.san} is the book move here.`,
        tone: 'bad',
        engineLabel: eco,
        actions: [{ label: 'Play it', primary: true, onClick: () => { setReveal(false); setTries(0); setWrongNote(false); advance(ply + 1); } }],
      };
    } else if (holdNote && ply > 0) {
      message = { title: moveText(ply), text: noteFor(ply), tone: 'ok', engineLabel: eco, actions: [{ label: 'Continue', primary: true, onClick: () => setHoldNote(false) }] };
    } else if (userTurn) {
      message = {
        title: `Your move (${ply + 1}/${moves.length})`,
        text: wrongNote ? 'That is not the move of this line. Think about the idea of the opening - develop, fight for the centre, castle.' : `Play the next move of the ${o.name}.`,
        tone: wrongNote ? 'bad' : 'info',
        engineLabel: eco,
        speak: false,
        actions: [{ label: 'Hint', onClick: () => setHint(expected.from) }, { label: 'Show move', onClick: () => setReveal(true) }, { label: 'Stop practising', onClick: () => { setPractice(false); setPly(0); } }],
      };
    } else message = { title: 'Book reply…', text: 'The opening book replies.', tone: 'info', engineLabel: eco, speak: false, actions: [] };
  } else {
    const text = ply === 0 ? (trap ? `Trap: ${trap.name}. Step through the moves.` : o.idea) : last && trap ? trap.note : noteFor(ply) ?? `${moveText(ply)} - a standard move in this line.`;
    message = {
      title: ply === 0 ? (trap ? trap.name : o.name) : moveText(ply),
      text,
      tone: 'info',
      engineLabel: trap ? 'Opening trap' : `${o.eco} · ${o.name}`,
      actions: [
        { label: '◀ Back', disabled: ply === 0, onClick: () => advance(ply - 1, -1) },
        { label: last ? 'Finished' : 'Next ▶', primary: true, disabled: last, onClick: () => advance(ply + 1) },
        { label: auto ? 'Pause' : 'Auto-play', onClick: () => setAuto((a) => !a) },
        ...(trap ? [] : [{ label: 'Practise this line', onClick: startPractice }]),
      ],
    };
  }
  useSpeakMessage(message);

  if (!o) return <main className="page"><BackLink to="/openings/learn">All openings</BackLink><p>That opening does not exist.</p></main>;

  return (
    <main className="layout">
      <BoardColumn top={mine === 'b' && practice ? { name: 'Book opponent', color: 'w' } : { name: practice ? 'Book opponent' : 'Black', color: 'b' }} bottom={{ name: practice ? `You (${mine === 'w' ? 'White' : 'Black'})` : 'White', color: mine === 'b' && practice ? 'b' : 'w' }} orientation={practice && mine === 'b' ? 'black' : 'white'} view={view} input={input} animate={settingsStore.get().animate} label={`${o.name} line`} />
      <aside className="side-col">
        <CoachCard message={message} engineLabel="Opening trainer" voiceOn={vc.settings.enabled} voiceSupported={vc.supported} voiceSpeaking={vc.speaking} onVoiceToggle={() => voice.set({ enabled: !voice.settings.enabled })} />
        <div className="panel learn" style={{ flex: 'none', maxHeight: 'none' }}>
          <BackLink to="/openings/learn">All openings</BackLink>
          <div className="card">
            <h3 className="card-title">{o.name} ({o.eco})</h3>
            <p className="lead">{o.idea}</p>
            <div className="moves-line">{o.moves.split(' ').map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(' ')}</div>
            <h4 className="sub-title">Plans for White</h4>
            <Bullets items={o.plans.w} />
            <h4 className="sub-title">Plans for Black</h4>
            <Bullets items={o.plans.b} />
            {o.traps.map((t, i) => (
              <div className="trap" key={t.name}>
                <b>Trap: {t.name}</b>
                <p>{t.note}</p>
                <button className="btn small" type="button" onClick={() => navigate(`/openings/learn/${o.id}?trap=${i}`)}>Watch the trap</button>
              </div>
            ))}
            <div className="row wrap">
              {trap ? <button className="btn primary" type="button" onClick={() => navigate(`/openings/learn/${o.id}`)}>Back to the main line</button> : <button className="btn primary" type="button" onClick={startPractice}>Practise it</button>}
              <SpeakButton onClick={() => voice.speak(`${o.name}. ${o.idea} Plans for White: ${o.plans.w.join(' ')} Plans for Black: ${o.plans.b.join(' ')}`, { force: true })} />
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}

// ====================================================================== page
export default function OpeningsPage() {
  return (
    <>
      <nav className="subnav" aria-label="Openings sections">
        <NavLink end to="/openings" className={({ isActive }) => `subnav-link${isActive ? ' active' : ''}`}>Explorer</NavLink>
        <NavLink to="/openings/learn" className={({ isActive }) => `subnav-link${isActive ? ' active' : ''}`}>Learn openings</NavLink>
      </nav>
      <Routes>
        <Route index element={<Explorer />} />
        <Route path="learn" element={<LearnList />} />
        <Route path="learn/:id" element={<OpeningStudy />} />
      </Routes>
    </>
  );
}
