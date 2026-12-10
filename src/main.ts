import './style.css';
import { type State, type Move, type Side, type Level, initial, legalMoves, applyMove, botMove, sideOf, isKing, EMPTY, DRAW_PLIES, rules } from './engine';
import { play, unlock, getPrefs, setMusic, setSfx } from './audio-game';

type Opp = Level | 'friend';
interface Settings { opp: Opp; side: Side; show: 'on' | 'off'; capture: 'forced' | 'optional' }
const SKEY = 'checkers.settings', TKEY = 'checkers.stats';
const settings: Settings = { opp: 'medium', side: 0, show: 'on', capture: 'forced', ...JSON.parse(localStorage.getItem(SKEY) || '{}') };
type Stat = { w: number; l: number; d: number };
const stats: Record<string, Stat> = JSON.parse(localStorage.getItem(TKEY) || '{}');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const NAME = ['Ember', 'Frost'];

let state: State = initial();
let history: State[] = [];
let selected: number | null = null;
let prefix: number[] = [];
let busy = false;
let humanSide: Side | null = 0;
let flipped = false;
let hintMove: Move | null = null;
let over = false;
let recorded: { key: string; field: 'w' | 'l' | 'd' } | null = null;
let gen = 0;                       // bumps on restart so stale bot timers stop
let session = { w: 0, l: 0, d: 0 };

