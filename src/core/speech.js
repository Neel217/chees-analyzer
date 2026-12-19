// Turn coach text (full of chess notation) into something a speech synthesiser reads naturally.
const PIECES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

const squareWords = (sq) => `${sq[0]} ${sq[1]}`;

/** "Nxf7+" -> "knight takes f 7, check";  "O-O" -> "castles kingside". */
export function sanToSpeech(san) {
  if (/^O-O-O/.test(san)) return `castles queenside${tail(san)}`;
  if (/^O-O/.test(san)) return `castles kingside${tail(san)}`;
  const m = san.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(=([QRBN]))?([+#])?$/);
  if (!m) return san;
  const [, piece, file, rank, cap, square, , promo] = m;
  // A bare square ("e4") is read as the square - it is usually a square mention in a sentence ("the pawn on a7").
  if (!piece && !file && !rank && !cap && !promo && !/[+#]$/.test(san)) return squareWords(square);
  let out = '';
  if (piece) {
    out += PIECES[piece];
    if (file || rank) out += ` ${file ?? ''}${rank ?? ''}`.trimEnd();
  } else if (cap && file) out += `${file} pawn`;
  else out += 'pawn';
  out += cap ? ' takes' : ' to';
  out += ` ${squareWords(square)}`;
  if (promo) out += `, promotes to ${PIECES[promo]}`;
  return out + tail(san);
}

function tail(san) {
  return san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
}

const SAN_TOKEN = /(?<![\w'])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?|[a-h]x[a-h][1-8](?:=[QRBN])?[+#]?|[a-h][1-8](?:=[QRBN])?[+#]?)(?![\w])/g;

/**
 * @param {string} text  coach commentary / lesson text
 * @returns {string}
 */
export function toSpeech(text) {
  return String(text)
    .replace(/\(([+-]?\d+\.\d+|M\d+|-M\d+|#)\)/g, (_, e) => `(${evalToSpeech(e)})`)
    .replace(SAN_TOKEN, (tok) => sanToSpeech(tok))
    .replace(/→/g, ' to ')
    .replace(/\s*[-–—]\s+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\(([^)]*)\)/g, ', $1,')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*\./g, '.')
    .trim();
}

export function evalToSpeech(e) {
  if (e === '#') return 'checkmate';
  if (/^-?M\d+$/.test(e)) return `${e.startsWith('-') ? 'mate against, in' : 'mate in'} ${e.replace(/\D/g, '')}`;
  const n = Number(e);
  if (n === 0) return 'equal';
  return `${n > 0 ? 'plus' : 'minus'} ${Math.abs(n).toFixed(1)}`;
}

/** Split into chunks (sentences) short enough for browsers that cut long utterances off. */
export function speechChunks(text, max = 200) {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  const out = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > max && cur) {
      out.push(cur.trim());
      cur = '';
    }
    cur += `${s} `;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
