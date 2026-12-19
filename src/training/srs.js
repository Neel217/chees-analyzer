// Spaced repetition for "retry my mistakes" puzzles (a small SM-2 variant).
//
//   correct first try  -> interval grows: 1d, 3d, then interval * ease
//   correct with hint  -> interval grows slowly, ease drops a little
//   wrong              -> back to the start, due again in 10 minutes, ease drops
const DAY = 86_400_000;
const MIN = 60_000;

export const MASTERED_DAYS = 30;

export function newSchedule(now = Date.now()) {
  return { due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, lastResult: null, updatedAt: now };
}

/**
 * @param {object} p       puzzle with schedule fields
 * @param {'good'|'hint'|'fail'} result
 * @returns {object}       new schedule fields (the puzzle is not mutated)
 */
export function review(p, result, now = Date.now()) {
  let { interval, ease, reps, lapses } = p;
  if (result === 'fail') {
    lapses += 1;
    reps = 0;
    interval = 0;
    ease = Math.max(1.3, ease - 0.2);
    return { due: now + 10 * MIN, interval, ease, reps, lapses, lastResult: 'fail', updatedAt: now };
  }
  reps += 1;
  if (result === 'hint') {
    ease = Math.max(1.3, ease - 0.1);
    interval = Math.max(1, Math.round(Math.max(interval, 1) * 1.2));
  } else if (reps === 1) interval = 1;
  else if (reps === 2) interval = 3;
  else interval = Math.round(interval * ease);
  return { due: now + interval * DAY, interval, ease, reps, lapses, lastResult: result, updatedAt: now };
}

export const isDue = (p, now = Date.now()) => p.due <= now;
export const isMastered = (p) => p.interval >= MASTERED_DAYS;

/** Due puzzles, most overdue first. */
export function dueList(puzzles, now = Date.now()) {
  return puzzles.filter((p) => isDue(p, now)).sort((a, b) => a.due - b.due);
}

export function trainerStats(puzzles, now = Date.now()) {
  const due = puzzles.filter((p) => isDue(p, now)).length;
  const mastered = puzzles.filter(isMastered).length;
  return { total: puzzles.length, due, mastered, learning: puzzles.length - mastered };
}

/** "due now", "in 3 days" ... for the UI. */
export function dueText(p, now = Date.now()) {
  const diff = p.due - now;
  if (diff <= 0) return 'due now';
  if (diff < 60 * MIN) return `in ${Math.ceil(diff / MIN)} min`;
  if (diff < DAY) return `in ${Math.ceil(diff / (60 * MIN))} h`;
  return `in ${Math.ceil(diff / DAY)} d`;
}