const boardEl = $('board');
const isBot = (s: Side) => settings.opp !== 'friend' && s !== humanSide;
const statKey = () => `${settings.opp}-${settings.side}`;
function banner(text: string, color = '#fff') { const b = $('banner'); b.textContent = text; b.style.color = color; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

// screen position for an engine square
const pos = (i: number): [number, number] => { const r = i >> 3, c = i & 7; return flipped ? [7 - r, 7 - c] : [r, c]; };
const tf = (i: number) => { const [r, c] = pos(i); return `translate(${c * 100}%, ${r * 100}%)`; };

function newGame() {
  recorded = null;
  rules.optional = settings.capture === 'optional';
  gen++; busy = false; history = []; selected = null; prefix = []; hintMove = null; over = false;
  humanSide = settings.opp === 'friend' ? null : settings.side;
  flipped = humanSide === 1;
  state = initial();
  buildBoard(); render();
  maybeBot();
}

function buildBoard() {
  let sqs = '';
  for (let dr = 0; dr < 8; dr++) for (let dc = 0; dc < 8; dc++) {
    const r = flipped ? 7 - dr : dr, c = flipped ? 7 - dc : dc, i = r * 8 + c;
    const dark = (r + c) % 2 === 1;
    sqs += dark ? `<button class="sq dark" data-i="${i}" data-r="${dr}" data-c="${dc}" role="gridcell" aria-label="${'abcdefgh'[c]}${8 - r}"></button>` : `<div class="sq" role="presentation"></div>`;
  }
  boardEl.innerHTML = `<div class="grid" id="grid">${sqs}</div><div class="layer" id="layer" style="inset:10px;width:calc(100% - 20px);height:calc(100% - 20px)"></div>`;
}

function visualBoard(): { board: number[]; dim: Set<number> } {
  const board = state.board.slice(); const dim = new Set<number>();
  if (selected !== null && prefix.length > 1) {
    const m = matching()[0];
    const p = board[prefix[0]]; board[prefix[0]] = EMPTY; board[prefix[prefix.length - 1]] = p;
    m.captures.slice(0, prefix.length - 1).forEach(c => dim.add(c));
  }
  return { board, dim };
}
const matching = () => legalMoves(state).filter(m => prefix.length <= m.path.length && prefix.every((x, k) => m.path[k] === x));

function render() {
  const layer = $('layer'); const grid = $('grid');
  const moves = legalMoves(state);
  const humanTurn = !over && !busy && !isBot(state.turn);
  const froms = new Set(moves.map(m => m.path[0]));
  const forced = !rules.optional && moves.length > 0 && moves[0].captures.length > 0;
  const { board, dim } = visualBoard();
  // pieces
  let html = '';
  for (let i = 0; i < 64; i++) {
    const p = board[i]; if (!p) continue;
    const s = sideOf(p);
    const can = humanTurn && settings.show === 'on' && selected === null && froms.has(i);
    html += `<div class="pc ${s === 0 ? 'E' : 'F'}${isKing(p) ? ' K' : ''}${can ? ' can' : ''}${dim.has(i) ? ' dim' : ''}" data-i="${i}" style="transform:${tf(i)}"><i></i></div>`;
  }
  layer.innerHTML = html;
  // squares
  const nextSquares = new Map<number, boolean>();
  if (selected !== null) for (const m of matching()) nextSquares.set(m.path[prefix.length], m.captures.length > 0);
  grid.querySelectorAll<HTMLButtonElement>('.sq.dark').forEach(el => {
    const i = Number(el.dataset.i);
    el.className = 'sq dark'
      + (state.last && (state.last.path[0] === i || state.last.path[state.last.path.length - 1] === i) ? ' lastmove' : '')
      + (selected !== null && prefix[prefix.length - 1] === i ? ' sel' : '')
      + (settings.show === 'on' && nextSquares.has(i) ? ` dest${nextSquares.get(i) ? ' cap' : ''}` : '')
      + (hintMove && (hintMove.path[0] === i || hintMove.path[1] === i) ? ' hint' : '');
    el.disabled = !humanTurn && !over ? false : false;
  });
  // counts + status
  let e = 0, f = 0; for (const p of state.board) { if (p) (sideOf(p) === 0 ? e++ : f++); }
  $('n-E').textContent = String(e); $('n-F').textContent = String(f);
  const st = $('status');
  if (over) {
    const r = state.result;
    st.className = 'pill status';
    st.innerHTML = r === 'draw' ? 'Draw' : humanSide === null ? `<span class="disc ${r === 0 ? 'E' : 'F'}"></span> ${NAME[r as number]} wins` : r === humanSide ? 'You win!' : 'Bot wins';
  } else {
    const t = state.turn;
    const who = humanSide === null ? `${NAME[t]} to move` : isBot(t) ? 'Bot is thinking' : 'Your move';
    st.className = 'pill status' + (busy && isBot(t) ? ' thinking' : '');
    st.innerHTML = `<span class="disc ${t === 0 ? 'E' : 'F'}"></span> ${who}`;
  }
  const hl = $('hintline');
  const left = DRAW_PLIES - state.quiet;
  hl.textContent = over ? '' : hintMove ? 'Hint: see the blue squares' : forced && humanTurn ? 'Capture is compulsory' : left <= 16 ? `Draw in ${left} quiet moves` : '';
  $('undo').toggleAttribute('disabled', history.length === 0 || busy);
  $('hint').toggleAttribute('disabled', !humanTurn);
  save();
}

// ---------- resume after reload ----------
const GKEY = 'checkers.game';
function save() {
  if (over) { localStorage.removeItem(GKEY); return; }
  try { localStorage.setItem(GKEY, JSON.stringify({ state, history, opp: settings.opp, side: settings.side, capture: settings.capture })); } catch { /* storage unavailable */ }
}
function restore(): boolean {
  try {
    const raw = localStorage.getItem(GKEY); if (!raw) return false;
    const g = JSON.parse(raw);
    if (!g.state || !Array.isArray(g.state.board) || g.state.board.length !== 64) return false;
    settings.opp = g.opp; settings.side = g.side; settings.capture = g.capture ?? 'forced'; rules.optional = settings.capture === 'optional';
    gen++; busy = false; selected = null; prefix = []; hintMove = null; over = false;
    humanSide = settings.opp === 'friend' ? null : settings.side;
    flipped = humanSide === 1;
    state = g.state; history = g.history || [];
    $('menu').hidden = true; $('app').hidden = false;
    buildBoard(); render(); maybeBot();
    return true;
  } catch { localStorage.removeItem(GKEY); return false; }
}

function animateMove(m: Move, from: number, prev: State): Promise<void> {
  const layer = $('layer');
  const to = m.path[m.path.length - 1];
  const el = layer.querySelector<HTMLElement>(`.pc[data-i="${to}"]`);
  const steps = m.path.slice(from);
  const total = Math.max(1, steps.length - 1);
  const dur = 190 * total;
  // captured ghosts fade out as the mover passes
  m.captures.forEach((c, k) => {
    const g = document.createElement('div');
    const p = prev.board[c];
    g.className = `pc ${sideOf(p) === 0 ? 'E' : 'F'}${isKing(p) ? ' K' : ''} ghost`;
    g.style.transform = tf(c); g.innerHTML = '<i></i>';
    layer.appendChild(g);
    const delay = Math.max(0, (k + 0.5 - (from)) * 190);
    g.animate([{ opacity: 1, transform: tf(c) + ' scale(1)' }, { opacity: 0, transform: tf(c) + ' scale(0.4)' }], { duration: 260, delay, fill: 'forwards' }).finished.then(() => g.remove());
  });
  if (!el) return Promise.resolve();
  el.style.zIndex = '7';
  const a = el.animate(steps.map(i => ({ transform: tf(i) })), { duration: dur, easing: 'ease-in-out' });
  return a.finished.then(() => { el.style.zIndex = ''; }).catch(() => {});
}

async function doMove(m: Move, startIdx = 1) {
  const myGen = gen;
  busy = true; selected = null; prefix = []; hintMove = null;
  history.push(state);
  const prev = state;
  state = applyMove(state, m);
  render();
  const crowned = !isKing(prev.board[m.path[0]]) && isKing(state.board[m.path[m.path.length - 1]]);
  play(m.captures.length ? 'capture' : 'move');
  await animateMove(m, startIdx - 1, prev);
  if (myGen !== gen) return;
  if (crowned) { play('king'); }
  busy = false;
  if (state.result !== null) { over = true; finish(); render(); return; }
  render();
  maybeBot();
}

function maybeBot() {
  if (over || busy || !isBot(state.turn)) { render(); return; }
  busy = true; render();
  const myGen = gen;
  const think = () => {
    if (myGen !== gen) return;
    if (!$('menu').hidden) { setTimeout(think, 250); return; }
    const m = botMove(state, settings.opp as Level);
    busy = false;
    void doMove(m, 1);
  };
  setTimeout(think, 350);
}

function finish() {
  const r = state.result!;
  const key = statKey(); const st = stats[key] ?? { w: 0, l: 0, d: 0 };
  if (humanSide !== null) {
    recorded = { key, field: r === 'draw' ? 'd' : r === humanSide ? 'w' : 'l' };
    st[recorded.field]++; session[recorded.field]++;
    stats[key] = st; localStorage.setItem(TKEY, JSON.stringify(stats));
  }
  if (r === 'draw') { play('draw'); banner('Draw', '#cfc8ff'); }
  else if (humanSide !== null && r !== humanSide) { play('lose'); banner('Bot wins', '#ff7a8a'); }
  else { play('win'); banner(humanSide === null ? `${NAME[r as number]} wins!` : 'You win!', r === 0 ? '#ff7a8a' : '#9fe0ff'); }
}

// ---- input ----
boardEl.addEventListener('click', e => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sq.dark');
  if (!btn) return;
  unlock(); onSquare(Number(btn.dataset.i));
});
function onSquare(i: number) {
  if (over || busy || isBot(state.turn)) return;
  const moves = legalMoves(state);
  hintMove = null;
  const p = state.board[i];
  if (selected !== null) {
    const cand = matching();
    if (cand.some(m => m.path[prefix.length] === i)) {
      const np = prefix.concat(i);
      const done = cand.find(m => m.path.length === np.length && m.path.every((x, k) => x === np[k]));
      if (done) { void doMove(done, prefix.length); return; }
      prefix = np; play('move'); render(); return;
    }
    if (prefix.length === 1 && p !== EMPTY && sideOf(p) === state.turn && moves.some(m => m.path[0] === i)) { selected = i; prefix = [i]; play('select'); render(); return; }
    if (prefix.length === 1 && i === selected) { selected = null; prefix = []; render(); return; }
    play('illegal'); flash(prefix.length > 1 ? 'Keep jumping: pick the next landing square' : 'That piece cannot go there'); return;
  }
  if (p !== EMPTY && sideOf(p) === state.turn) {
    if (moves.some(m => m.path[0] === i)) { selected = i; prefix = [i]; play('select'); render(); return; }
    play('illegal'); flash(moves[0]?.captures.length ? 'A capture is compulsory' : 'That piece has no moves'); return;
  }
  play('illegal');
}
function flash(msg: string) { const h = $('hintline'); h.textContent = msg; }

