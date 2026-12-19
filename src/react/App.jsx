import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { applySettingsToDocument } from '../state/settings.js';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { NavBar, PAGES } from './components/NavBar.jsx';
import { SettingsDialog } from './components/SettingsDialog.jsx';
import { Toast } from './components/Toast.jsx';
import { engineService, sound } from './services.js';
import ReviewPage from './pages/ReviewPage.jsx';

const OpeningsPage = lazy(() => import('./pages/OpeningsPage.jsx'));
const TacticsPage = lazy(() => import('./pages/TacticsPage.jsx'));
const StrategyPage = lazy(() => import('./pages/StrategyPage.jsx'));
const TrainingPage = lazy(() => import('./pages/TrainingPage.jsx'));
const PlayPage = lazy(() => import('./pages/PlayPage.jsx'));

function NotFound() {
  return (
    <main className="page">
      <h1 className="page-title">Page not found</h1>
      <p>That page does not exist. Try one of these:</p>
      <ul className="bullets">{PAGES.map((p) => <li key={p.to}><Link className="link" to={p.to}>{p.label}</Link></li>)}</ul>
    </main>
  );
}

/** App shell: top navigation, the hash-routed pages, the settings dialog and the toast. */
export default function App({ warmup = true }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    applySettingsToDocument();
    // Browsers only allow audio after a user gesture.
    const unlock = () => {
      sound.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // Warm up the engine in the background so the first analysis starts instantly.
    const t = warmup ? setTimeout(() => engineService.ready().catch(() => {}), 400) : null;
    const onKey = (e) => {
      if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) document.getElementById('btn-sound')?.click();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [warmup]);

  useEffect(() => {
    const page = PAGES.find((p) => location.pathname.startsWith(p.to));
    document.title = `${page ? `${page.label} · ` : ''}Chess Coach`;
    window.scrollTo?.(0, 0);
  }, [location.pathname]);

  return (
    <>
      <NavBar onSettings={() => setSettingsOpen(true)} />
      <ErrorBoundary key={location.pathname.split('/')[1] ?? ''}>
      <Suspense fallback={<main className="page"><p className="muted">Loading…</p></main>}>
        <Routes>
          <Route path="/" element={<Navigate to="/review" replace />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/openings/*" element={<OpeningsPage />} />
          <Route path="/tactics/*" element={<TacticsPage />} />
          <Route path="/strategy/*" element={<StrategyPage />} />
          <Route path="/training/*" element={<TrainingPage />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Toast />
    </>
  );
}
