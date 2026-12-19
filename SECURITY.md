# Security policy

## Supported versions

Only the latest release on the `main` branch receives security fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting instead: go to the repository's **Security** tab -> **Report a vulnerability**
(<https://github.com/Neel217/chess-coach-analyzer/security/advisories/new>). Include what you found, steps to reproduce, and the affected version or commit.

You can expect an acknowledgement within a few days. Once a fix is available it will be released and credited to you if you wish.

## Scope notes

- The analysis, training data and bots run entirely in the browser; the optional Express server only proxies public chess.com / Lichess game lists.
- The server uses a strict Content-Security-Policy, per-IP rate limits, input validation, fixed upstream hosts and refuses redirects. Reports that bypass any of these are welcome.
- Stockfish and other third-party components: please report issues upstream (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