window.addEventListener('keydown', e => {
  if (!$('menu').hidden || !$('how').hidden) { if (e.key === 'Escape') { if (!$('how').hidden) $('how').hidden = true; else if (!$('app').hidden) closeMenu(); } return; }
  if (e.key === 'Escape') { if (selected !== null && prefix.length === 1) { selected = null; prefix = []; render(); } else openMenu(); return; }
  const dirs: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (e.key in dirs) {
    e.preventDefault();
    const act = document.activeElement as HTMLElement | null;
    let r = 7, c = 0;
    if (act?.classList.contains('sq')) { r = Number(act.dataset.r); c = Number(act.dataset.c); }
    else {
      const can = boardEl.querySelector<HTMLElement>('.pc.can');
      const f = boardEl.querySelector<HTMLElement>('.sq.dark.sel') ?? (can ? boardEl.querySelector<HTMLElement>(`.sq.dark[data-i="${can.dataset.i}"]`) : null) ?? boardEl.querySelector<HTMLElement>('.sq.dark');
      f?.focus(); return;
    }
    const [dr, dc] = dirs[e.key];
    for (let k = 0; k < 8; k++) {
      r = (r + dr + 8) % 8; c = (c + dc + 8) % 8;
      const t = boardEl.querySelector<HTMLElement>(`.sq.dark[data-r="${r}"][data-c="${c}"]`);
      if (t) { t.focus(); break; }
      if (dr === 0) { /* same row: keep stepping columns */ } else { /* vertical: keep stepping rows */ }
    }
  }
});

