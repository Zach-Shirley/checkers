// American checkers (English draughts): 8x8, men move and capture forward, kings one step either way,
// captures are compulsory, multi-jumps must be completed, a man that reaches the far row ends its turn.
// Pure logic, no DOM.
export type Side = 0 | 1;               // 0 = Ember (moves up the screen, goes first), 1 = Frost (moves down)
export const EMPTY = 0, E_MAN = 1, E_KING = 2, F_MAN = 3, F_KING = 4;
export const sideOf = (p: number): Side => (p === E_MAN || p === E_KING ? 0 : 1);
export const isKing = (p: number) => p === E_KING || p === F_KING;
export const other = (s: Side): Side => (s === 0 ? 1 : 0);

export interface Move { path: number[]; captures: number[] }   // path = start, each landing square; captures = jumped squares
export interface State {
  board: number[];            // 64 squares, index = row * 8 + col
  turn: Side;
  result: Side | 'draw' | null;
  quiet: number;              // plies since a capture or a man move
  last: Move | null;
  ply: number;
}
const rc = (i: number) => [i >> 3, i & 7] as const;
const sq = (r: number, c: number) => r * 8 + c;
const inB = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
export const DRAW_PLIES = 80;

export function initial(): State {
  const board = Array(64).fill(EMPTY);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) board[sq(r, c)] = F_MAN;
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) board[sq(r, c)] = E_MAN;
  return { board, turn: 0, result: null, quiet: 0, last: null, ply: 0 };
}
export function fromRows(rows: string[], turn: Side = 0): State {
  // rows: 8 strings of 8 chars: . empty, e/E ember man/king, f/F frost man/king
  const board = Array(64).fill(EMPTY);
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    const v = { '.': 0, e: E_MAN, E: E_KING, f: F_MAN, F: F_KING }[ch as 'e'];
    board[sq(r, c)] = v ?? 0;
  }));
  const s: State = { board, turn, result: null, quiet: 0, last: null, ply: 0 };
  s.result = computeResult(s);
  return s;
}

function dirs(p: number): [number, number][] {
  if (isKing(p)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return sideOf(p) === 0 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}
const crowns = (p: number, r: number) => (p === E_MAN && r === 0) || (p === F_MAN && r === 7);

function jumpsFrom(board: number[], start: number, piece: number, side: Side, path: number[], caps: number[], out: Move[]) {
  const [r, c] = rc(path[path.length - 1]);
  let any = false;
  for (const [dr, dc] of dirs(piece)) {
    const mr = r + dr, mc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
    if (!inB(lr, lc)) continue;
    const mid = sq(mr, mc), land = sq(lr, lc);
    const mp = board[mid];
    if (mp === EMPTY || sideOf(mp) === side || caps.includes(mid)) continue;
    if (board[land] !== EMPTY && land !== start) continue;
    any = true;
    const np = path.concat(land), nc = caps.concat(mid);
    if (crowns(piece, lr)) out.push({ path: np, captures: nc });   // promotion ends the jump
    else jumpsFrom(board, start, piece, side, np, nc, out);
  }
  if (!any && caps.length) out.push({ path: path.slice(), captures: caps.slice() });
}

/** House rule: when `optional` is true a capture does not have to be taken. Default is the standard compulsory rule. */
export const rules = { optional: false };
export function legalMoves(s: State): Move[] {
  if (s.result !== null) return [];
  const jumps: Move[] = [], steps: Move[] = [];
  for (let i = 0; i < 64; i++) {
    const p = s.board[i];
    if (p === EMPTY || sideOf(p) !== s.turn) continue;
    jumpsFrom(s.board, i, p, s.turn, [i], [], jumps);
    if (jumps.length && !rules.optional) continue;
    const [r, c] = rc(i);
    for (const [dr, dc] of dirs(p)) {
      const nr = r + dr, nc = c + dc;
      if (inB(nr, nc) && s.board[sq(nr, nc)] === EMPTY) steps.push({ path: [i, sq(nr, nc)], captures: [] });
    }
  }
  return rules.optional ? jumps.concat(steps) : jumps.length ? jumps : steps;
}
// jumps collected for earlier pieces must not be hidden by a later piece with no jumps: handled since steps are only used when jumps is empty.

function computeResult(s: State): State['result'] {
  const probe = { ...s, result: null as State['result'] };
  if (legalMoves(probe).length === 0) return other(s.turn);
  if (s.quiet >= DRAW_PLIES) return 'draw';
  return null;
}

export function applyMove(s: State, m: Move): State {
  const board = s.board.slice();
  const from = m.path[0], to = m.path[m.path.length - 1];
  let p = board[from];
  const wasMan = !isKing(p);
  board[from] = EMPTY;
  for (const c of m.captures) board[c] = EMPTY;
  if (crowns(p, to >> 3)) p = p === E_MAN ? E_KING : F_KING;
  board[to] = p;
  const ns: State = { board, turn: other(s.turn), result: null, quiet: m.captures.length || wasMan ? 0 : s.quiet + 1, last: m, ply: s.ply + 1 };
  ns.result = computeResult(ns);
  return ns;
}

export function perft(s: State, depth: number): number {
  if (depth === 0) return 1;
  const ms = legalMoves(s);
  if (depth === 1) return ms.length;
  let n = 0; for (const m of ms) n += perft(applyMove(s, m), depth - 1);
  return n;
}

// ---------- bot ----------
export type Level = 'easy' | 'medium' | 'hard';
const MAN = 100, KING = 165;

export function evaluate(s: State, me: Side): number {
  // terminal
  if (s.result === 'draw') return 0;
  if (s.result !== null) return s.result === me ? 100000 : -100000;
  let v = 0, myPieces = 0, opPieces = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.board[i];
    if (p === EMPTY) continue;
    const side = sideOf(p), r = i >> 3, c = i & 7;
    let x: number;
    if (isKing(p)) {
      x = KING + (3.5 - Math.abs(3.5 - c)) * 2 + (3.5 - Math.abs(3.5 - r)) * 2;
    } else {
      const adv = side === 0 ? 7 - r : r;       // rows advanced
      x = MAN + adv * 4 + (adv === 0 ? 8 : 0)   // keep the back row a little longer
        + ((c === 0 || c === 7) ? -2 : (3.5 - Math.abs(3.5 - c)) * 1.2);
    }
    if (side === me) { v += x; myPieces++; } else { v -= x; opPieces++; }
  }
  // when ahead, trade down; when behind, avoid it
  if (myPieces + opPieces > 0) v += (v / (myPieces + opPieces)) * 0.15;
  // mobility
  const mob = legalMoves(s).length;
  v += (s.turn === me ? mob : -mob) * 1.5;
  return v;
}

