import { ICONS } from '../../ui/icons.js';
import { CLASS_META } from '../../core/classify.js';

/** Static, trusted SVG icon markup from ui/icons.js. */
export function Icon({ name }) {
  return <span className="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS.gear }} />;
}

/** Round classification badge (Brilliant, Great, Book, Best, Good, Inaccuracy, Mistake, Blunder, Missed Win). */
export function Badge({ cls, size = 'md', title = true }) {
  const meta = CLASS_META[cls];
  if (!meta) return null;
  return (
    <span className={`badge badge-${size} badge-${cls}`} title={title ? meta.label : undefined} aria-label={meta.label} role="img">
      {meta.symbol}
    </span>
  );
}
