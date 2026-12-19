
import { useMemo, useState } from 'react';
import { Link, Route, Routes, useParams } from 'react-router-dom';
import { checkSquareOf } from '../../app/helpers.js';
import { analyzeStrategy } from '../../core/strategy.js';
import { moveLabel } from '../../core/game.js';
import { STRATEGY, strategyById } from '../../data/strategy.js';
import { gameStore, setPly } from '../../state/game.js';
import { settingsStore } from '../../state/settings.js';
import { useStore } from '../../state/store.js';
import { BoardColumn } from '../components/BoardColumn.jsx';
import { Icon } from '../components/Icon.jsx';
import { BackLink, Bullets, SpeakButton } from '../components/Section.jsx';
import { voice } from '../services.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const names = { top: { name: 'Black', color: 'b' }, bottom: { name: 'White', color: 'w' } };

function StrategyList() {
  const g = useStore(gameStore);
  const [active, setActive] = useState(-1);
  const fen = g.game?.fens[g.ply] ?? START_FEN;
  const { phase, insights } = useMemo(() => analyzeStrategy(fen), [fen]);
  const last = g.game && g.ply > 0 ? g.game.moves[g.ply - 1] : null;
  const shown = insights.slice(0, 7);
  const notes = active >= 0 ? shown[active]?.squares ?? [] : [];
  const view = useMemo(() => ({ fen, highlight: last ? { from: last.from, to: last.to } : null, check: checkSquareOf(fen), notes }), [fen, last, notes]);
  const total = g.game?.moves.length ?? 0;
  const step = (n) => {
    setActive(-1);
    setPly(n);
  };
  return (
    <main className="layout">
      <BoardColumn top={names.top} bottom={names.bottom} orientation={g.orientation} view={view} animate={settingsStore.get().animate} label="Strategy board">
        <div className="controls" role="toolbar" aria-label="Position navigation">
          <button className="icon-btn" type="button" disabled={!g.game || g.ply === 0} onClick={() => step(0)} aria-label="First position"><Icon name="first" /></button>
          <button className="icon-btn" type="button" disabled={!g.game || g.ply === 0} onClick={() => step(g.ply - 1)} aria-label="Previous move"><Icon name="prev" /></button>
          <button className="icon-btn" type="button" disabled={!g.game || g.ply >= total} onClick={() => step(g.ply + 1)} aria-label="Next move"><Icon name="next" /></button>
          <button className="icon-btn" type="button" disabled={!g.game || g.ply >= total} onClick={() => step(total)} aria-label="Last position"><Icon name="last" /></button>
        </div>
        <div className="game-info">
          {g.game ? <><strong>{g.title || 'Loaded game'}</strong><span className="muted"> · step through it to see how the structure changes</span></> : <span className="muted">No game loaded - showing the starting position. <Link to="/review">Load a game</Link> to read its positions.</span>}
        </div>
      </BoardColumn>

      <aside className="side-col">
        <div className="panel learn" style={{ flex: 'none', maxHeight: 'none' }}>
          <section className="card">
            <h3 className="card-title">This position{last ? ` · after ${moveLabel(last)} ${last.san}` : ' · starting position'}</h3>
            <p className="muted small">Phase: {phase}. Click an insight to highlight it on the board.</p>
            {!shown.length ? <p className="muted small">A balanced position with no standout structural features.</p> : null}
            <div className="insights">
              {shown.map((ins, i) => (
                <button key={`${ins.kind}-${ins.side}-${i}`} className={`insight tone-${ins.tone}${i === active ? ' active' : ''}`} type="button" onClick={() => setActive(active === i ? -1 : i)}>
                  <b>{ins.title}</b>
                  <span>{ins.text}</span>
                </button>
              ))}
            </div>
          </section>
          <h3 className="section-title">Strategic concepts</h3>
          <div className="lesson-grid">
            {STRATEGY.map((c) => (
              <Link key={c.id} className="lesson-card" to={`/strategy/${c.id}`}>
                <span className="lc-icon">{c.icon}</span>
                <span className="lc-title">{c.title}</span>
                <span className="lc-blurb">{c.summary}</span>
              </Link>
            ))}
          </div>
        </div>
      </aside>
    </main>
  );
}

function StrategyDetail() {
  const { id } = useParams();
  const c = strategyById(id);
  const ex = c?.example;
  const fen = ex?.fen ?? START_FEN;
  const view = useMemo(() => ({ fen, check: checkSquareOf(fen), notes: ex?.marks ?? [], arrows: (ex?.arrows ?? []).map(([f, t]) => ({ from: f, to: t, color: '#e8a02b', opacity: 0.85, width: 15 })) }), [fen, ex]);
  const insight = useMemo(() => (ex ? analyzeStrategy(ex.fen).insights.slice(0, 3) : []), [ex]);
  if (!c) return <main className="page"><BackLink to="/strategy">All concepts</BackLink><p>That concept does not exist.</p></main>;
  return (
    <main className="layout">
      <BoardColumn top={names.top} bottom={names.bottom} view={view} animate={settingsStore.get().animate} label={`${c.title} example`} />
      <aside className="side-col">
        <section className="coach" data-tone="info">
          <div className="coach-head"><span className="coach-avatar"><Icon name="coach" /></span><div className="coach-who"><div className="coach-title">Coach</div><div className="coach-sub">Strategy lesson</div></div></div>
          <div className="coach-move"><span className="coach-san">{c.title}</span></div>
          <p className="coach-text">{ex ? `${ex.caption} ` : ''}{c.principle}</p>
        </section>
        <div className="panel learn" style={{ flex: 'none', maxHeight: 'none' }}>
          <BackLink to="/strategy">All concepts</BackLink>
          <div className="card">
            <h3 className="card-title">{c.icon} {c.title}</h3>
            <p className="lead">{c.summary}</p>
            <h4 className="sub-title">The principle</h4>
            <p>{c.principle}</p>
            <h4 className="sub-title">How to use it</h4>
            <Bullets items={c.howTo} />
            {insight.length ? (
              <>
                <h4 className="sub-title">What the engine sees in the example</h4>
                <div className="insights">{insight.map((ins, i) => <div key={i} className={`insight tone-${ins.tone}`}><b>{ins.title}</b><span>{ins.text}</span></div>)}</div>
              </>
            ) : null}
            <div className="row wrap">
              <SpeakButton onClick={() => voice.speak(`${c.title}. ${c.summary} ${c.principle} ${c.howTo.join(' ')}`, { force: true })} />
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}

export default function StrategyPage() {
  return (
    <Routes>
      <Route index element={<StrategyList />} />
      <Route path=":id" element={<StrategyDetail />} />
    </Routes>
  );
}

