// GoMatic's rules and its opponent. Plain script: the page loads it as window.GoEngine, node loads it with require() for tests.
// 9x9 board kept inside an 11x11 frame of edge points so no move ever needs a bounds check.
// Chains are circular linked lists with pseudo-liberty counts plus the sum and sum of squares of the liberty points, which tells
// "exactly one real liberty" (atari) in constant time: libs * sumSq == sum * sum.
(function (root) {
  "use strict";
  const made = {};
  // the engine for one board size (9, 13 or 19); every size gets its own tables
  function make(N) {
  if (made[N]) return made[N];
  const W = N + 2, SZ = W * W, PASS = -1;
  const EMPTY = 0, BLACK = 1, WHITE = 2, EDGE = 3;
  const DIRS = [-W, 1, W, -1], DIAG = [-W - 1, -W + 1, W - 1, W + 1];
  const PTS = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) PTS.push((y + 1) * W + x + 1);
  const xy = (p) => [p % W - 1, (p / W | 0) - 1], pt = (x, y) => (y + 1) * W + x + 1;
  const opp = (c) => 3 - c;
  // line from the nearest edge (1 = first line)
  const LINE = new Int8Array(SZ); for (const p of PTS) { const [x, y] = xy(p); LINE[p] = Math.min(x, y, N - 1 - x, N - 1 - y) + 1; }
  // position hashing for the no-repeat (superko) rule
  let seed = 12345; const rnd26 = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed & 0x3ffffff; };
  const ZLO = [null, new Int32Array(SZ), new Int32Array(SZ)], ZHI = [null, new Int32Array(SZ), new Int32Array(SZ)];
  for (let c = 1; c <= 2; c++) for (let p = 0; p < SZ; p++) { ZLO[c][p] = rnd26(); ZHI[c][p] = rnd26(); }
  const ZTURN = rnd26();

  class Board {
    constructor() {
      this.c = new Uint8Array(SZ); this.head = new Int16Array(SZ); this.next = new Int16Array(SZ); this.size = new Int16Array(SZ);
      this.libs = new Int16Array(SZ); this.lsum = new Int32Array(SZ); this.lsq = new Int32Array(SZ);
      this.c.fill(EDGE); for (const p of PTS) this.c[p] = EMPTY;
      this.ko = -1; this.turn = BLACK; this.passes = 0; this.caps = [0, 0, 0]; this.lo = 0; this.hi = 0; this.moves = 0; this.last = PASS;
    }
    copy() { const b = new Board(); b.set(this); return b; }
    set(o) {
      this.c.set(o.c); this.head.set(o.head); this.next.set(o.next); this.size.set(o.size); this.libs.set(o.libs); this.lsum.set(o.lsum); this.lsq.set(o.lsq);
      this.ko = o.ko; this.turn = o.turn; this.passes = o.passes; this.caps = o.caps.slice(); this.lo = o.lo; this.hi = o.hi; this.moves = o.moves; this.last = o.last;
    }
    key() { return (this.hi * 67108864 + this.lo) + (this.turn === WHITE ? 0.5 : 0); }
    atari(h) { return this.libs[h] * this.lsq[h] === this.lsum[h] * this.lsum[h]; }
    // the one real liberty of a chain in atari
    atariLib(h) { return this.lsum[h] / this.libs[h]; }
    addLib(h, p) { this.libs[h]++; this.lsum[h] += p; this.lsq[h] += p * p; }
    remLib(h, p) { this.libs[h]--; this.lsum[h] -= p; this.lsq[h] -= p * p; }
    // cheap legality (simple ko only; the game also checks repeats with legalFull)
    legal(p, col) {
      if (p === PASS) return true;
      const c = this.c; if (c[p] !== EMPTY || p === this.ko) return false;
      for (let i = 0; i < 4; i++) {
        const q = p + DIRS[i], v = c[q];
        if (v === EMPTY) return true;
        if (v === col) { if (!this.atari(this.head[q])) return true; }
        else if (v !== EDGE) { if (this.atari(this.head[q])) return true; }
      }
      return false;
    }
    // an own eye (or close enough) that a random player shouldn't fill
    eyeish(p, col) {
      const c = this.c;
      for (let i = 0; i < 4; i++) { const v = c[p + DIRS[i]]; if (v !== col && v !== EDGE) return false; }
      let foe = 0, edge = 0;
      for (let i = 0; i < 4; i++) { const v = c[p + DIAG[i]]; if (v === EDGE) edge++; else if (v === opp(col)) foe++; }
      return edge ? foe === 0 : foe <= 1;
    }
    merge(a, b) {
      if (this.size[a] < this.size[b]) { const t = a; a = b; b = t; }
      let s = b; do { this.head[s] = a; s = this.next[s]; } while (s !== b);
      const t = this.next[a]; this.next[a] = this.next[b]; this.next[b] = t;
      this.size[a] += this.size[b]; this.libs[a] += this.libs[b]; this.lsum[a] += this.lsum[b]; this.lsq[a] += this.lsq[b];
      return a;
    }
    remove(h) {
      const c = this.c, col = c[h]; let s = h, n = 0;
      do {
        c[s] = EMPTY; this.lo ^= ZLO[col][s]; this.hi ^= ZHI[col][s]; n++;
        for (let i = 0; i < 4; i++) { const q = s + DIRS[i], v = c[q]; if (v === BLACK || v === WHITE) this.addLib(this.head[q], s); }
        s = this.next[s];
      } while (s !== h);
      return n;
    }
    // play a legal move for the side to move; returns the number of stones captured
    play(p) {
      const col = this.turn; this.moves++; this.last = p;
      this.lo ^= ZTURN;
      if (p === PASS) { this.passes++; this.ko = -1; this.turn = opp(col); return 0; }
      this.passes = 0;
      const c = this.c, foe = opp(col);
      c[p] = col; this.head[p] = p; this.next[p] = p; this.size[p] = 1; this.libs[p] = 0; this.lsum[p] = 0; this.lsq[p] = 0;
      this.lo ^= ZLO[col][p]; this.hi ^= ZHI[col][p];
      for (let i = 0; i < 4; i++) {
        const q = p + DIRS[i], v = c[q];
        if (v === EMPTY) this.addLib(p, q); else if (v !== EDGE) this.remLib(this.head[q], p);
      }
      let h = p;
      for (let i = 0; i < 4; i++) { const q = p + DIRS[i]; if (c[q] === col && this.head[q] !== h) h = this.merge(h, this.head[q]); }
      let caps = 0, capPt = -1;
      for (let i = 0; i < 4; i++) {
        const q = p + DIRS[i];
        if (c[q] === foe && this.libs[this.head[q]] === 0) { capPt = q; caps += this.remove(this.head[q]); }
      }
      h = this.head[p];
      this.ko = (caps === 1 && this.size[h] === 1 && this.libs[h] === 1) ? capPt : -1;
      this.caps[col] += caps; this.turn = foe;
      return caps;
    }
    // stones of a chain as a list
    chain(p) { const out = []; const h = this.head[p]; let s = h; do { out.push(s); s = this.next[s]; } while (s !== h); return out; }
    // real liberties of the chain at p
    liberties(p) {
      const seen = new Set();
      for (const s of this.chain(p)) for (let i = 0; i < 4; i++) { const q = s + DIRS[i]; if (this.c[q] === EMPTY) seen.add(q); }
      return seen.size;
    }
    // territory score (GoMatic's rules since 2026-12-01): surrounded empty points (dead stones' points included) plus prisoners
    // (stones captured during play plus the other side's dead stones); black minus white, no komi
    territory(dead) {
      const a = this.area(dead); let bT = 0, wT = 0, bD = 0, wD = 0;
      for (const p of PTS) {
        const isDead = dead && dead.has(p), c = this.c[p];
        if (isDead) { if (c === BLACK) wD++; else if (c === WHITE) bD++; }
        if (c === EMPTY || isDead) { if (a.own[p] > 0) bT++; else if (a.own[p] < 0) wT++; }
      }
      const bP = this.caps[BLACK] + bD, wP = this.caps[WHITE] + wD;
      return { diff: bT + bP - (wT + wP), bT, wT, bP, wP, black: bT + bP, white: wT + wP, own: a.own };
    }
    // area score (stones + surrounded empty points), black minus white, no komi; dead = set of points to treat as removed
    area(dead) {
      const c = this.c.slice(); if (dead) for (const p of dead) c[p] = EMPTY;
      const own = new Int8Array(SZ), seen = new Uint8Array(SZ); let b = 0, w = 0;
      for (const p of PTS) {
        if (c[p] === BLACK) { b++; own[p] = 1; continue; } if (c[p] === WHITE) { w++; own[p] = -1; continue; }
        if (seen[p]) continue;
        const reg = [], st = [p]; let tb = false, tw = false; seen[p] = 1;
        while (st.length) {
          const s = st.pop(); reg.push(s);
          for (let i = 0; i < 4; i++) {
            const q = s + DIRS[i], v = c[q];
            if (v === EMPTY && !seen[q]) { seen[q] = 1; st.push(q); } else if (v === BLACK) tb = true; else if (v === WHITE) tw = true;
          }
        }
        if (tb && !tw) { b += reg.length; for (const s of reg) own[s] = 1; } else if (tw && !tb) { w += reg.length; for (const s of reg) own[s] = -1; }
      }
      return { diff: b - w, black: b, white: w, own };
    }
  }

  // ---------- the opponent: Monte Carlo tree search with all-moves-as-first (RAVE) statistics ----------
  // random game to the end from b (modified in place); records the moves played; returns black's area minus white's (no komi)
  const MAXP = Math.round(N * N * 2.7), NN = N * N;
  function playout(b, mv, mc, rand) {
    let n = 0;
    while (b.passes < 2 && n < MAXP) {
      const col = b.turn; let chosen = PASS;
      // a little sense: capture a chain the last move left in atari, or save an own chain the last move put in atari
      const last = b.last;
      if (last !== PASS && rand() < 0.75) {
        for (let i = 0; i < 4 && chosen === PASS; i++) {
          const q = last + DIRS[i], v = b.c[q];
          if (v === opp(col) || v === col) {
            const h = b.head[q];
            if (b.atari(h)) { const l = b.atariLib(h); if (b.legal(l, col) && !b.eyeish(l, col) && (v === opp(col) || selfOk(b, l, col))) chosen = l; }
          }
        }
        if (chosen === PASS && b.c[last] !== EMPTY && b.c[last] === opp(col)) {
          const h = b.head[last]; if (b.atari(h)) { const l = b.atariLib(h); if (b.legal(l, col)) chosen = l; }
        }
      }
      if (chosen === PASS) {
        const start = (rand() * NN) | 0;
        for (let k = 0; k < NN; k++) {
          const p = PTS[(start + k) % NN];
          if (b.c[p] !== EMPTY || !b.legal(p, col) || b.eyeish(p, col)) continue;
          if (!selfOk(b, p, col) && rand() < 0.9) continue;
          chosen = p; break;
        }
      }
      mv.push(chosen); mc.push(col); b.play(chosen); n++;
    }
    return b.area(null);
  }
  // false when p would put a chain of 2+ own stones into atari (a classic random-player blunder)
  function selfOk(b, p, col) {
    let libs = 0, big = 0;
    for (let i = 0; i < 4; i++) {
      const q = p + DIRS[i], v = b.c[q];
      if (v === EMPTY) libs++;
      else if (v === col) { const h = b.head[q]; big += b.size[h]; if (!b.atari(h)) libs += 2; }
      else if (v !== EDGE && b.atari(b.head[q])) libs += 2;
    }
    return libs >= 2 || big === 0;
  }

  class Node {
    constructor(move, col, parent) { this.move = move; this.col = col; this.parent = parent; this.kids = null; this.n = 0; this.w = 0; this.rn = 0; this.rw = 0; }
  }

  // one search, run a slice at a time so the screen keeps moving: s = new Search(board, history, {sims, komi}); s.step(ms) until s.done
  class Search {
    constructor(board, history, opt) {
      this.root = board.copy(); this.hist = history; this.komi = opt.komi; this.target = opt.sims; this.maxMs = opt.maxMs || 8000;
      this.me = board.turn; this.tree = new Node(PASS, opp(board.turn), null); this.sims = 0; this.done = false; this.t0 = 0; this.spent = 0;
      this.own = new Float32Array(SZ); this.work = new Board(); this.mv = []; this.mc = [];
      this.seenB = new Uint8Array(SZ + 1); this.seenW = new Uint8Array(SZ + 1);
      let s = opt.seed || (Date.now() & 0xffff) + 1; this.rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      this.expand(this.tree, this.root, true);
    }
    expand(node, b, isRoot) {
      const col = b.turn, kids = [];
      for (const p of PTS) {
        if (b.c[p] !== EMPTY || !b.legal(p, col) || b.eyeish(p, col)) continue;
        if (isRoot && !legalFull(b, p, this.hist)) continue;
        const k = new Node(p, col, node);
        // prior knowledge as virtual games: edge moves early are poor, saving or capturing a chain in atari is good
        const ln = LINE[p];
        if (ln === 1) { k.n = 10; k.w = 2; } else if (ln === 2 && b.moves < 10) { k.n = 10; k.w = 4; }
        for (let i = 0; i < 4; i++) {
          const q = p + DIRS[i], v = b.c[q];
          if ((v === BLACK || v === WHITE) && b.atari(b.head[q])) { k.n += 10; k.w += 9; break; }
        }
        if (!selfOk(b, p, col)) { k.n += 10; k.w += 1; }
        kids.push(k);
      }
      const ps = new Node(PASS, col, node); ps.n = 10; ps.w = b.passes ? 5 : 1; kids.push(ps);
      node.kids = kids;
    }
    select(node) {
      let best = null, bv = -1; const lnN = Math.log(node.n + 1);
      for (const k of node.kids) {
        let v;
        if (k.n === 0 && k.rn === 0) v = 1.1 + this.rand() * 0.01;
        else {
          const q = k.n ? k.w / k.n : 0.5, r = k.rn ? k.rw / k.rn : q;
          const beta = k.rn / (k.rn + k.n + k.rn * k.n / 2500 + 1e-9);
          v = (1 - beta) * q + beta * r + 0.25 * Math.sqrt(lnN / (k.n + 1));
        }
        if (v > bv) { bv = v; best = k; }
      }
      return best;
    }
    sim() {
      const b = this.work; b.set(this.root); const mv = this.mv, mc = this.mc; mv.length = 0; mc.length = 0;
      const path = [this.tree]; let node = this.tree;
      while (node.kids && node.kids.length) {
        const k = this.select(node);
        if (k.move !== PASS && !b.legal(k.move, b.turn)) { k.n += 1; break; }
        mv.push(k.move); mc.push(b.turn); b.play(k.move); path.push(k); node = k;
        if (b.passes >= 2) break;
        if (k.n < 2 && k.parent !== this.tree) break;
        if (!k.kids) { this.expand(k, b, false); break; }
      }
      const depth = mv.length;
      const res = b.passes >= 2 ? b.area(null) : playout(b, mv, mc, this.rand);
      const score = res.diff - this.komi; const winner = score > 0 ? BLACK : WHITE;
      for (const p of PTS) this.own[p] += res.own[p];
      // tree statistics
      for (const nd of path) { nd.n++; if (nd.col === winner) nd.w++; }
      // all-moves-as-first: walk back over the moves, marking each point by who played there later in this game
      const sb = this.seenB, sw = this.seenW; sb.fill(0); sw.fill(0);
      let pi = path.length - 1;
      for (let i = mv.length - 1; i >= -1; i--) {
        if (i >= 0) { const p = mv[i]; if (p !== PASS) (mc[i] === BLACK ? sb : sw)[p] = 1; }
        // node path[k] sits after k moves; update its children once every move from index k onward is marked
        while (pi >= 0 && pi > i && pi <= depth) {
          const nd = path[pi];
          if (nd.kids) {
            const toMove = opp(nd.col), seen = toMove === BLACK ? sb : sw;
            for (const k of nd.kids) if (k.move !== PASS && seen[k.move]) { k.rn++; if (toMove === winner) k.rw++; }
          }
          pi--;
        }
      }
      this.sims++;
    }
    step(ms) {
      const t = performance.now(); if (!this.t0) this.t0 = t;
      while (!this.done && performance.now() - t < ms) {
        for (let i = 0; i < 16 && this.sims < this.target; i++) this.sim();
        if (this.sims >= this.target || this.spent + (performance.now() - t) > this.maxMs) this.done = true;
      }
      this.spent += performance.now() - t;
      return this.done;
    }
    run() { while (!this.done) this.step(1e9); return this; }
    ranked() { return this.tree.kids.filter((k) => k.n > 0).map((k) => ({ move: k.move, n: k.n, win: k.w / k.n })).sort((a, b) => b.n - a.n); }
    // chance the side to move wins, from the most visited move
    winrate() { const r = this.ranked(); return r.length ? r[0].win : 0.5; }
    // average owner of each point (+1 black, -1 white)
    ownership() { const o = new Float32Array(SZ); for (const p of PTS) o[p] = this.own[p] / Math.max(1, this.sims); return o; }
  }

  // full legality: simple rules plus "a move may not repeat an earlier whole-board position" (superko)
  function legalFull(b, p, hist) {
    if (p === PASS) return true;
    if (!b.legal(p, b.turn)) return false;
    if (!hist) return true;
    const t = b.copy(); t.play(p); return !hist.has(t.key());
  }

  // stones the side owning the area most likely can't save, from a search's ownership estimate
  function deadStones(b, own) {
    const dead = new Set(), seen = new Set();
    for (const p of PTS) {
      if (b.c[p] === EMPTY || seen.has(p)) continue;
      const ch = b.chain(p); ch.forEach((s) => seen.add(s));
      const sign = b.c[p] === BLACK ? 1 : -1; let avg = 0; for (const s of ch) avg += own[s] * sign; avg /= ch.length;
      if (avg < -0.2) ch.forEach((s) => dead.add(s));
    }
    return dead;
  }

  // ---------- opponent strength ----------
  // strength runs 0..9 (fractional in adaptive mode). sims = games played out per move; temp = how loosely it picks among good moves;
  // slip = chance of a plausible-but-loose move (human-looking mistakes at the low end)
  function params(st) {
    const k = Math.max(0, Math.min(9, st)) / 9;
    return { sims: Math.round(60 * Math.pow(500, k)), temp: Math.max(0, 1.7 * (1 - k * 1.15)), slip: Math.max(0, 0.22 * (1 - k * 1.6)) };
  }
  function pick(search, st, rand) {
    const r = search.ranked(); if (!r.length) return PASS;
    const L = params(st);
    if (L.slip && rand() < L.slip) { const pool = r.slice(0, Math.min(8, r.length)); return pool[(rand() * pool.length) | 0].move; }
    if (L.temp < 0.05) return r[0].move;
    const ws = r.map((m) => Math.pow(m.n, 1 / L.temp)); let tot = ws.reduce((a, b) => a + b, 0), x = rand() * tot;
    for (let i = 0; i < r.length; i++) { x -= ws[i]; if (x <= 0) return r[i].move; }
    return r[0].move;
  }
  // nothing useful left to play: every legal move is inside settled ground
  function settled(b, own) {
    const col = b.turn;
    for (const p of PTS) {
      if (b.c[p] !== EMPTY || !b.legal(p, col) || b.eyeish(p, col)) continue;
      if (Math.abs(own[p]) < 0.85) return false;
    }
    return true;
  }

  return (made[N] = { N, W, SZ, PASS, EMPTY, BLACK, WHITE, EDGE, DIRS, PTS, LINE, xy, pt, opp, Board, Search, legalFull, deadStones, params, pick, settled, playout });
  }
  // the ten fixed levels and a rough rank for any strength (the light engine tops out around a mid-kyu player)
  const LEVELS = ["NOVICE", "BEGINNER", "LEARNER", "CASUAL", "CLUB", "SOLID", "STRONG", "EXPERT", "MASTER", "MAXIMUM"];
  const rank = (st) => Math.round(30 - Math.max(0, Math.min(9, st)) * 2.6) + "K";
  const api = { make, LEVELS, rank, PASS: -1, EMPTY: 0, BLACK: 1, WHITE: 2 };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GoEngine = api;
})(typeof self !== "undefined" ? self : this);
