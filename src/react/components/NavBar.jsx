import { NavLink } from 'react-router-dom';
import { DEPTH_PRESETS } from '../../core/analyze.js';
import { engineStore } from '../../state/engine.js';
import { gameStore } from '../../state/game.js';
import { settingsStore } from '../../state/settings.js';
import { useStore } from '../../state/store.js';
import { sound } from '../services.js';
import { useState } from 'react';
import { Icon } from './Icon.jsx';

export const PAGES = [
  { to: '/review', label: 'Review', icon: 'board' },
  { to: '/openings', label: 'Openings', icon: 'book' },
  { to: '/tactics', label: 'Tactics', icon: 'bolt' },
  { to: '/strategy', label: 'Strategy', icon: 'compass' },
  { to: '/training', label: 'Training', icon: 'target' },
  { to: '/play', label: 'Play', icon: 'bot' },
];

/** Top bar: brand, page links, engine status, sound and settings. */
export function NavBar({ onSettings }) {
  const eng = useStore(engineStore);
  const g = useStore(gameStore);
  const settings = useStore(settingsStore);
  const [soundOn, setSoundOn] = useState(sound.enabled);

  let text = eng.label;
  if (g.status === 'running') text = `Analysing ${g.analyzed}/${g.game?.fens.length ?? 0}`;
  else if (g.status === 'done') text = `Analysis complete · depth ${DEPTH_PRESETS[settings.preset].depth}`;

  return (
    <header className="topbar">
      <div className="brand">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="28" height="28" />
        <span>Chess&nbsp;Coach</span>
      </div>
      <nav className="nav" aria-label="Pages">
        {PAGES.map((p) => (
          <NavLink key={p.to} to={p.to} aria-label={p.label} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            <Icon name={p.icon} />
            <span className="nav-label">{p.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="topbar-actions">
        <span id="engine-status" className={`engine-status ${eng.state}`} role="status" aria-live="polite" title={eng.label}>{text}</span>
        <button id="btn-sound" className="icon-btn" type="button" aria-pressed={soundOn} title="Sound on/off (M)" aria-label="Toggle sound" onClick={() => { sound.setEnabled(!sound.enabled); setSoundOn(sound.enabled); if (sound.enabled) sound.play('move'); }}>
          <Icon name={soundOn ? 'sound' : 'muted'} />
        </button>
        <button id="btn-settings" className="icon-btn" type="button" title="Settings" aria-label="Open settings" onClick={onSettings}>
          <Icon name="gear" />
        </button>
      </div>
    </header>
  );
}
