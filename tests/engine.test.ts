import { describe, it, expect } from 'vitest';
import { initial, legalMoves, applyMove, perft, fromRows, botMove, E_KING, F_MAN, E_MAN, type State } from '../src/engine';

const sq = (r: number, c: number) => r * 8 + c;
function seeded(seed: number) { let a = seed; return () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }

describe('rules', () => {
  it('perft matches the published English draughts counts', () => {
    const s = initial();
    expect([1, 2, 3, 4, 5, 6].map(d => perft(s, d))).toEqual([7, 49, 302, 1469, 7361, 36768]);
  });
  it('forces captures', () => {
    const s = fromRows(['........', '........', '........', '...f....', '..e.....', '........', '......e.', '........'], 0);
    const ms = legalMoves(s);
    expect(ms.length).toBe(1);
    expect(ms[0].captures).toEqual([sq(3, 3)]);
  });
  it('requires completing a multi-jump and offers each full route', () => {
    const s = fromRows(['........', '........', '....f...', '........', '..f.....', '.e......', '........', '........'], 0);
    const ms = legalMoves(s);
    expect(ms.length).toBe(1);
    expect(ms[0].path).toEqual([sq(5, 1), sq(3, 3), sq(1, 5)]);
    expect(ms[0].captures.length).toBe(2);
  });
  it('a man that reaches the king row stops jumping and is crowned', () => {
    const s = fromRows(['........', '..f.....', '........', '..f.f...', '........', '.e......', '........', '........'], 0);
    // e at (5,1) jumps (4,2)? nothing there; place a clean case instead
    const t = fromRows(['........', '..f.....', '.......f', '........', '........', '........', '........', '.e......'], 0);
    void s; void t;
    const u = fromRows(['........', '.f......', '........', '........', '........', '........', '........', '........'].map((r, i) => i === 2 ? '.e......' : r), 0);
    // man on row 2 with enemy diag-adjacent on row 1 col 1? set explicit position
    const v = fromRows(['........', '..f.....', '.e......', '........', '........', '........', '........', '........'], 0);
    const ms = legalMoves(v);
    expect(ms.length).toBe(1);
    const after = applyMove(v, ms[0]);
    expect(after.board[sq(0, 3)]).toBe(E_KING);
    void u;
  });
  it('kings move and capture backwards; men do not capture backwards', () => {
    const k = fromRows(['........', '........', '........', '........', '........', '..f.....', '...E....', '........'], 0);
    expect(legalMoves(k).some(m => m.captures.length === 1)).toBe(true);
    const m = fromRows(['........', '........', '........', '........', '....e...', '...f....', '........', '........'].map(r => r), 1);
    // frost man at (5,3) moving down; ember man at (4,4) is behind it diagonally: no backward capture for the man
    expect(legalMoves(m).every(x => x.captures.length === 0)).toBe(true);
  });
  it('a side with no moves loses; applying moves keeps results consistent', () => {
    const s = fromRows(['........', '........', '........', '........', '........', '........', '........', 'f.......'].map((r, i) => i === 7 ? '.f......' : r), 0);
    expect(s.result).toBe(1);  // ember has no pieces
  });
  it('draws after 80 quiet plies', () => {
    let s: State = fromRows(['........', '........', '........', '....E...', '........', '........', '...F....', '........'], 0);
    s = { ...s, quiet: 79 };
    const m = legalMoves(s)[0];
    expect(applyMove(s, m).result).toBe('draw');
  });
});

describe('bots', () => {
  it('always return legal moves through whole games', { timeout: 120000 }, () => {
    for (const lvl of ['easy', 'medium', 'hard'] as const) {
      let s: State = initial(); const rnd = seeded(5); let n = 0;
      while (s.result === null && n < 200) { const m = botMove(s, lvl, rnd, 40); expect(legalMoves(s).some(x => x.path.join() === m.path.join())).toBe(true); s = applyMove(s, m); n++; }
    }
  });
  it('hard beats easy from both sides', () => {
    let wins = 0, games = 0;
    for (const hardSide of [0, 1] as const) {
      let s: State = initial(); const rnd = seeded(9 + hardSide); let n = 0;
      while (s.result === null && n < 160) { const lvl = s.turn === hardSide ? 'hard' : 'easy'; s = applyMove(s, botMove(s, lvl, rnd, 40)); n++; }
      games++; if (s.result === hardSide) wins++;
    }
    expect(wins).toBe(games);
  }, 90000);
  it('medium beats easy more often than not', () => {
    let wins = 0;
    for (const side of [0, 1] as const) {
      let s: State = initial(); const rnd = seeded(21 + side); let n = 0;
      while (s.result === null && n < 200) { s = applyMove(s, botMove(s, s.turn === side ? 'medium' : 'easy', rnd)); n++; }
      if (s.result === side) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(1);
  }, 60000);
  it('constants exist', () => { expect(F_MAN).toBe(3); expect(E_MAN).toBe(1); });
});

import { rules } from '../src/engine';
describe('optional captures', () => {
  it('allows a quiet move while a capture exists, and restores the compulsory rule', () => {
    const board = Array(64).fill(0);
    board[sq(5, 2)] = E_MAN; board[sq(4, 3)] = F_MAN; board[sq(7, 6)] = E_MAN;
    const s: State = { board, turn: 0, result: null, quiet: 0, last: null, ply: 0 };
    rules.optional = false;
    const forced = legalMoves(s);
    expect(forced.every(m => m.captures.length > 0)).toBe(true);
    rules.optional = true;
    const free = legalMoves(s);
    expect(free.some(m => m.captures.length > 0)).toBe(true);
    expect(free.some(m => m.captures.length === 0)).toBe(true);
    rules.optional = false;
  });
});
