import { CLASS_META, CLASS_ORDER } from '../../core/classify.js';
import { PHASES, PHASE_LABEL } from '../../core/patterns.js';
import { Badge, Icon } from './Icon.jsx';

function SideSelector({ override, effective, onChange }) {
  const btn = (value, label) => (
    <button key={String(value)} className={`seg${override === value ? ' active' : ''}`} type="button" role="radio" aria-checked={override === value} onClick={() => onChange(value)}>
      {label}
    </button>
  );
  const auto = override == null && effective ? `Auto (${effective === 'w' ? 'White' : 'Black'})` : 'Auto';
  return (
    <div className="who-row">
      <span className="who-label">I played as</span>
      <div className="segmented three" role="radiogroup" aria-label="Which side did you play?">
        {btn(null, auto)}
        {btn('w', 'White')}
        {btn('b', 'Black')}
      </div>
    </div>
  );
}

function Takeaways({ t, on, onToggle, onSelect, onNavigate, onSpeak }) {
  return (
    <div className="takeaways-wrap">
      <button className={`switch wide${on ? ' on' : ''}`} type="button" role="switch" aria-checked={on} onClick={() => onToggle(!on)}>
        <span className="switch-knob" />
        <span className="switch-label">Key takeaways &amp; game summary</span>
      </button>
      {on && !t ? <p className="muted small">The summary is written as soon as the analysis finishes.</p> : null}
      {on && t ? (
        <section className="takeaways card">
          <div className="tk-head">
            <h3 className="card-title">Game summary</h3>
            <button className="btn small" type="button" onClick={onSpeak} title="Hear the summary read aloud"><Icon name="voice" /> Read aloud</button>
          </div>
          <p className="tk-headline">{t.headline}</p>
          {t.story.slice(1).map((line, i) => <p className="tk-story" key={i}>{line}</p>)}
          <div className="tk-list">
            {t.takeaways.map((k, i) => (
              <div className={`tk tk-${k.kind}`} key={i}>
                <div className="tk-title">
                  <b>{k.title}</b>
                  {k.ply ? <button className="link" type="button" onClick={() => onSelect(k.ply)}>go to move {Math.ceil(k.ply / 2)}</button> : null}
                </div>
                <p>{k.text}</p>
                {k.link ? <button className="link" type="button" onClick={() => onNavigate(k.link)}>→ {k.link.label}</button> : null}
              </div>
            ))}
          </div>
          {t.nextSteps.length ? (
            <>
              <h4 className="sub-title">Next steps</h4>
              <div className="row wrap">
                {t.nextSteps.map((s) => <button key={s.label} className="chip" type="button" onClick={() => onNavigate(s)}>{s.label}</button>)}
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** The "Review" panel: accuracy, estimated Elo, phases, classification counts, takeaways and key moments. */
export function Summary({ game, summary, analyzed, total, userColor, override, saved, canTrain, takeawaysOn, takeaways, onSelect, onUserColor, onCollect, onToggleTakeaways, onSpeakSummary, onNavigate }) {
  if (!game) return <div className="summary"><p className="muted pad">Game review appears here once a game is loaded.</p></div>;
  const names = { w: game.headers.White || 'White', b: game.headers.Black || 'Black' };
  const moments = summary ? [...summary.highlights, ...summary.swings].sort((a, b) => a.ply - b.ply) : [];
  return (
    <div className="summary">
      <SideSelector override={override} effective={userColor} onChange={onUserColor} />
      {summary || takeawaysOn ? <Takeaways t={takeaways} on={takeawaysOn} onToggle={onToggleTakeaways} onSelect={onSelect} onNavigate={onNavigate} onSpeak={onSpeakSummary} /> : null}
      {!summary || analyzed < total ? <p className="muted pad">Analysing… {analyzed}/{total} positions. The review fills in as the engine works.</p> : null}
      {summary ? (
        <>
          <div className="acc-row">
            {['w', 'b'].map((c) => {
              const s = summary.sides[c];
              return (
                <div key={c} className={`acc-card ${c === 'w' ? 'white' : 'black'}${userColor === c ? ' me' : ''}`}>
                  <div className="acc-value">{s.accuracy == null ? '–' : s.accuracy.toFixed(1)}</div>
                  <div className="acc-label">Accuracy</div>
                  <div className="acc-elo" title="Rough estimate from your average centipawn loss against Stockfish">{s.estimatedElo ? `≈ ${s.estimatedElo} Elo` : 'Elo –'}</div>
                  <div className="acc-name">{names[c]}</div>
                </div>
              );
            })}
          </div>
          <div className="phase-grid" role="table" aria-label="Accuracy by phase">
            <div className="phase-row head" role="row"><span />{PHASES.map((p) => <span key={p} role="columnheader">{PHASE_LABEL[p]}</span>)}</div>
            {['w', 'b'].map((c) => (
              <div className="phase-row" role="row" key={c}>
                <span className="phase-name">{c === 'w' ? 'White' : 'Black'}</span>
                {PHASES.map((p) => {
                  const a = summary.sides[c].phases[p].accuracy;
                  return <span key={p} role="cell" className={a == null ? 'muted' : a >= 85 ? 'pos' : a < 65 ? 'neg' : ''}>{a == null ? '–' : `${Math.round(a)}%`}</span>;
                })}
              </div>
            ))}
          </div>
          <div className="cls-table" role="table" aria-label="Move classifications">
            {CLASS_ORDER.map((key) => (
              <div className="cls-row" role="row" key={key}>
                <span className="cls-count" role="cell">{summary.sides.w.counts[key]}</span>
                <span className="cls-name" role="cell"><Badge cls={key} size="xs" title={false} /> {CLASS_META[key].label}</span>
                <span className="cls-count" role="cell">{summary.sides.b.counts[key]}</span>
              </div>
            ))}
          </div>
          {userColor && canTrain ? (
            <div className="collect">
              <span className="small muted">{saved ? `Saved ${saved.puzzles} new position${saved.puzzles === 1 ? '' : 's'} to your trainer.` : 'Add your mistakes to the trainer.'}</span>
              <button className="btn small" type="button" onClick={onCollect}>Save my mistakes</button>
            </div>
          ) : null}
          {moments.length ? (
            <>
              <h3 className="section-title">Key moments</h3>
              <div className="moments">
                {moments.map((m) => (
                  <button key={m.ply} className="moment" type="button" onClick={() => onSelect(m.ply)}>
                    <Badge cls={m.cls} size="xs" title={false} />
                    <span className="moment-text">{Math.ceil(m.ply / 2)}{m.color === 'w' ? '.' : '...'} {m.san}</span>
                    <span className="moment-cls">{CLASS_META[m.cls].label}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
