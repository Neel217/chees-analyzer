import { useMemo } from 'react';
import { CLASS_META } from '../../core/classify.js';
import { pvPrefix, pvToSan } from '../../core/pv.js';
import { formatScore } from '../../core/winprob.js';
import { Badge, Icon } from './Icon.jsx';

function EngineLines({ position, analyzing }) {
  const lines = useMemo(() => {
    if (!position?.lines?.length) return [];
    return position.lines.slice(0, 3).map((line) => ({ score: formatScore(line), white: (line.mate ?? line.cp) > 0, san: pvToSan(position.fen, line.pv, 7) }));
  }, [position]);
  if (!position || !lines.length) {
    if (position?.terminal) return <div className="engine-lines"><div className="muted">{position.terminal === 'checkmate' ? 'Checkmate.' : 'Game drawn.'}</div></div>;
    return analyzing ? <div className="engine-lines"><div className="muted">Engine is thinking…</div></div> : null;
  }
  const prefix = pvPrefix(position.fen);
  return (
    <div className="engine-lines" aria-label="Engine lines">
      <div className="lines-title">Engine lines · depth {position.lines[0].depth}</div>
      {lines.map((l, i) => (
        <div className="engine-line" key={i}>
          <span className={`line-score ${l.white ? 'pos' : 'neg'}`}>{l.score}</span>
          <span className="line-moves">
            <span className="line-num">{prefix} </span>
            {l.san.join(' ')}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * The coach card. Two modes: a move review (pass `move`/`position`/`intro`) or a free message (pass `message`).
 * Optional features are enabled by passing their handlers.
 */
export function CoachCard({
  engineLabel = 'Stockfish',
  message = null,
  ply = 0,
  move = null,
  position = null,
  analyzing = false,
  intro = '',
  hasGame = false,
  canFollow = false,
  follow = null,
  showLesson = true,
  showingBest = false,
  quizOn = false,
  voiceOn = false,
  voiceSpeaking = false,
  voiceSupported = true,
  hideLines = false,
  onToggleBest,
  onFollowUp,
  onFollowStop,
  onFollowReplay,
  onPlayFrom,
  onExport,
  onQuizToggle,
  onVoiceToggle,
  onSpeak,
}) {
  const meta = move ? CLASS_META[move.cls] : null;
  const worse = move && move.bestUci && move.bestUci !== move.uci && move.bestSan;

  return (
    <section className="coach" id="coach" aria-label="Coach commentary" data-tone={message?.tone ?? undefined}>
      <div className="coach-head">
        <span className="coach-avatar"><Icon name="coach" /></span>
        <div className="coach-who">
          <div className="coach-title">Coach</div>
          <div className="coach-sub">{message?.engineLabel ?? engineLabel}</div>
        </div>
        {onVoiceToggle ? (
          <button className={`icon-btn voice-btn${voiceOn ? ' on' : ''}${voiceSpeaking ? ' speaking' : ''}`} type="button" aria-pressed={voiceOn} disabled={!voiceSupported} onClick={onVoiceToggle} aria-label="Toggle the voice coach" title={voiceSupported ? 'Voice coach on/off - reads the commentary and the lesson aloud' : 'Your browser has no speech synthesis'}>
            <Icon name={voiceOn ? 'voice' : 'voice-off'} />
          </button>
        ) : null}
        {onQuizToggle ? (
          <button className={`switch${quizOn ? ' on' : ''}`} type="button" role="switch" aria-checked={quizOn} title="Coach Quiz: hide the answer until you find the best move on critical turns" onClick={() => onQuizToggle(!quizOn)}>
            <span className="switch-knob" />
            <span className="switch-label">Quiz</span>
          </button>
        ) : null}
      </div>

      {message ? (
        <>
          <div className="coach-move">
            {message.cls ? <Badge cls={message.cls} size="lg" title={false} /> : null}
            {message.title ? <span className="coach-san">{message.title}</span> : null}
          </div>
          <p className="coach-text" aria-live="polite" aria-atomic="true">{message.text}</p>
          {message.children}
          <div className="coach-actions">
            {(message.actions ?? []).map((a) => (
              <button key={a.label} className={`chip${a.primary ? ' on' : ''}`} type="button" disabled={a.disabled} onClick={a.onClick}>
                {a.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {move ? (
            <div className="coach-move">
              <Badge cls={move.cls} size="lg" title={false} />
              <span className="coach-san">{Math.ceil(move.ply / 2)}{move.color === 'w' ? '.' : '...'} {move.san}</span>
              <span className={`coach-class cls-text-${move.cls}`}>{meta.label}</span>
            </div>
          ) : null}
          {/* `coach_comment` - the conversational explanation produced by core/coach.js */}
          <p className="coach-text" aria-live="polite" aria-atomic="true">
            {move ? move.coach_comment : analyzing && ply > 0 ? 'Coach is still looking at this move…' : intro}
          </p>
          {move && showLesson && move.lesson ? (
            <div className="coach-lesson">
              <div className="lesson-title"><Icon name="bulb" /><b> Lesson: {move.lesson.title}</b></div>
              <p>{move.lesson.text}</p>
            </div>
          ) : null}
          {worse ? (
            <div className="coach-actions">
              <button className={`chip${showingBest ? ' on' : ''}`} type="button" aria-pressed={showingBest} onClick={() => onToggleBest?.(!showingBest)}>
                <Icon name="eye" /> Best was {move.bestSan} ({move.bestScoreText}) - {showingBest ? 'back to the game' : 'show on board'}
              </button>
            </div>
          ) : null}
          {follow ? (
            <div className="followbar">
              <div className="follow-title">{follow.title}</div>
              <div className="follow-moves">
                <span className="line-num">{follow.prefix}</span>
                {follow.san.map((s, i) => (
                  <span key={i} className={`fm${i < follow.index ? ' shown' : ''}${i === follow.index - 1 ? ' current' : ''}`}>{s}</span>
                ))}
              </div>
              <div className="follow-actions">
                {follow.done ? <button className="chip" type="button" onClick={onFollowReplay}>Replay</button> : null}
                <button className="chip on" type="button" onClick={onFollowStop}>Back to the game</button>
              </div>
            </div>
          ) : null}
          {hasGame ? (
            <div className="coach-tools">
              <button className="tool primary" type="button" disabled={!canFollow} onClick={follow ? onFollowStop : onFollowUp} title="Animate the engine line from this position (the refutation after a mistake, or the expected continuation)">
                <Icon name={follow ? 'stop' : 'follow'} /><span>{follow ? 'Stop follow-up' : 'Show Follow-Up'}</span>
              </button>
              <button className="tool" type="button" onClick={onSpeak} title="Hear the coach explain this move and the lesson behind it">
                <Icon name="voice" /><span>Explain aloud</span>
              </button>
              <button className="tool" type="button" onClick={onPlayFrom} title="Finish this position against a Stockfish bot">
                <Icon name="bot" /><span>Play on vs bot</span>
              </button>
              <button className="tool" type="button" onClick={onExport} title="Download a JSON summary of the critical moments for external coaching">
                <Icon name="download" /><span>Coach packet</span>
              </button>
            </div>
          ) : null}
          {!hideLines ? <EngineLines position={position} analyzing={analyzing} /> : null}
        </>
      )}
    </section>
  );
}
