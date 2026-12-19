import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  detectFork,
  extractMoveFacts,
  findHanging,
  material,
  materialDiff,
  materialSwingAlongPv,
  matesInOne,
} from '../src/core/tactics.js';

describe('tactics', () => {
  it('counts material', () => {
    const c = new Chess();
    expect(material(c)).toEqual({ w: 39, b: 39 });
    expect(materialDiff(new Chess('4k3/8/8/8/8/8/8/3QK3 w - - 0 1'), 'w')).toBe(9);
  });

  it('finds an undefended attacked piece', () => {
    const c = new Chess('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1');
    const hanging = findHanging(c, 'b');
    expect(hanging).toHaveLength(1);
    expect(hanging[0]).toMatchObject({ square: 'd5', type: 'n', undefended: true });
  });

  it('does not flag a defended piece attacked by an equal piece', () => {
    // black knight d5 defended by the e6 pawn, attacked only by the white queen
    const c = new Chess('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1');
    expect(findHanging(c, 'b')).toHaveLength(0);
  });

  it('flags a defended piece attacked by a cheaper one', () => {
    // black rook on d5 attacked by a white pawn on e4 (defended or not, a pawn wins an exchange)
    const c = new Chess('4k3/8/4p3/3r4/4P3/8/8/4K3 w - - 0 1');
    expect(findHanging(c, 'b').map((h) => h.square)).toContain('d5');
  });

  it('finds mate in one for either side', () => {
    const c = new Chess('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
    expect(matesInOne(c, 'w')).toEqual(['Ra8#']);
    // same position with Black to move: it is still a *threat* White has
    const blackToMove = new Chess('6k1/5ppp/8/8/8/8/8/R3K3 b - - 0 1');
    expect(matesInOne(blackToMove, 'w')).toEqual(['Ra8#']);
    expect(matesInOne(blackToMove, 'b')).toEqual([]);
  });

  it('detects a knight fork', () => {
    const c = new Chess('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1');
    const move = c.move('Nc7+');
    const fork = detectFork(c, move);
    expect(fork).not.toBeNull();
    expect(fork.targets.map((t) => t.type).sort()).toEqual(['k', 'r']);
  });

  it('extracts facts for a checking capture', () => {
    const c = new Chess('rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3');
    const move = c.move('Nxe5');
    const facts = extractMoveFacts(move);
    expect(facts).toMatchObject({ captured: 'p', piece: 'n', check: false, color: 'w', san: 'Nxe5' });
  });

  it('flags a move that allows mate in one', () => {
    // 1.f3 e5 2.g4?? Qh4#
    const c = new Chess();
    c.move('f3');
    c.move('e5');
    const move = c.move('g4');
    const facts = extractMoveFacts(move);
    expect(facts.allowedMates).toEqual(['Qh4#']);
  });

  it('measures a sacrifice along a PV', () => {
    const c = new Chess('3r2k1/8/8/8/8/8/8/3QK3 w - - 0 1');
    const before = materialDiff(c, 'w'); // queen vs rook = +4
    const m = c.move('Qd7');
    // ...Rxd7 then any quiet White move: the queen is gone for nothing.
    expect(materialSwingAlongPv(m.after, ['d8d7', 'e1e2'], 'w', before)).toBe(-9);
    // A PV too short to see the recapture can't be judged.
    expect(materialSwingAlongPv(m.after, ['d8d7'], 'w', before)).toBeNull();
  });
});
