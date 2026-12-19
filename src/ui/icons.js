import { CLASS_META } from '../core/classify.js';
import { el, iconFromString } from './dom.js';

const wrap = (inner, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ${extra}>${inner}</svg>`;

export const ICONS = {
  first: wrap('<path d="M6 5v14M18 6l-8 6 8 6z"/>'),
  prev: wrap('<path d="M16 6l-8 6 8 6z"/>'),
  next: wrap('<path d="M8 6l8 6-8 6z"/>'),
  last: wrap('<path d="M18 5v14M6 6l8 6-8 6z"/>'),
  play: wrap('<path d="M7 5l12 7-12 7z"/>'),
  pause: wrap('<path d="M8 5v14M16 5v14"/>'),
  flip: wrap('<path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4"/>'),
  sound: wrap('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/>'),
  muted: wrap('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  gear: wrap('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  eye: wrap('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  refresh: wrap('<path d="M21 12a9 9 0 11-3-6.7M21 4v5h-5"/>'),
  coach: wrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>'),
  stop: wrap('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  follow: wrap('<path d="M5 4l9 8-9 8z"/><path d="M16 5l4 3.5-4 3.5M16 14h4"/>'),
  bot: wrap('<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16.5h6"/>'),
  download: wrap('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
  upload: wrap('<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>'),
  trash: wrap('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  voice: wrap('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8"/>'),
  'voice-off': wrap('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8M3 3l18 18"/>'),
  bulb: wrap('<path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0012 3z"/>'),
  book: wrap('<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13"/>'),
  board: wrap('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>'),
  bolt: wrap('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  compass: wrap('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
  target: wrap('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  folder: wrap('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'),
};

export function icon(name) {
  return iconFromString(ICONS[name] ?? ICONS.gear);
}

/** Round classification badge (used on the board, move list and coach card). */
export function classBadge(cls, { size = 'md', title = true } = {}) {
  const meta = CLASS_META[cls];
  if (!meta) return el('span');
  return el('span', {
    class: `badge badge-${size} badge-${cls}`,
    title: title ? meta.label : null,
    'aria-label': meta.label,
    role: 'img',
    text: meta.symbol,
  });
}
