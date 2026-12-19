import { describe, expect, it } from 'vitest';
import {
  accuracyFromWinLoss,
  aggregateAccuracy,
  cpToWinPercent,
  describeBalance,
  formatScore,
  scoreToWinPercent,
  winPercentToCp,
} from '../src/core/winprob.js';

describe('Lichess win-probability formula', () => {
  it('is exactly 50% at 0 centipawns', () => {
    expect(cpToWinPercent(0)).toBeCloseTo(50, 10);
  });

  it('matches known Lichess values', () => {
    // 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
    expect(cpToWinPercent(100)).toBeCloseTo(59.1, 1);
    expect(cpToWinPercent(300)).toBeCloseTo(75.1, 1);
    expect(cpToWinPercent(-100)).toBeCloseTo(40.9, 1);
  });

  it('is antisymmetric around 50', () => {
    for (const cp of [10, 75, 250, 640]) {
      expect(cpToWinPercent(cp) + cpToWinPercent(-cp)).toBeCloseTo(100, 8);
    }
  });

  it('clamps at +-1000 centipawns', () => {
    expect(cpToWinPercent(5000)).toBe(cpToWinPercent(1000));
    expect(cpToWinPercent(-5000)).toBe(cpToWinPercent(-1000));
  });

  it('treats mate scores as certain wins/losses', () => {
    expect(scoreToWinPercent({ mate: 3 })).toBe(100);
    expect(scoreToWinPercent({ mate: -1 })).toBe(0);
    expect(scoreToWinPercent({ cp: 0 })).toBe(50);
  });

  it('round-trips through the inverse', () => {
    expect(winPercentToCp(cpToWinPercent(137))).toBeCloseTo(137, 3);
  });
});

describe('accuracy', () => {
  it('is ~100 for a perfect move and falls with win% loss', () => {
    expect(accuracyFromWinLoss(0)).toBeGreaterThan(99);
    expect(accuracyFromWinLoss(10)).toBeLessThan(accuracyFromWinLoss(2));
    expect(accuracyFromWinLoss(60)).toBeLessThan(10);
  });
  it('aggregates punishing outliers', () => {
    const steady = aggregateAccuracy([90, 90, 90, 90]);
    const spiky = aggregateAccuracy([100, 100, 100, 60]);
    expect(steady).toBeCloseTo(90, 5);
    expect(spiky).toBeLessThan(95);
    expect(aggregateAccuracy([])).toBeNull();
  });
});

describe('formatting', () => {
  it('formats centipawns and mates', () => {
    expect(formatScore({ cp: 35 })).toBe('+0.35');
    expect(formatScore({ cp: -120 })).toBe('-1.20');
    expect(formatScore({ cp: 0 })).toBe('0.00');
    expect(formatScore({ mate: 3 })).toBe('M3');
    expect(formatScore({ mate: -2 })).toBe('-M2');
  });
  it('describes the balance', () => {
    expect(describeBalance(50).side).toBeNull();
    expect(describeBalance(70).text).toMatch(/White is clearly better/);
    expect(describeBalance(10).text).toMatch(/Black is winning|completely winning/);
  });
});
