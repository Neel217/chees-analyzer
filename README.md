# Chess Coach – Stockfish training & analysis platform

[![CI](https://github.com/Neel217/chess-coach-analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/Neel217/chess-coach-analyzer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A520.19-339933)
![React 19](https://img.shields.io/badge/React-19-61dafb)

**[Live demo](https://neel217.github.io/chess-coach-analyzer/)** (single-threaded engine on GitHub Pages) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

A chess.com-style game review **and** training platform that runs **Stockfish in your browser** (WebAssembly, in Web Workers).
It grades every move, explains it like a coach, shows opening theory, turns your mistakes into spaced-repetition puzzles,
tracks your weaknesses, and lets you play (or spar from any position) against bots from 800 to full-strength Stockfish.

<p align="center">
  <img src="docs/screenshots/review-desktop.jpg" alt="Game review on desktop: board with best-move arrow, eval bar, coach commentary and lesson" width="720">
  &nbsp;
  <img src="docs/screenshots/review-mobile.jpg" alt="The same review on a phone with the bottom navigation bar" width="200">
</p>

## Pages (React + hash router)

The UI is a **React** single-page app with a **hash router** (`#/route`), so it works behind any static host or the bundled server with no rewrite rules.
Every feature has its own page:

| Route | Page |
| --- | --- |
| `#/review` (default) | Game review: board, eval bar + graph, coach, quiz, follow-up, takeaways. Side panel: Moves · Review · Games (import) |
| `#/openings` | Opening explorer - play moves on the board, live master-game statistics |
| `#/openings/learn`, `#/openings/learn/:id` | Opening library; step through / practise a line (`?trap=0` shows the trap) |
| `#/tactics`, `#/tactics/:id` | Tactics lessons and puzzles, plus "Tactics in this game" |
| `#/strategy`, `#/strategy/:id` | Live position insights and strategy concepts |
| `#/training`, `#/training/session` | Weakness dashboard, backup, and the spaced-repetition puzzle session |
| `#/play` | Play against Stockfish bots (800 → full strength); "Play on vs bot" in a review opens it from that position |

Your loaded game and its analysis live in a shared store, so moving between pages never loses it (the Strategy page reads the position you were viewing, the Tactics
page lists the tactics found in your game, the Openings explorer can jump to your review position, ...).

## Responsive layout

The site adapts to phones, tablets and desktops (verified at 375×812, 768×1024, 900×700, 1280×800 and 812×375 landscape):

| Screen | Layout |
| --- | --- |
| **Desktop** (≥ 1000 px) | board + wide side panel, top navigation, board sized to the window height |
| **Tablet** (820–999 px) | board + narrower side panel, compact top navigation |
| **Phone / small tablet** (< 820 px) | one column, **bottom navigation bar** with icons, full-width board; on tall phones the board block stays **pinned** while the coach text scrolls underneath |
| **Phone, landscape** | board and coach side by side, icon-only navigation |

Also: touch-sized controls on coarse pointers, safe-area insets (notches / home bar), the settings dialog becomes a full-screen sheet on phones, tables and cards reflow,
and an error boundary shows a friendly "Reload" page if a page fails to load (e.g. after a deploy or a dropped connection).

## Features

### Game review
- **Import** games straight from **chess.com** or **Lichess** by username (the browser calls their public CORS APIs directly; the
  bundled server proxy is an automatic fallback), open a Lichess game URL, paste / upload a **PGN**, or browse **10 famous master games**.
- **Interactive board**: animated moves, best-move arrows (top 3 engine lines), last-move / check highlights, flip, keyboard navigation,
  **live vertical evaluation bar**, **interactive evaluation graph** (click/drag, dots on notable moves).
- **Nine move classifications** with badges: *Brilliant, Great, Book, Best, Good, Inaccuracy, Mistake, Blunder, Missed Win*.
- **Win% accuracy** (Lichess formula), **estimated Elo** per side (from average centipawn loss), accuracy **by game phase**, key moments.
- **Sound effects** (synthesised Web Audio, no files): moves, captures, checks, castling, promotion, game end, plus a cue for every
  brilliant / great / inaccuracy / mistake / blunder / missed win. `M` mutes.

### Talking coach
- Conversational commentary on every move (`coach_comment`) built from the board and Stockfish's top lines: **hanging pieces, forks,
  pins & skewers, discovered attacks / checks, mate threats (made and allowed), king safety**, recaptures, development, sacrifices, and
  **why the best move works** (what it wins, forces or defends, with the engine's idea line). It talks to *you* ("your knight", "your
  opponent") once it knows which side you played.
- **Show Follow-Up** – animates the engine's refutation (after a bad move) or continuation (after a good one) right on the board.
- **Coach packet** – downloads a compact JSON (≈10 KB) with players, accuracy / Elo / phase stats, opening and book exit, recurring
  patterns, a win% curve and the critical moments (FEN, played vs best, engine lines, why, comment) for deeper external coaching.

### Key takeaways, lessons and the voice coach
- **Key takeaways & game summary** (toggle in the Review tab or Settings): a headline, the turning point, the opening exit, your best/worst phase, recurring
  mistake patterns, highlights and **next steps** that link to the right lesson (or replay the game in Quiz mode). Can be read aloud.
- **Lessons**: under every comment the coach says *why* the idea is good (or bad) and the principle to remember - forks, pins, king safety, development, only
  moves, sacrifices, opening theory, endgame technique, and so on (see [`src/core/lesson.js`](src/core/lesson.js)).
- **Voice coach**: the mic button reads the commentary and the lesson aloud with the browser's speech synthesis (chess notation is turned into words - "Nxf7+" becomes
  "knight takes f 7, check"). Pick the voice, speed and "teaching" vs "short" mode in Settings; autoplay waits for the coach to finish; **Explain aloud** replays any move.

### Learning tabs
- **Tactics**: lessons for forks, pins, skewers, discovered attacks, back-rank and ladder mates (+ deflection, removing the defender, zwischenzug, trapped pieces),
  7 interactive puzzles (every solution is checked against Stockfish by `npm run verify:lessons`), your progress, and a **"Tactics in this game"** list that jumps to the
  forks / pins / discoveries / sacrifices / missed tactics found in the loaded game.
- **Strategy**: a live **"This position"** read as you step through a game (isolated / doubled / passed pawns, outposts, open files, bishop pair, development, king shelter, space,
  material - click one to highlight the squares) plus 13 concept lessons with an example position on the board.
- **Openings**: *Explorer* (ECO names, book exits, master statistics) and *Learn openings* - 12 classic openings with ideas, plans for both sides, a famous trap
  (Légal's mate, the Elephant trap), a step-through with annotations, and a **practice mode** where you play the line from memory.

### Opening explorer
- ECO code and name on every move; the **exact move where each side leaves theory** is flagged (with the theory continuations);
  **live master-game statistics** (popularity, win/draw/loss, average rating) from the Lichess masters database for any position,
  with a "novelty" warning when the played move isn't there. Click a row to preview it as an arrow.

### Personal coach & training (all in `localStorage`)
- **Coach Quiz mode** – toggle it and the eval bar, arrows, coach text, move-quality colours and eval graph stay hidden on critical turns until
  you find the best move *on the board* (drag or click-click). Hints, "show answer", score.
- **Retry My Mistakes** – your Mistakes, Blunders and Missed Wins are collected automatically (when the game is yours: matched by the
  username you fetched games with, or set **I played as** in the Review tab) into a **spaced-repetition** puzzle trainer
  (SM-2-style: 1 d → 3 d → ×ease; misses return in 10 minutes).
- **Weakness dashboard** – accuracy by phase (opening / middlegame / endgame), win rate by opening, top recurring mistake patterns with
  advice, accuracy trend, and a **JSON backup export / import** (validated, merge or replace).

### Play vs bots & position sparring
- Bots from **800 to 2800+**: `UCI_LimitStrength` / `UCI_Elo` for 1400–2500, human-like sampled mistakes below Stockfish's 1320 floor
  (800 / 1000 / 1200), unrestricted Stockfish at the top. Take-back, resign, draws by rule, **Analyse this game** afterwards.
- **Play on vs bot** from any move of a reviewed game finishes that exact position against a bot.

## Quick start

Requires **Node.js 20.19+ or 22.12+**.

```bash
git clone https://github.com/Neel217/chess-coach-analyzer.git
cd chess-coach-analyzer
npm install          # also copies the Stockfish WASM builds into public/engine/<version>/
npm run build        # bundles the front-end into dist/
npm start            # http://localhost:3000
```

Development with hot reload (API on :3000, Vite on :5173): `npm run dev`.

## Deployment

| Option | How |
| --- | --- |
| **Node server** (recommended: security headers, multi-threaded engine, API fallback) | `npm run build && npm start`; configure with environment variables (see [`.env.example`](.env.example)) |
| **Docker** | `docker build -t chess-coach . && docker run -p 3000:3000 -e TRUST_PROXY=1 chess-coach` (multi-stage, non-root, health check on `/api/health`) |
| **GitHub Pages** (static demo) | Enable *Settings → Pages → Source: GitHub Actions*; [`pages.yml`](.github/workflows/pages.yml) then publishes every push to `main`. Pages cannot send COOP/COEP headers, so the demo uses the single-threaded engine; imports call chess.com / Lichess directly from the browser |
| **Any static host** | `VITE_BASE=/sub/path/ npm run build` and upload `dist/` (hash routing needs no rewrite rules) |

## Engine: multi-threaded when possible, single-threaded otherwise

The app picks the engine from what the page can do ([`src/engine/engine-service.js`](src/engine/engine-service.js)):

| Situation | Engine |
| --- | --- |
| Page is cross-origin isolated (`SharedArrayBuffer`; the server sends `COOP: same-origin` + `COEP: require-corp`) **and** the browser lets workers start workers | multi-threaded Stockfish 17.1 lite (one engine, up to 8 threads) |
| Anything else - no isolation headers, nested workers blocked, the threaded build fails its warm-up search, or you force it in Settings | **single-threaded WebAssembly** build in a pool of workers (up to 4) |

Before loading the 7 MB threaded build the app **probes** for both requirements (and runs a short warm-up search after boot), so the fallback is
immediate and the reason is shown under **Settings → Engine** ("Threads are not in use because ...").

**What I found when debugging it:** the threaded engine files are fine - Stockfish's multi-threaded build runs correctly with 3-4 threads under Node
(~2.4 M nodes/s, covered by an integration test) and in headless **Microsoft Edge** with this app's COOP/COEP headers (~1.4 M nps, 4 threads). It only failed in the
embedded preview browser I developed in, which **does not allow workers to start workers at all** (a plain nested worker fails there with or without isolation).
That is exactly what the probe now detects, so such browsers drop to the single-threaded pool cleanly instead of failing slowly.

Bots use their own dedicated engine worker so a review never competes with a game. Set `CROSS_ORIGIN_ISOLATION=0` if you must embed the app in a page that can't
be isolated. Engine files live in a versioned folder (`scripts/engine-version.mjs`) and are served `immutable`; bump `ENGINE_REV` there if you change how they are served.

## How the analysis works

For every position Stockfish searches to a fixed depth (Fast 12 / Balanced 16 / Deep 20, with a per-position time cap) with MultiPV 3.
Scores are normalised to White's point of view, then:

1. **Win probability** – Lichess' logistic curve, centipawns clamped to ±1000: `Win% = 50 + 50·(2 / (1 + e^(−0.00368208·cp)) − 1)` (mate = 100 / 0) → [`src/core/winprob.js`](src/core/winprob.js)
2. **Classification** – `loss = Win%(best move) − Win%(played move)` from the mover's side → [`src/core/classify.js`](src/core/classify.js)

   | Class | Rule |
   | --- | --- |
   | **Book** | still inside known opening theory (Lichess `chess-openings`, every transit position included) and the engine doesn't object (loss < 10%) |
   | **Brilliant** | a deliberate sacrifice (≥ 2 points lost along the engine line, a piece ≥ a knight left en prise), loss ≤ 1.5%, not already winning (< 90% unless mating), not losing afterwards (≥ 40%) |
   | **Great** | the engine's top move and the 2nd-best line is ≥ 20% worse (only move); never mate-in-1 / free captures; recaptures need ≥ 35% |
   | **Best** / **Good** | top move (or within 0.5%) / loss < 5% |
   | **Inaccuracy** / **Mistake** / **Blunder** | loss 5–10% / 10–20% / ≥ 20% |
   | **Missed Win** | you were clearly winning (≥ 75%), gave up ≥ 10%, and aren't simply lost now (≥ 30%) |

   All limits live in `THRESHOLDS`. Forced (only-legal) moves are never judged harshly.
3. **Tactical facts** ([`src/core/tactics.js`](src/core/tactics.js), chess.js only) – hanging pieces, checks / mates, mate threats and allowed mates,
   forks, **pins & skewers**, **discovered attacks / checks**, **king safety** (castled, pawn shield, open files, pressure), captures, promotions,
   development, and the material swing along the engine line (to recognise real sacrifices).
4. **Coach comment** ([`src/core/coach.js`](src/core/coach.js)) – deterministic text: headline → opening theory → what the move does (or what it hangs/allows
   and the refutation) → why the best move works → who is better now.
5. **Accuracy / Elo** – Lichess' per-move accuracy `103.1668·e^(−0.04354·Δwin%) − 3.1669` (mean of arithmetic and harmonic means); estimated Elo
   `≈ 3100·e^(−0.0105·ACPL)` – a **rough heuristic**, not a rating.
6. **Mistake patterns** ([`src/core/patterns.js`](src/core/patterns.js)) – each error is tagged (hung piece, ignored threat, allowed mate/fork/pin, missed tactic / free
   piece / mate, king safety, opening slip, endgame technique) for the dashboard.

CLI with the same pipeline: `npm run analyze -- opera-game --depth 14 --comments` (or a `.pgn` file, `--json`).

## HTTP API (fallback proxy)

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | liveness probe |
| `GET /api/games/chesscom/:username?limit=20` | latest standard games (chess.com archives, newest first) |
| `GET /api/games/lichess/:username?limit=20` | latest standard games (Lichess) |
| `GET /api/games/lichess/game/:id` | one Lichess game (8-char id) |

Game object: `{ id, source, url, white: {name, rating}, black: {name, rating}, result, timeClass, rated, endedAt, opening, pgn }`.
Validation and normalisation are shared with the browser in [`shared/games.js`](shared/games.js).

## Configuration

`PORT`, `HOST`, `TRUST_PROXY`, `RATE_LIMIT_PER_MINUTE`, `UPSTREAM_RATE_LIMIT_PER_MINUTE`, `CACHE_TTL_SECONDS`, `CACHE_MAX_ENTRIES`,
`UPSTREAM_TIMEOUT_MS`, `UPSTREAM_USER_AGENT`, `CROSS_ORIGIN_ISOLATION` – see [`.env.example`](.env.example).

## Production notes

- **Security**: Helmet with a strict CSP (`script-src 'self' 'wasm-unsafe-eval'`, no inline scripts/styles; `connect-src` allows only the app, `api.chess.com`,
  `lichess.org` and `explorer.lichess.ovh`), COOP/COEP, no `X-Powered-By`, per-IP rate limits, input validation, fixed upstream hosts, refused redirects,
  request timeouts. Imported backup files are schema-validated and size-limited (positions are re-validated with chess.js).
- **Privacy**: analysis, training data and bots run entirely client-side. Usernames you type go to chess.com / Lichess (directly from the browser, or via the
  server fallback); positions you browse in the Openings tab go to the Lichess explorer.
- **Ops**: graceful shutdown, slow-request timeouts, per-asset `Cache-Control`, `/api/health` and a Docker health check.
- Data lives in `localStorage` (limits: 500 games, 2000 puzzles, 30 cached analyses). Export a backup from the Train tab.

## Tests

```bash
npm test                 # unit, React (jsdom) and integration tests against the real Stockfish WASM builds
npm run verify:famous    # replays every bundled famous game through chess.js
npm run verify:lessons   # opening lines, traps, strategy examples and tactics puzzles (incl. Stockfish agreement)
```

Covered (new): React routing (memory + hash router), page rendering, shared game state across pages, CoachCard / MoveList, settings dialog; speech conversion, lessons, takeaways, position insights, learning content, the multi-threaded build, the thread probe. Covered: win%, classification (incl. Book / Missed Win), tactics (pins, skewers, discoveries, forks, king safety), opening book, coach output on real
engine runs, coach packet / trainer data, spaced repetition, stats aggregation, backup import validation, bots (sampling + real engine strengths),
play sessions (checkmate, stalemate, resignation, take-back, FEN starts, PGN export), the HTTP API with mocked upstreams, shared helpers, pool ordering and cancellation.

## Project layout

```
server/            Express app: API proxy, cache, security middleware
shared/            code shared by server and browser (username validation, game normalisation)
src/core/          engine-independent logic: win%, classify, tactics, patterns, coach, book, packet, analysis pipeline
src/engine/        UCI client + worker pool with multi/single-thread selection
src/training/      spaced repetition, stats, records, backup, local store
src/play/          bot levels and play sessions
src/react/         React UI: App shell + hash routes, pages/, components/, hooks/ (quiz, follow-up, voice)
src/state/         shared stores: settings, engine status, toast, the loaded game + analysis pipeline
src/app/helpers.js board/move helpers
src/ui/            imperative widgets wrapped by React (board with drag input, eval bar, chart), sound and voice engines
src/data/          famous games, generated openings.json (named lines + transit positions)
scripts/           engine copy step (versioned), CLI analyser, data builders
tests/             vitest suites
docs/              screenshots and an example coach packet
```

## License

The source code in this repository is released under the [MIT License](LICENSE).

Third-party material keeps its own license - details in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md):

- **Stockfish** (via [stockfish.js](https://github.com/nmrugg/stockfish.js) 17.1) is **GPL-3.0**. The engine files are downloaded from npm at install time, not committed here.
  If you publicly host a build of this app you are distributing Stockfish, so make its corresponding source available (the license text is served at `/engine/<version>/COPYING.txt`).
- Piece images: **Cburnett** set (BSD / GPL, via Lichess). Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
- chess.com data comes from its public API, Lichess data and the masters opening explorer from the Lichess API; follow their terms and rate limits.

A sample exported coach packet is in [`docs/examples/`](docs/examples/coach-packet-byrne-vs-fischer.json).

## Contributing

Issues and pull requests are welcome - see [CONTRIBUTING.md](CONTRIBUTING.md). Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
