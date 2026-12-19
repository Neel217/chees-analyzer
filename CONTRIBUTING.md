# Contributing

Thanks for helping improve Chess Coach! Bug reports, ideas, lessons/puzzles and code are all welcome.

## Getting started

Requirements: **Node.js 20.19+ or 22.12+** and npm.

```bash
git clone https://github.com/Neel217/chess-coach-analyzer.git
cd chess-coach-analyzer
npm install        # also copies the Stockfish engine into public/engine/
npm run dev        # API on :3000 + Vite on http://localhost:5173
```

`npm run preview` builds the app and serves it from the Express server (production mode) on <http://localhost:3000>.

## Before you open a pull request

```bash
npm test                 # unit, React (jsdom) and engine integration tests
npm run verify:famous    # every bundled famous game replays legally
npm run verify:lessons   # opening lines, strategy examples and tactics puzzles (checked with Stockfish)
npm run build
```

CI runs the same checks on every push and pull request.

## Project conventions

- **Keep logic out of components.** Chess/analysis logic lives in framework-free modules (`src/core`, `src/engine`, `src/training`, `src/play`, `src/data`) and is unit tested; React (`src/react`) only renders it. The board, chart and eval bar are imperative widgets in `src/ui` wrapped by React components.
- **Hash router.** Pages are routes under `#/...` (see `src/react/App.jsx`); new pages should be lazy-loaded.
- **Strict CSP.** No inline `<script>` or `style=""` attributes in HTML or server-rendered markup; React sets styles through the CSSOM, which is allowed.
- **Responsive.** Check new UI at ~375 px (phone, bottom navigation), ~768/900 px (tablet) and desktop widths; touch targets should be at least 44 px.
- **Content must be correct.** New openings, strategy examples or tactics puzzles need valid positions - `npm run verify:lessons` checks them (including that Stockfish agrees with the solution).
- Add or update tests for behaviour you change. Don't commit generated or downloaded files (`dist/`, `public/engine/`, `node_modules/`).
- Use clear commit messages (e.g. `fix: ...`, `feat: ...`, `docs: ...`).

## Reporting bugs and ideas

Use the issue templates. For a review/analysis bug, the PGN (or game link) and the move number help a lot. Security problems: see [SECURITY.md](SECURITY.md).

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