function search(s: State, depth: number, alpha: number, beta: number, me: Side, deadline: number, ctl: { stop: boolean; n: number }, ply: number): number {
  if (s.result !== null) return evaluate(s, me) + (s.result !== 'draw' ? (s.result === me ? -ply : ply) : 0);
  if (depth === 0) {
    // extend through forced captures so we do not evaluate mid-exchange
    const ms0 = legalMoves(s);
    if (ms0.length && ms0[0].captures.length && ply < 40) depth = 1; else return evaluate(s, me);
  }
  if ((++ctl.n & 255) === 0 && Date.now() > deadline) ctl.stop = true;
  if (ctl.stop) return 0;
  const ms = legalMoves(s);
  const maximizing = s.turn === me;
  let best = maximizing ? -Infinity : Infinity;
  for (const m of ms) {
    const v = search(applyMove(s, m), depth - 1, alpha, beta, me, deadline, ctl, ply + 1);
    if (maximizing) { if (v > best) best = v; if (best > alpha) alpha = best; } else { if (v < best) best = v; if (best < beta) beta = best; }
    if (alpha >= beta) break;
  }
  return best;
}

export function botMove(s: State, level: Level, rnd: () => number = Math.random, budgetMs = 700): Move {
  const ms = legalMoves(s);
  if (ms.length === 1) return ms[0];
  if (level === 'easy') {
    // grabs captures when forced (rules), otherwise mostly random; sometimes one-ply greedy
    if (rnd() < 0.25) {
      let bestV = -Infinity, bm = ms[0];
      for (const m of ms) { const v = evaluate(applyMove(s, m), s.turn) + rnd() * 30; if (v > bestV) { bestV = v; bm = m; } }
      return bm;
    }
    return ms[Math.floor(rnd() * ms.length)];
  }
  const maxDepth = level === 'medium' ? 4 : 14;
  const deadline = Date.now() + (level === 'medium' ? 300 : budgetMs);
  let best = ms[Math.floor(rnd() * ms.length)];
  let ordered = ms.slice();
  for (let d = 1; d <= maxDepth; d++) {
    const ctl = { stop: false, n: 0 };
    let cur = ordered[0], curV = -Infinity, alpha = -Infinity;
    const scored: [Move, number][] = [];
    for (const m of ordered) {
      const v = search(applyMove(s, m), d - 1, alpha, Infinity, s.turn, deadline, ctl, 1) + (level === 'medium' ? (rnd() - 0.5) * 12 : rnd() * 0.01);
      if (ctl.stop) break;
      scored.push([m, v]);
      if (v > curV) { curV = v; cur = m; }
      if (v > alpha) alpha = v;
    }
    if (ctl.stop) break;
    best = cur;
    ordered = scored.sort((a, b) => b[1] - a[1]).map(x => x[0]);
    if (curV > 90000) break;
  }
  return best;
}
