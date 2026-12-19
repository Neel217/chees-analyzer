import { useRef, useState } from 'react';
import { fetchGames, fetchLichessGame } from '../../api.js';
import { FAMOUS_GAMES } from '../../data/famous.js';
import { storage } from '../../storage.js';

const resultText = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½', '*': '*' };
const TABS = [
  ['famous', 'Famous'],
  ['chesscom', 'chess.com'],
  ['lichess', 'Lichess'],
  ['pgn', 'PGN'],
];

const toLoad = (g) => ({ pgn: g.pgn, title: `${g.white.name} vs ${g.black.name}`, source: g.source, id: `${g.source}:${g.id}`, url: g.url });

function GameCard({ g, me, onLoad }) {
  const mine = me.toLowerCase();
  const youWhite = g.white.name.toLowerCase() === mine;
  const youBlack = g.black.name.toLowerCase() === mine;
  const outcome = g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0' && youWhite) || (g.result === '0-1' && youBlack) ? 'win' : youWhite || youBlack ? 'loss' : 'none';
  const date = g.endedAt ? new Date(g.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  return (
    <button className={`game-card outcome-${outcome}`} type="button" onClick={() => onLoad(toLoad(g))}>
      <span className="gc-title">{g.white.name}{g.white.rating ? ` (${g.white.rating})` : ''} vs {g.black.name}{g.black.rating ? ` (${g.black.rating})` : ''}</span>
      <span className="gc-sub">{[resultText[g.result] ?? g.result, g.timeClass, g.rated ? 'rated' : 'casual', date].filter(Boolean).join(' · ')}</span>
      {g.opening ? <span className="gc-blurb">{g.opening}</span> : null}
    </button>
  );
}

function SiteImport({ source, onLoad }) {
  const label = source === 'chesscom' ? 'chess.com' : 'Lichess';
  const [name, setName] = useState(() => storage.get(`user:${source}`, ''));
  const [status, setStatus] = useState({ text: '', error: false });
  const [games, setGames] = useState([]);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');

  async function submit(e) {
    e.preventDefault();
    const n = name.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(n)) return setStatus({ text: 'Enter a valid username (2–30 letters, digits, - or _).', error: true });
    storage.set(`user:${source}`, n);
    setBusy(true);
    setStatus({ text: `Fetching ${n}'s recent games from ${label}…`, error: false });
    setGames([]);
    try {
      const list = await fetchGames(source, n, 20);
      setGames(list);
      setStatus({ text: list.length ? `${list.length} recent games - pick one to analyse.` : 'No standard-chess games found for that player.', error: false });
    } catch (err) {
      setStatus({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function openUrl(e) {
    e.preventDefault();
    setBusy(true);
    setStatus({ text: 'Fetching game…', error: false });
    try {
      const g = await fetchLichessGame(url.trim());
      setStatus({ text: '', error: false });
      onLoad(toLoad(g));
    } catch (err) {
      setStatus({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="importer-body">
      <form className="row" onSubmit={submit}>
        <input className="input" type="text" name="username" placeholder={`${label} username`} autoComplete="off" autoCapitalize="off" spellCheck="false" maxLength={30} aria-label={`${label} username`} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy}>Fetch games</button>
      </form>
      <div className={`status${status.error ? ' error' : ''}`} role="status">{status.text}</div>
      {source === 'lichess' ? (
        <form className="row" onSubmit={openUrl}>
          <input className="input" type="text" placeholder="or paste a lichess game URL" aria-label="Lichess game URL" autoComplete="off" spellCheck="false" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn" type="submit" disabled={busy}>Open</button>
        </form>
      ) : (
        <p className="muted small">chess.com has no public per-game endpoint, so enter a username and choose from the latest games.</p>
      )}
      <div className="card-list">{games.map((g) => <GameCard key={g.id} g={g} me={name.trim()} onLoad={onLoad} />)}</div>
    </div>
  );
}

function PgnImport({ onLoad }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ text: '', error: false });
  const fileRef = useRef(null);
  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 1_000_000) return setStatus({ text: 'That file is too large for a single game.', error: true });
    setText(await f.text());
    setStatus({ text: `Loaded ${f.name}.`, error: false });
  }
  return (
    <div className="importer-body">
      <textarea className="input pgn-input" rows={9} placeholder={'[Event "…"]\n\n1. e4 e5 2. Nf3 …'} spellCheck="false" aria-label="PGN" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <button className="btn primary" type="button" onClick={() => (text.trim() ? onLoad({ pgn: text.trim(), title: 'Pasted game', source: 'pgn', id: null }) : setStatus({ text: 'Paste a PGN first.', error: true }))}>Analyse PGN</button>
        <label className="btn" htmlFor="pgn-file">Open .pgn file</label>
        <input ref={fileRef} type="file" accept=".pgn,.txt,text/plain" className="sr-only" id="pgn-file" onChange={onFile} />
      </div>
      <div className={`status${status.error ? ' error' : ''}`} role="status">{status.text}</div>
    </div>
  );
}

/** Game sources: famous games, chess.com / Lichess by username, a Lichess URL, or a pasted / uploaded PGN. */
export function Importer({ onLoad }) {
  const [tab, setTab] = useState(() => storage.get('importTab', 'famous'));
  const choose = (id) => {
    setTab(id);
    storage.set('importTab', id);
  };
  return (
    <div className="importer">
      <div className="segmented" role="tablist" aria-label="Game source">
        {TABS.map(([id, label]) => (
          <button key={id} className={`seg${tab === id ? ' active' : ''}`} type="button" role="tab" aria-selected={tab === id} onClick={() => choose(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'famous' ? (
        <div className="importer-body">
          <div className="card-list">
            {FAMOUS_GAMES.map((g) => (
              <button key={g.id} className="game-card" type="button" onClick={() => onLoad({ pgn: g.pgn, title: g.title, source: 'famous', id: g.id })}>
                <span className="gc-title">{g.title}</span>
                <span className="gc-sub">{g.subtitle}</span>
                <span className="gc-blurb">{g.blurb}</span>
                <span className="gc-tags">{g.themes.map((t) => <span className="tag" key={t}>{t}</span>)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {tab === 'chesscom' ? <SiteImport source="chesscom" onLoad={onLoad} /> : null}
      {tab === 'lichess' ? <SiteImport source="lichess" onLoad={onLoad} /> : null}
      {tab === 'pgn' ? <PgnImport onLoad={onLoad} /> : null}
    </div>
  );
}
