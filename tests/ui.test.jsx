// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HashRouter, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FAMOUS_GAMES } from '../src/data/famous.js';
import { parseGame } from '../src/core/game.js';
import { gameStore } from '../src/state/game.js';
import App from '../src/react/App.jsx';
import { CoachCard } from '../src/react/components/CoachCard.jsx';
import { MoveList } from '../src/react/components/MoveList.jsx';
import { PAGES } from '../src/react/components/NavBar.jsx';
import { ICONS } from '../src/ui/icons.js';

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  window.location.hash = '';
  gameStore.set({ game: null, moves: [], positions: [], summary: null, ply: 0, status: 'idle', takeaways: null });
});

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App warmup={false} />
    </MemoryRouter>,
  );

describe('multipage routing', () => {
  it('redirects / to the review page and shows the six page links', async () => {
    renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Pages' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Review', 'Openings', 'Tactics', 'Strategy', 'Training', 'Play']);
    expect(screen.getByLabelText('Move navigation')).toBeTruthy();
    expect(document.title).toBe('Review · Chess Coach');
  });

  it.each([
    ['/openings', 'Explorer'],
    ['/openings/learn', 'Learn openings'],
    ['/tactics', 'Tactics'],
    ['/strategy', 'Strategic concepts'],
    ['/training', 'Retry my mistakes'],
    ['/play', 'Play against Stockfish'],
  ])('%s renders its own page', async (path, text) => {
    renderAt(path);
    expect((await screen.findAllByText(text, { exact: false })).length).toBeGreaterThan(0);
  });

  it('keeps each feature on its own page (no tabs for them inside the review page)', () => {
    renderAt('/review');
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(expect.arrayContaining(['Moves', 'Review', 'Games']));
    for (const gone of ['Openings', 'Tactics', 'Strategy', 'Train', 'Play']) expect(tabs).not.toContain(gone);
  });

  it('shows a friendly page for unknown routes', async () => {
    renderAt('/does-not-exist');
    expect(await screen.findByText('Page not found')).toBeTruthy();
  });

  it('opens individual lessons by id', async () => {
    renderAt('/tactics/back-rank');
    expect(await screen.findByText(/Back-rank mate/, { selector: 'h3' })).toBeTruthy();
    cleanup();
    renderAt('/openings/learn/italian');
    expect(await screen.findByText(/Italian Game/, { selector: 'h3' })).toBeTruthy();
    cleanup();
    renderAt('/strategy/isolated');
    expect(await screen.findByText(/Isolated pawns/, { selector: 'h3' })).toBeTruthy();
  });
});

describe('hash router', () => {
  it('reads the route from the URL hash and updates the hash when you navigate', async () => {
    window.location.hash = '#/tactics';
    render(
      <HashRouter>
        <App warmup={false} />
      </HashRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Tactics' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Training' }));
    await waitFor(() => expect(window.location.hash).toBe('#/training'));
    expect(await screen.findByText('Retry my mistakes')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Play' }));
    await waitFor(() => expect(window.location.hash).toBe('#/play'));
  });
});

describe('review page', () => {
  it('shows the loaded game on the review page and keeps it when you change pages', async () => {
    const game = parseGame(FAMOUS_GAMES.find((g) => g.id === 'opera-game').pgn);
    act(() => gameStore.set({ game, gameId: 'g', title: 'Opera Game', ply: 0 }));
    window.location.hash = '#/review';
    render(
      <HashRouter>
        <App warmup={false} />
      </HashRouter>,
    );
    expect(screen.getByText('Opera Game')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Moves' }));
    fireEvent.click(screen.getByLabelText('Next move'));
    await waitFor(() => expect(gameStore.get().ply).toBe(1));
    fireEvent.click(screen.getByRole('link', { name: 'Strategy' }));
    // the strategy page reads the same game / position
    expect(await screen.findByText(/after 1\. e4/)).toBeTruthy();
    expect(gameStore.get().game).toBe(game);
  });

  it('opens the settings dialog', () => {
    renderAt('/review');
    fireEvent.click(screen.getByLabelText('Open settings'));
    expect(document.getElementById('settings').hasAttribute('open')).toBe(true);
    expect(screen.getByText('Analysis depth')).toBeTruthy();
  });
});

describe('components', () => {
  it('CoachCard shows the coach_comment, lesson and the best-move chip', () => {
    const move = { ply: 12, color: 'b', san: 'Nf6', cls: 'mistake', uci: 'g8f6', bestUci: 'd8f6', bestSan: 'Qf6', bestScoreText: '+0.96', coach_comment: 'Nf6 is a mistake.', lesson: { title: 'Safety first', text: 'Check threats.' } };
    render(<CoachCard move={move} ply={12} hasGame canFollow onQuizToggle={() => {}} onVoiceToggle={() => {}} />);
    expect(screen.getByText('Nf6 is a mistake.')).toBeTruthy();
    expect(screen.getByText(/Lesson: Safety first/)).toBeTruthy();
    expect(screen.getByText(/Best was Qf6/)).toBeTruthy();
    expect(screen.getByText('Show Follow-Up')).toBeTruthy();
    expect(screen.getByText('Coach packet')).toBeTruthy();
    expect(screen.getByRole('switch')).toBeTruthy();
  });

  it('CoachCard renders messages with actions', () => {
    let clicked = false;
    render(<CoachCard message={{ title: 'Quiz time!', text: 'Find the best move.', actions: [{ label: 'Hint', onClick: () => (clicked = true) }] }} />);
    fireEvent.click(screen.getByText('Hint'));
    expect(clicked).toBe(true);
  });

  it('MoveList lists both colours and reports clicks', () => {
    const game = parseGame(FAMOUS_GAMES[2].pgn);
    const picked = [];
    render(<MoveList game={game} moves={[]} current={3} onSelect={(p) => picked.push(p)} />);
    fireEvent.click(screen.getByLabelText('White e4'));
    fireEvent.click(screen.getByLabelText('Black e5'));
    expect(picked).toEqual([1, 2]);
    expect(screen.getByLabelText('White Nf3').getAttribute('aria-current')).toBe('true');
  });
});

describe('responsive shell', () => {
  it('gives every page link an icon (used by the phone bottom bar) and an accessible name', () => {
    for (const p of PAGES) expect(ICONS[p.icon], `${p.label} icon`).toBeTruthy();
    renderAt('/review');
    const nav = screen.getByRole('navigation', { name: 'Pages' });
    for (const p of PAGES) {
      const link = within(nav).getByRole('link', { name: p.label });
      expect(link.querySelector('svg')).toBeTruthy();
    }
  });

  it('declares a mobile-friendly viewport', async () => {
    const html = (await import('node:fs')).readFileSync(`${process.cwd()}/index.html`, 'utf8');
    expect(html).toMatch(/width=device-width, initial-scale=1/);
    expect(html).toMatch(/viewport-fit=cover/);
  });

  it('defines the phone, tablet and landscape breakpoints', async () => {
    const css = (await import('node:fs')).readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
    for (const q of ['(max-width: 819px)', '(min-width: 820px) and (max-width: 999px)', '(max-width: 599px) and (min-height: 700px)', '(pointer: coarse)', '(orientation: landscape) and (max-height: 520px)']) expect(css).toContain(q);
    expect(css).toContain('env(safe-area-inset-bottom');
  });
});
