import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import '../styles.css';
import { gameStore, loadGame } from '../state/game.js';
import { settingsStore, updateSettings } from '../state/settings.js';
import App from './App.jsx';
import { trainingStore } from './services.js';

createRoot(document.getElementById('root')).render(
  <HashRouter>
    <App />
  </HashRouter>,
);

// Handy for debugging / automated browser checks.
window.__chessCoach = { gameStore, settingsStore, updateSettings, trainingStore, loadGame };