$('undo').addEventListener('click', () => {
  if (!history.length || busy) return;
  if (over && recorded) { stats[recorded.key][recorded.field]--; session[recorded.field]--; localStorage.setItem(TKEY, JSON.stringify(stats)); }
  recorded = null;
  gen++; busy = false; over = false; selected = null; prefix = []; hintMove = null;
  let prev: State | undefined;
  do { prev = history.pop(); } while (prev && history.length && isBot(prev.turn));
  if (prev) { state = prev; }
  render(); maybeBot();
});
$('hint').addEventListener('click', () => {
  if (busy || over || isBot(state.turn)) return;
  hintMove = botMove(state, 'hard', Math.random, 400); selected = null; prefix = []; play('select'); render();
});
let confirmTimer = 0;
$('restart').addEventListener('click', () => {
  play('click');
  const b = $('restart');
  const reset = () => { clearTimeout(confirmTimer); confirmTimer = 0; b.textContent = '↻ New'; };
  if (!over && history.length && !confirmTimer) { b.textContent = 'Tap again'; confirmTimer = window.setTimeout(reset, 2500); return; }
  reset(); newGame();
});
$('menu-btn').addEventListener('click', () => openMenu());

// ---- menu ----
function seg(id: string, key: keyof Settings, parse: (v: string) => unknown = v => v) {
  const el = $(id);
  const sync = () => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(String(settings[key]) === b.dataset.v)));
  el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; (settings as unknown as Record<string, unknown>)[key] = parse(b.dataset.v!); play('click'); refreshMenu(); });
  return sync;
}
const syncs = [seg('seg-opp', 'opp'), seg('seg-side', 'side', v => Number(v)), seg('seg-rule', 'show'), seg('seg-capture', 'capture')];
function refreshMenu() {
  syncs.forEach(f => f());
  $('side-wrap').hidden = settings.opp === 'friend';
  const st = stats[statKey()];
  $('records').textContent = settings.opp === 'friend' ? 'Hot-seat: pass the device back and forth.' : st ? `Your record here: ${st.w} won · ${st.d} drawn · ${st.l} lost` : 'No games against this bot yet.';
  const pr = getPrefs();
  $('music').setAttribute('aria-pressed', String(pr.music)); $('sfx').setAttribute('aria-pressed', String(pr.sfx));
  $('snd').setAttribute('aria-pressed', String(pr.music || pr.sfx));
  localStorage.setItem(SKEY, JSON.stringify(settings));
}
let snapshot = '';
function openMenu() {
  const live = !$('app').hidden;
  if (live && $('menu').hidden === true) snapshot = JSON.stringify(settings);
  if (live && !snapshot) snapshot = JSON.stringify(settings);
  refreshMenu();
  $('resume').hidden = !live;
  $('play').textContent = live ? 'New game with these settings' : 'Play';
  $('play').classList.toggle('primary', !live);
  $('menu').hidden = false; $(live ? 'resume' : 'play').focus();
}
function closeMenu() {
  if (snapshot) Object.assign(settings, JSON.parse(snapshot));
  snapshot = '';
  $('menu').hidden = true; localStorage.setItem(SKEY, JSON.stringify(settings)); render();
}
$('resume').addEventListener('click', () => { play('click'); closeMenu(); });
$('play').addEventListener('click', () => { unlock(); play('click'); snapshot = ''; $('menu').hidden = true; $('app').hidden = false; newGame(); localStorage.setItem('checkers.seenHow', '1'); });
$('how-btn').addEventListener('click', () => { $('how').hidden = false; });
$('how-close').addEventListener('click', () => { $('how').hidden = true; });
$('music').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); refreshMenu(); });
$('sfx').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); play('click'); refreshMenu(); });
$('snd').addEventListener('click', () => { unlock(); const on = getPrefs().music || getPrefs().sfx; setMusic(!on); setSfx(!on); refreshMenu(); });

if (!restore()) openMenu();
if (!localStorage.getItem('checkers.seenHow')) $('how').hidden = false;
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
void sleep;
(window as unknown as Record<string, unknown>).__checkers = { get state() { return state; }, get busy() { return busy; }, onSquare, newGame, settings };
