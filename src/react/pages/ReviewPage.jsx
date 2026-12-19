import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { animationFor, checkSquareOf, downloadJson, safeFileName } from '../../app/helpers.js';
import { DEPTH_PRESETS } from '../../core/analyze.js';
import { CLASS_META } from '../../core/classify.js';
import { describeResult, moveLabel } from '../../core/game.js';
import { materialDiff } from '../../core/tactics.js';
import { buildPacket, flipBoard, gameStore, loadGame, recordGame, setOverride, setPly, userColor as getUserColor } from '../../state/game.js';
import { settingsStore, updateSettings } from '../../state/settings.js';
import { useStore } from '../../state/store.js';
import { toast } from '../../state/toast.js';
import { Board } from '../components/Board.jsx';
import { Chart } from '../components/Chart.jsx';
import { CoachCard } from '../components/CoachCard.jsx';
import { EvalBar } from '../components/EvalBar.jsx';
import { Icon } from '../components/Icon.jsx';
import { Importer } from '../components/Importer.jsx';
import { MoveList } from '../components/MoveList.jsx';
import { PlayerBar } from '../components/PlayerBar.jsx';
import { Summary } from '../components/Summary.jsx';
import { useFollowUp } from '../hooks/useFollowUp.js';
import { useQuiz } from '../hooks/useQuiz.js';
import { useSpeakMessage, useVoice } from '../hooks/useVoice.js';
import { sound, voice } from '../services.js';
import { VoiceCoach } from '../../ui/voice.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BAD = new Set(['inaccuracy', 'mistake', 'blunder', 'missed']);
const ARROW_STYLES = [
  { color: '#81b64c', opacity: 0.88, width: 17 },
  { color: '#5b8bb2', opacity: 0.5, width: 12 },
  { color: '#5b8bb2', opacity: 0.32, width: 9 },
];

