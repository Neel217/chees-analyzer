import { useEffect, useRef, useState } from 'react';
import { clearSavedAnalyses, gameStore, startAnalysis } from '../../state/game.js';
import { engineStore } from '../../state/engine.js';
import { settingsStore, updateSettings } from '../../state/settings.js';
import { useStore } from '../../state/store.js';
import { toast } from '../../state/toast.js';
import { engineService, sound, voice } from '../services.js';
import { useVoice } from '../hooks/useVoice.js';

/** Analysis depth, board, engine, coach voice and sound settings. */
export function SettingsDialog({ open, onClose }) {
  const ref = useRef(null);
  const s = useStore(settingsStore);
  const eng = useStore(engineStore);
  const vc = useVoice();
  const [, bump] = useState(0);
  const initial = useRef({ preset: s.preset, forceSingle: s.forceSingle });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      initial.current = { preset: settingsStore.get().preset, forceSingle: settingsStore.get().forceSingle };
      voice.loadVoices();
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const handleClose = () => {
    const now = settingsStore.get();
    const engineChanged = now.forceSingle !== initial.current.forceSingle;
    if (engineChanged) {
      engineService.setForceSingle(now.forceSingle);
      engineStore.set({ state: 'idle', label: 'Engine: restarting…', threadsNote: '' });
    }
    if ((now.preset !== initial.current.preset || engineChanged) && gameStore.get().game) startAnalysis();
    onClose();
  };

  const info = eng.state === 'ready' ? `Running: ${eng.label}${eng.threadsNote ? `. Threads are not in use because ${eng.threadsNote}.` : ''}` : eng.label;

  return (
    <dialog id="settings" ref={ref} aria-labelledby="settings-title" onClose={handleClose}>
      <form method="dialog" className="dialog-body">
        <h2 id="settings-title">Settings</h2>

        <fieldset>
          <legend>Analysis depth</legend>
          {[['fast', 'Fast', 'depth 12 · a few seconds per game'], ['balanced', 'Balanced', 'depth 16 · recommended'], ['deep', 'Deep', 'depth 20 · slower, strongest']].map(([v, name, desc]) => (
            <label className="radio" key={v}><input type="radio" name="preset" value={v} checked={s.preset === v} onChange={() => updateSettings({ preset: v })} /> <span><b>{name}</b> · {desc}</span></label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Board</legend>
          <label className="field">Theme
            <select name="theme" value={s.theme} onChange={(e) => updateSettings({ theme: e.target.value })}>
              <option value="green">Green</option>
              <option value="brown">Brown</option>
              <option value="blue">Blue</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" name="arrows" checked={s.arrows} onChange={(e) => updateSettings({ arrows: e.target.checked })} /> Show engine best-move arrows</label>
          <label className="check"><input type="checkbox" name="animate" checked={s.animate} onChange={(e) => updateSettings({ animate: e.target.checked })} /> Animate pieces</label>
        </fieldset>

        <fieldset>
          <legend>Engine</legend>
          <p className="muted small" id="engine-info">{info}</p>
          <label className="check"><input type="checkbox" name="singleThread" checked={s.forceSingle} onChange={(e) => updateSettings({ forceSingle: e.target.checked })} /> Force the single-threaded engine (compatibility mode)</label>
          <p className="muted small">Multi-threaded Stockfish is used automatically when the page is cross-origin isolated and the browser lets workers start workers; otherwise the single-threaded WebAssembly build runs.</p>
        </fieldset>

        <fieldset>
          <legend>Coach</legend>
          <label className="check"><input type="checkbox" name="takeaways" checked={s.takeaways} onChange={(e) => updateSettings({ takeaways: e.target.checked })} /> Key takeaways &amp; game summary after each review</label>
          <label className="check"><input type="checkbox" name="lessons" checked={s.lessons} onChange={(e) => updateSettings({ lessons: e.target.checked })} /> Show the "Lesson" (why the move is good) under each comment</label>
          <label className="check"><input type="checkbox" name="voiceOn" disabled={!vc.supported} checked={vc.settings.enabled} onChange={(e) => voice.set({ enabled: e.target.checked })} /> Voice coach - read comments and lessons aloud</label>
          <label className="field stack">Voice
            <select name="voiceName" value={vc.settings.voiceURI} onChange={(e) => voice.set({ voiceURI: e.target.value })}>
              <option value="">Automatic (best English voice)</option>
              {vc.voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
            </select>
          </label>
          <label className="field">Speed <input type="range" name="voiceRate" min="0.7" max="1.4" step="0.05" value={vc.settings.rate} onChange={(e) => voice.set({ rate: Number(e.target.value) })} /></label>
          <label className="field">Explanations
            <select name="voiceMode" value={vc.settings.mode} onChange={(e) => voice.set({ mode: e.target.value })}>
              <option value="teach">Teaching (comment + lesson)</option>
              <option value="short">Short (comment only)</option>
            </select>
          </label>
          <p className="muted small" id="voice-info">{vc.supported ? `${vc.voices.length} voice${vc.voices.length === 1 ? '' : 's'} available in this browser.` : 'This browser has no speech synthesis, so the voice coach is unavailable.'}</p>
          <button type="button" className="btn" onClick={() => voice.speak('Nice move! Knight takes f seven is a fork. A fork attacks two pieces at once, so your opponent can only save one.', { force: true })}>Hear a sample</button>
        </fieldset>

        <fieldset>
          <legend>Sound</legend>
          <label className="check"><input type="checkbox" name="sound" checked={sound.enabled} onChange={(e) => { sound.setEnabled(e.target.checked); bump((n) => n + 1); }} /> Sound effects</label>
          <label className="field">Volume <input type="range" name="volume" min="0" max="1" step="0.05" value={sound.volume} onChange={(e) => { sound.setVolume(Number(e.target.value)); sound.play('capture'); bump((n) => n + 1); }} /></label>
          <button type="button" className="btn" onClick={() => { sound.unlock(); sound.play('capture'); setTimeout(() => sound.play('brilliant'), 350); }}>Play test sound</button>
        </fieldset>

        <fieldset>
          <legend>Data</legend>
          <button type="button" className="btn" onClick={() => { clearSavedAnalyses(); toast('Saved analyses cleared.'); }}>Clear saved analyses</button>
          <label className="check"><input type="checkbox" name="proxyOnly" checked={s.proxyOnly} onChange={(e) => updateSettings({ proxyOnly: e.target.checked })} /> Fetch games through this server instead of directly from chess.com / Lichess</label>
        </fieldset>

        <div className="dialog-actions">
          <button className="btn primary" value="close">Done</button>
        </div>
        <p className="muted small">Engine: Stockfish (GPL-3.0) running locally in your browser. Piece set: Cburnett (BSD). Opening names: Lichess chess-openings (CC0).</p>
      </form>
    </dialog>
  );
}
