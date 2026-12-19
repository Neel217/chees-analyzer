// Tactics library: each theme has a plain-English lesson and (for the classic motifs) interactive puzzles.
// `solution` is a list of UCI moves: the learner's move, then the opponent's reply, then the learner's next move...
// `npm run verify:lessons` checks every puzzle is legal AND that Stockfish agrees with the solution.

export const TACTICS = [
  {
    id: 'fork',
    title: 'Forks',
    icon: '⑂',
    blurb: 'One piece attacks two things at once.',
    why: 'Your opponent can only fix one problem per move. A fork wins material whenever both targets are worth more than your forking piece, or one of them is the king.',
    spot: ['Knights fork best - they attack in an "L" nobody can block.', 'A fork that includes the king is a royal fork: the king must move and the other piece falls.', 'Pawns fork too! A pawn attacking two pieces wins one of them.', 'Before moving, check: is the forking piece itself safe on its new square?'],
    puzzles: [
      { id: 'royal-fork', fen: 'q3k3/8/8/3N4/8/8/PPP5/R3K3 w - - 0 1', solution: ['d5c7'], prompt: 'White to move: win the queen.', explain: 'Nc7+ is a royal fork - the knight checks the king on e8 and attacks the queen on a8 at the same time. The king must move, then Nxa8 wins the queen for free.' },
      { id: 'pawn-fork', fen: 'k7/8/8/8/3r1r2/8/4P3/4K1Q1 w - - 0 1', solution: ['e2e3'], prompt: 'White to move: win a rook with a pawn.', explain: 'e3! The pawn attacks both rooks (d4 and f4). Black can only save one, so White wins a rook for a pawn. Even the humblest piece can fork.' },
    ],
  },
  {
    id: 'pin',
    title: 'Pins',
    icon: '📌',
    blurb: 'A piece cannot move because something more valuable stands behind it.',
    why: 'An absolute pin (to the king) makes the piece unable to move legally; a relative pin (to the queen or a rook) makes moving it too costly. Pinned pieces are easy targets - attack them again.',
    spot: ['Bishops, rooks and queens make pins along lines.', 'Count attackers and defenders of the pinned piece - add a second attacker.', 'A pinned piece cannot defend other squares it normally guards.', 'Break a pin by moving the piece behind it, blocking, or capturing the pinner.'],
    puzzles: [
      { id: 'pinned-knight', fen: '4k3/4n3/8/8/8/B7/8/4R1K1 w - - 0 1', solution: ['e1e7'], prompt: 'White to move: win a piece.', explain: 'The knight on e7 is pinned to its king by the rook on e1 - it cannot run away. The rook and the bishop on a3 both attack it, and only the king defends. Rxe7+ takes the knight and the king cannot recapture because the bishop protects the rook.' },
    ],
  },
  {
    id: 'skewer',
    title: 'Skewers',
    icon: '🗡',
    blurb: 'A pin in reverse: the valuable piece must move and the one behind it falls.',
    why: 'In a skewer the more valuable piece is in front. When it steps aside (usually because it is the king in check), you capture whatever stood behind it.',
    spot: ['Look for the king and the queen (or a rook) lined up on a file, rank or diagonal.', 'Check first - checks leave no time to save the piece behind.', 'Make sure nothing can block between your piece and the king.'],
    puzzles: [
      { id: 'rook-skewer', fen: '3q4/8/8/3k4/8/8/8/R6K w - - 0 1', solution: ['a1d1'], prompt: 'White to move: win the queen.', explain: 'Rd1+ checks the king on d5, and the queen on d8 stands directly behind it. The king must step off the file, then Rxd8 wins the queen for a rook.' },
    ],
  },
  {
    id: 'discovered',
    title: 'Discovered attacks',
    icon: '💥',
    blurb: 'Move one piece to unmask another - two threats in one move.',
    why: 'The piece that moves can make its own threat while the unmasked piece makes a second one. If the moving piece gives check, the opponent has no time to deal with the other threat.',
    spot: ['Find your own piece standing in front of your rook, bishop or queen.', 'Move it with check (or with a capture) for maximum effect.', 'A discovered CHECK is the strongest version - the king must answer first.'],
    puzzles: [
      { id: 'knight-discovery', fen: '4q1k1/5ppp/8/8/4N3/8/5PPP/4R1K1 w - - 0 1', solution: ['e4f6'], prompt: 'White to move: win the queen.', explain: 'Nf6+! The knight checks the king on g8 while moving off the e-file, which uncovers the rook on e1 against the queen on e8. Black must deal with the check, then Rxe8+ wins the queen.' },
    ],
  },
  {
    id: 'back-rank',
    title: 'Back-rank mate',
    icon: '🏁',
    blurb: 'The king is trapped behind its own pawns.',
    why: 'A king that has castled behind unmoved pawns has no escape squares. A single rook or queen check on the back rank is checkmate if nothing can block or capture it.',
    spot: ['Look for enemy kings with three pawns in front and no escape square.', 'Remove or deflect the defender of the back rank.', 'Defend by creating "luft": push a pawn (h3, h6) so the king has air.'],
    puzzles: [
      { id: 'back-rank-mate', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', solution: ['d1d8'], prompt: 'White to move: mate in one.', explain: 'Rd8#! The king on g8 is boxed in by its own pawns on f7, g7 and h7, so the check from the rook cannot be escaped.' },
    ],
  },
  {
    id: 'ladder-mate',
    title: 'Ladder mate (two rooks)',
    icon: '🪜',
    blurb: 'Two rooks drive the king to the edge one rank at a time.',
    why: 'One rook cuts off a rank, the other gives check on the next - like climbing a ladder. It is the fastest way to mate with two heavy pieces.',
    spot: ['Keep your rooks on adjacent ranks (or files) so the king can never step back.', 'Alternate checks, always one rook protecting the other\'s rank.'],
    puzzles: [
      { id: 'ladder', fen: '7k/R7/8/8/8/8/8/1R4K1 w - - 0 1', solution: ['b1b8'], prompt: 'White to move: mate in one.', explain: 'Rb8#! The rook on a7 seals off the seventh rank, so the rook on b8 gives check on the eighth and the king has nowhere to go.' },
    ],
  },
  { id: 'deflection', title: 'Deflection & decoy', icon: '🧲', blurb: 'Lure a defender away.', why: 'If a piece guards something crucial, force it to leave (deflection) or drag it onto a bad square (decoy). Then take what it was protecting - often with mate.', spot: ['Ask of every enemy defender: what happens if it is not there?', 'Sacrifices that force a defender to capture are the classic way in.'], puzzles: [] },
  { id: 'remove-defender', title: 'Removing the defender', icon: '✂', blurb: 'Capture the piece that guards your target.', why: 'If a target is defended once and you can capture that defender, the target falls next. Counting attackers and defenders shows you which defender to remove.', spot: ['List what defends your target.', 'Trade or capture that defender, ideally with check.'], puzzles: [] },
  { id: 'zwischenzug', title: 'Zwischenzug (in-between move)', icon: '⏱', blurb: 'Insert a stronger move before the obvious recapture.', why: 'Instead of recapturing automatically, play a check or threat first. Your opponent must respond, and you recapture later with a better version of the position.', spot: ['After a capture, pause: is there a check or bigger threat first?', 'Always look at forcing moves before the "automatic" reply.'], puzzles: [] },
  { id: 'trapped-piece', title: 'Trapped pieces', icon: '🪤', blurb: 'A piece with no safe squares is as good as lost.', why: 'Bishops and knights near the edge, or greedy queens, can be hemmed in by pawns. Attack the trapped piece and it cannot escape.', spot: ['Count the safe squares of enemy pieces that went adventuring.', 'Cut off the last escape square with a quiet move.'], puzzles: [] },
];

export const tacticById = (id) => TACTICS.find((t) => t.id === id) ?? null;