/** The game review: board, evaluation, graph, coach, quiz, follow-up, takeaways - for the game you loaded. */
export default function ReviewPage() {
  const g = useStore(gameStore);
  const settings = useStore(settingsStore);
  const vc = useVoice();
  const navigate = useNavigate();
  const [tab, setTab] = useState(() => (gameStore.get().game ? 'moves' : 'games'));
  const [compare, setCompare] = useState(false);
  const [playing, setPlaying] = useState(false);
  const dir = useRef(0);

  const { game, ply, moves, positions } = g;
  const total = game?.moves.length ?? 0;
  const color = getUserColor(g);
  const fenAt = (p) => game?.fens[p] ?? START_FEN;
  const fen = fenAt(ply);
  const mv = game && ply > 0 ? game.moves[ply - 1] : null;
  const a = ply > 0 ? moves[ply - 1] : null;
  const pos = positions[ply];

  // ---- navigation (sound + voice live here so they only fire on user navigation)
  const go = useCallback(
    (target, { silent = false } = {}) => {
      const s = gameStore.get();
      if (!s.game) return;
      const p = Math.min(s.game.moves.length, Math.max(0, target));
      dir.current = p === s.ply + 1 ? 1 : p === s.ply - 1 ? -1 : 0;
      voice.stop();
      setCompare(false);
      setPly(p);
      if (silent) return;
      const m = s.moves[p - 1];
      const played = s.game.moves[p - 1];
      if (dir.current === 1 && played) sound.playMove(played, m?.cls);
      else if (p > 0) sound.playMove(played, null, { quiet: true });
      else sound.play('move', { quiet: true });
    },
    [],
  );

  const quiz = useQuiz({ enabled: settings.quiz, game, moves, positions, ply, userColor: color, onContinue: () => go(gameStore.get().ply + 1) });
  const follow = useFollowUp({ fen, pv: pos?.lines?.[0]?.pv, title: a && BAD.has(a.cls) ? `What happens after ${a.san}` : 'Engine continuation', startHighlight: mv ? { from: mv.from, to: mv.to } : null });
  useSpeakMessage(quiz.message);

  // speak the move after navigation (not when a quiz question is about to hide the answer)
  const speakMove = useCallback(
    (p, force = false) => {
      const s = gameStore.get();
      const m = s.moves[p - 1];
      if (!m || (!force && (!voice.enabled || quiz.willPrompt(p)))) return;
      voice.speak(VoiceCoach.moveSpeech(m, force ? 'teach' : voice.settings.mode), { force });
    },
    [quiz],
  );
  const goSpeaking = useCallback(
    (target, opts) => {
      go(target, opts);
      if (!opts?.silent) speakMove(Math.min(gameStore.get().game?.moves.length ?? 0, Math.max(0, target)));
    },
    [go, speakMove],
  );

  // stop the follow-up whenever the position changes
  useEffect(() => follow.stop(), [ply]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- autoplay (waits for the voice coach to finish talking)
  useEffect(() => {
    if (!playing) return undefined;
    if (ply >= total || quiz.prompting) {
      setPlaying(false);
      return undefined;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      if (voice.enabled) await voice.whenIdle();
      if (!cancelled) goSpeaking(gameStore.get().ply + 1);
    }, voice.enabled ? 700 : 1200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [playing, ply, total, quiz.prompting, goSpeaking]);
  useEffect(() => setPlaying(false), [game]);

  // ---- keyboard
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const s = gameStore.get();
      const n = s.game?.moves.length ?? 0;
      const keys = { ArrowLeft: () => goSpeaking(s.ply - 1), ArrowRight: () => goSpeaking(s.ply + 1), ArrowUp: () => goSpeaking(0), Home: () => goSpeaking(0), ArrowDown: () => goSpeaking(n), End: () => goSpeaking(n) };
      if (e.key in keys) {
        setPlaying(false);
        keys[e.key]();
      } else if (e.key === 'f' || e.key === 'F') flipBoard();
      else if (e.key === ' ' && e.target.tagName !== 'BUTTON' && s.game) setPlaying((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goSpeaking]);

  // ---- the board
  const boardView = useMemo(() => {
    if (follow.view) return follow.view;
    if (compare && a && game) {
      const before = game.moves[ply - 1];
      const arrows = [];
      if (a.bestUci) arrows.push({ from: a.bestUci.slice(0, 2), to: a.bestUci.slice(2, 4), color: '#81b64c', opacity: 0.92 });
      arrows.push({ from: before.from, to: before.to, color: CLASS_META[a.cls].color, opacity: 0.6, width: 12 });
      return { fen: game.fens[ply - 1], check: checkSquareOf(game.fens[ply - 1]), arrows };
    }
    const quizzing = quiz.prompting;
    const anim = !quizzing && dir.current === 1 && mv ? animationFor(mv, false) : !quizzing && dir.current === -1 && game?.moves[ply] ? animationFor(game.moves[ply], true) : null;
    const arrows = [];
    if (!quizzing) {
      if (settings.arrows && pos?.lines?.length) {
        pos.lines.slice(0, 3).forEach((line, i) => {
          const u = line.pv?.[0];
          if (u) arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), ...ARROW_STYLES[i] });
        });
        arrows.reverse(); // the best arrow is drawn last so it sits on top
      }
      if (quiz.reveal?.idx === ply) arrows.push({ from: quiz.reveal.uci.slice(0, 2), to: quiz.reveal.uci.slice(2, 4), color: '#1baca6', opacity: 0.9, width: 18 });
    }
    return {
      fen,
      anim,
      highlight: mv && !quizzing ? { from: mv.from, to: mv.to } : null,
      check: checkSquareOf(fen),
      arrows,
      badge: !quizzing && a && mv ? { square: mv.to, cls: a.cls } : null,
      hint: quiz.hintSquare,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow.view, compare, game, ply, fen, pos, a, mv, settings.arrows, quiz.prompting, quiz.reveal, quiz.hintSquare, quiz.message]);

  // ---- player bars
  const info = useMemo(() => {
    const h = game?.headers ?? {};
    const elo = (v) => (v && v !== '?' ? v : '');
    const diff = materialDiff(new Chess(fen), 'w');
    return {
      w: { name: h.White || 'White', rating: elo(h.WhiteElo), color: 'w', adv: Math.max(0, diff) },
      b: { name: h.Black || 'Black', rating: elo(h.BlackElo), color: 'b', adv: Math.max(0, -diff) },
    };
  }, [game, fen]);
  const bottom = g.orientation === 'white' ? 'w' : 'b';
  const top = bottom === 'w' ? 'b' : 'w';

  // ---- game info line
  const opening = useMemo(() => {
    for (let i = Math.min(ply, moves.length) - 1; i >= 0; i--) if (moves[i]?.opening) return moves[i].opening;
    return g.summary?.opening && ply >= total ? g.summary.opening : null;
  }, [ply, moves, g.summary, total]);
  const h = game?.headers ?? {};

  // ---- coach intro
  let intro;
  if (!game) intro = 'Welcome! Pick a famous game on the right, or fetch your own games from chess.com or Lichess. I will grade every move and explain what happened.';
  else if (g.status === 'error') intro = `Analysis problem: ${g.error}`;
  else if (g.status === 'running') intro = `Stockfish is reviewing the game (${g.analyzed}/${game.fens.length}). Step through the moves with ← → - comments appear as soon as each move is analysed.`;
  else if (g.takeaways && settings.takeaways && !settings.quiz) intro = `${g.takeaways.headline} Open the Review tab for the key takeaways, or press → to walk through the game.`;
  else intro = settings.quiz ? 'Quiz mode is on: I will stop on the critical turns and ask you to find the best move. Press → to start.' : 'Analysis is ready. Press → (or the next button) to step through the game. Tip: use F to flip the board and Space to autoplay.';

  // ---- actions
  const navigateLink = (link) => {
    if (link.quiz) {
      go(0, { silent: true });
      updateSettings({ quiz: true });
      toast('Quiz mode is on - press → to play through the critical moments.');
    } else if (link.tab === 'tactics') navigate(link.id ? `/tactics/${link.id}` : '/tactics');
    else if (link.tab === 'strategy') navigate(link.id ? `/strategy/${link.id}` : '/strategy');
    else if (link.tab === 'openings') navigate('/openings/learn');
    else if (link.tab === 'train') navigate('/training');
  };
  const exportPacket = () => {
    const packet = buildPacket();
    if (!packet) return toast('Wait for the analysis to finish, then export the coach packet.');
    downloadJson(`coach-packet-${safeFileName(g.title || `${h.White}-vs-${h.Black}`)}.json`, packet);
    toast(`Coach packet downloaded (${packet.criticalMoments.length} critical moments).`);
  };
  const playFromHere = () => {
    if (new Chess(fen).isGameOver()) return toast('That position is already over - pick an earlier move.');
    navigate('/play', { state: { fen, label: mv ? `the position after ${moveLabel(mv)} ${mv.san}` : 'the starting position' } });
  };
  const onLoad = async (payload) => {
    setTab('moves');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await loadGame(payload);
  };
  const toggleVoice = () => {
    voice.set({ enabled: !voice.settings.enabled });
    if (voice.settings.enabled) speakMove(gameStore.get().ply);
    else voice.stop();
  };
  const analysed = Boolean(positions[ply]);
  const review = Boolean(game);

  return (
    <main className="layout">
      <section className="board-col" aria-label="Board and evaluation">
        <div className="board-sticky">
        <PlayerBar {...info[top]} />
        <div className="board-wrap">
          <EvalBar winWhite={pos?.winWhite ?? 50} score={pos?.scoreWhite ?? null} pending={!analysed || quiz.prompting} orientation={g.orientation} />
          <Board view={boardView} orientation={g.orientation} input={quiz.input} animate={settings.animate} label={game ? `Board after ${ply === 0 ? 'the start' : `move ${ply}: ${mv.san}`}` : 'Chess board'} />
        </div>
        <PlayerBar {...info[bottom]} />

        <div className="controls" role="toolbar" aria-label="Move navigation">
          <button className="icon-btn" type="button" disabled={!review || ply === 0} onClick={() => { setPlaying(false); goSpeaking(0); }} title="First position (Home)" aria-label="First position"><Icon name="first" /></button>
          <button className="icon-btn" type="button" disabled={!review || ply === 0} onClick={() => { setPlaying(false); goSpeaking(ply - 1); }} title="Previous move (←)" aria-label="Previous move"><Icon name="prev" /></button>
          <button className="icon-btn play" type="button" disabled={!review} onClick={() => setPlaying((p) => !p)} aria-pressed={playing} title="Autoplay (Space)" aria-label="Autoplay"><Icon name={playing ? 'pause' : 'play'} /></button>
          <button className="icon-btn" type="button" disabled={!review || ply >= total} onClick={() => { setPlaying(false); goSpeaking(ply + 1); }} title="Next move (→)" aria-label="Next move"><Icon name="next" /></button>
          <button className="icon-btn" type="button" disabled={!review || ply >= total} onClick={() => { setPlaying(false); goSpeaking(total); }} title="Last position (End)" aria-label="Last position"><Icon name="last" /></button>
          <span className="spacer" />
          <button className="icon-btn" type="button" onClick={flipBoard} title="Flip board (F)" aria-label="Flip board"><Icon name="flip" /></button>
        </div>
        </div>

        <div className="game-info">
          {game ? (
            <>
              <strong>{g.title || `${h.White ?? 'White'} vs ${h.Black ?? 'Black'}`}</strong>
              <span className="muted"> · {[describeResult(game.result), h.Date && !h.Date.includes('?') ? h.Date.replaceAll('.', '-') : null].filter(Boolean).join(' · ')}</span>
              {opening ? <div className="opening">{opening.eco} · {opening.name} {moves[ply - 1]?.leftBook ? <span className="tag book-exit">left book</span> : null}</div> : null}
            </>
          ) : (
            <span className="muted">No game loaded</span>
          )}
        </div>

        <div className="chart-wrap">
          <div className="progress" hidden={g.status !== 'running'} style={{ '--p': `${(g.analyzed / Math.max(1, game?.fens.length ?? 1)) * 100}%` }}><div className="progress-bar" /></div>
          <Chart positions={positions} moves={moves} current={ply} total={game ? game.fens.length : 0} onSelect={(p) => goSpeaking(p, { silent: false })} />
        </div>
      </section>

      <aside className="side-col" aria-label="Coach and game details">
        <CoachCard
          engineLabel={game ? `Stockfish · depth ${DEPTH_PRESETS[settings.preset].depth}` : 'Stockfish'}
          message={quiz.message}
          ply={ply}
          move={ply > 0 ? a : null}
          position={pos}
          analyzing={g.status === 'running'}
          intro={intro}
          hasGame={review}
          canFollow={Boolean(pos?.lines?.length)}
          follow={follow.coachFollow}
          showLesson={settings.lessons}
          showingBest={compare}
          quizOn={settings.quiz}
          voiceOn={vc.settings.enabled}
          voiceSupported={vc.supported}
          voiceSpeaking={vc.speaking}
          onToggleBest={(on) => { follow.stop(); setCompare(on); }}
          onFollowUp={() => { if (!follow.start()) toast('The engine has not analysed this position yet.'); }}
          onFollowStop={follow.stop}
          onFollowReplay={follow.replay}
          onPlayFrom={playFromHere}
          onExport={exportPacket}
          onQuizToggle={(on) => updateSettings({ quiz: on })}
          onVoiceToggle={toggleVoice}
          onSpeak={() => speakMove(ply, true)}
        />

        <div className="tabs" role="tablist" aria-label="Panels">
          {[['moves', 'Moves'], ['review', 'Review'], ['games', 'Games']].map(([id, label]) => (
            <button key={id} className={`tab${tab === id ? ' active' : ''}`} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <div className="tab-panels">
          <div className="panel" role="tabpanel">
            {tab === 'moves' ? <MoveList game={game} moves={moves} current={ply} onSelect={(p) => { setPlaying(false); goSpeaking(p); }} /> : null}
            {tab === 'review' ? (
              <Summary
                game={game}
                summary={g.status === 'done' ? g.summary : null}
                analyzed={g.analyzed}
                total={game?.fens.length ?? 0}
                userColor={color}
                override={g.override}
                saved={g.saved}
                canTrain={g.status === 'done' && g.source !== 'famous'}
                takeawaysOn={settings.takeaways}
                takeaways={g.takeaways}
                onSelect={(p) => { setTab('moves'); goSpeaking(p); }}
                onUserColor={setOverride}
                onCollect={() => recordGame({ announce: true })}
                onToggleTakeaways={(on) => updateSettings({ takeaways: on })}
                onSpeakSummary={() => g.takeaways && voice.speak(`${g.takeaways.headline} ${g.takeaways.takeaways.map((k) => `${k.title}. ${k.text}`).join(' ')}`, { force: true })}
                onNavigate={navigateLink}
              />
            ) : null}
            {tab === 'games' ? <Importer onLoad={onLoad} /> : null}
          </div>
        </div>
      </aside>
    </main>
  );
}

