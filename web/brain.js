// GoMatic's KataGo brain: turns a position into the network's inputs, runs a PUCT tree search on the network's answers, and
// weakens itself on purpose for the lower strengths. Runs inside brain-worker.js (so the screen never stutters); also loads in node
// for tests. Needs go.js (GoEngine) and kata.js (KataNet) loaded first.
(function (root) {
  "use strict";
  const E = root.GoEngine, PASS = -1, BLACK = 1, WHITE = 2;
  const SC = 22, GC = 19;

  // ---- network inputs (KataGo's version 7 features; ladder and pass-alive planes are left empty) ----
  // moves: the game so far as [{p, col}] (p = board point or PASS)
  function features(G, b, moves, komi, spatial, global, off, goff) {
    const N = G.N, W = G.W, pla = b.turn, opp = 3 - pla, at = (p, ch) => off + (((p / W | 0) - 1) * N + (p % W - 1)) * SC + ch;
    for (let i = 0; i < N * N * SC; i++) spatial[off + i] = 0;
    for (let i = 0; i < GC; i++) global[goff + i] = 0;
    for (const p of G.PTS) {
      spatial[at(p, 0)] = 1;
      const c = b.c[p]; if (!c) continue;
      spatial[at(p, c === pla ? 1 : 2)] = 1;
      const h = b.head[p]; let libs;
      if (b.atari(h)) libs = 1; else libs = b.liberties(p);
      if (libs <= 3) spatial[at(p, 2 + libs)] = 1;
    }
    if (b.ko >= 0) spatial[at(b.ko, 6)] = 1;
    // last five moves, only while the players alternate back from the side to move
    let exp = opp;
    for (let i = 0; i < 5; i++) {
      const m = moves[moves.length - 1 - i]; if (!m || m.col !== exp) break;
      if (m.p === PASS) global[goff + i] = 1; else spatial[at(m.p, 9 + i)] = 1;
      exp = 3 - exp;
    }
    const selfKomi = pla === WHITE ? komi : -komi;
    global[goff + 5] = selfKomi / 20;
    // Chinese rules: simple ko, area scoring, no suicide, no tax: nothing to set for those
    const last = moves[moves.length - 1];
    global[goff + 14] = last && last.p === PASS ? 1 : 0;
    // komi parity wave (area scoring)
    const even = (N * N) % 2 === 0;
    const floor = even ? Math.floor(selfKomi / 2) * 2 : Math.floor((selfKomi - 1) / 2) * 2 + 1;
    const d = Math.max(0, Math.min(2, selfKomi - floor));
    global[goff + 18] = d < 0.5 ? d : d < 1.5 ? 1 - d : d - 2;
  }

  // ---- the brain ----
  class Brain {
    constructor(net, N) { this.net = net; this.G = E.make(N); this.N = N; this.cache = new Map(); }
    // evaluate several positions at once; results cached by position (and side to move)
    async evalMany(items, profile) {
      const G = this.G, N = this.N, todo = [], out = new Array(items.length);
      items.forEach((it, i) => { const k = it.b.key() + "|" + (it.moves.length && it.moves[it.moves.length - 1].p === PASS ? "p" : "") + "|" + (profile || ""); it.k = k; const c = this.cache.get(k); if (c) out[i] = c; else todo.push(i); });
      if (todo.length) {
        const n = todo.length, sp = new Float32Array(n * N * N * SC), gl = new Float32Array(n * GC);
        todo.forEach((i, j) => features(G, items[i].b, items[i].moves, items[i].komi, sp, gl, j * N * N * SC, j * GC));
        const res = await this.net.eval(sp, gl, n, N, todo.map((i) => items[i].b.turn), profile);
        todo.forEach((i, j) => { const r = res[j]; this.cache.set(items[i].k, r); out[i] = r; });
        if (this.cache.size > 20000) this.cache.clear();
      }
      return out;
    }
    // index of board point p in the network's arrays
    idx(p) { const W = this.G.W; return ((p / W | 0) - 1) * this.N + (p % W - 1); }
    pt(i) { return this.G.pt(i % this.N, (i / this.N) | 0); }
    // legal-move priors from a network answer: softmax over legal points and pass
    priors(b, r, hist) {
      const G = this.G, area = this.N * this.N, kids = []; let mx = -1e9;
      for (const p of G.PTS) { if (b.c[p] || !b.legal(p, b.turn)) continue; if (hist && !G.legalFull(b, p, hist)) continue; const l = r.policy[this.idx(p)]; kids.push({ move: p, l }); if (l > mx) mx = l; }
      kids.push({ move: PASS, l: r.policy[area] }); if (r.policy[area] > mx) mx = r.policy[area];
      let s = 0; for (const k of kids) { k.P = Math.exp(k.l - mx); s += k.P; } for (const k of kids) k.P /= s;
      return kids;
    }
    // value of a network answer for the side to move: win chance plus a little score, in -1..1
    util(r, col) { const w = col === BLACK ? r.winBlack : 1 - r.winBlack, lead = col === BLACK ? r.leadBlack : -r.leadBlack; return 0.85 * (2 * w - 1) + 0.15 * Math.tanh(lead / 8); }

    // PUCT search: visits = how many positions to read; maxMs caps the time; batch = positions per network call
    async search(rootB, moves, komi, hist, opt) {
      const G = this.G, visits = opt.visits || 1, maxMs = opt.maxMs || 5000, batch = opt.batch || 8, t0 = Date.now();
      const prof = opt.profile; const [r0] = await this.evalMany([{ b: rootB, moves, komi }], prof);
      const root = { b: rootB, moves, col: rootB.turn, n: 1, w: this.util(r0, rootB.turn), r: r0, kids: this.priors(rootB, r0, hist).map((k) => ({ move: k.move, P: k.P, n: 0, w: 0, vl: 0, kids: null })) };
      // a little noise-free exploration; the root's own value seeds first-play urgency
      let done = 1;
      while (done < visits && Date.now() - t0 < maxMs) {
        const leaves = [];
        for (let i = 0; i < batch && done + leaves.length < visits; i++) {
          const path = [root]; let node = root, b = rootB.copy(), mv = moves.slice(), col = rootB.turn;
          while (node.kids && node.kids.length) {
            const k = this.pick(node); path.push(k); k.vl++;
            if (k.move !== PASS && !b.legal(k.move, b.turn)) { k.dead = true; break; }
            mv.push({ p: k.move, col: b.turn }); b.play(k.move); node = k;
            if (!k.kids) break;
          }
          leaves.push({ path, b, moves: mv, komi, node });
        }
        if (!leaves.length) break;
        const evs = await this.evalMany(leaves, prof);
        leaves.forEach((lf, i) => {
          const r = evs[i], node = lf.node, b = lf.b;
          let v; // value for the player who just moved into node (= opposite of b.turn)
          if (b.passes >= 2) { const a = b.area(null).diff - komi; const winB = a > 0 ? 1 : 0; v = this.util({ winBlack: winB, leadBlack: a }, 3 - b.turn); }
          else {
            if (!node.kids && !node.dead && node !== root) { node.kids = this.priors(b, r, null).map((k) => ({ move: k.move, P: k.P, n: 0, w: 0, vl: 0, kids: null })); node.r = r; }
            v = -this.util(r, b.turn);
          }
          for (let j = lf.path.length - 1; j >= 1; j--) { const nd = lf.path[j]; nd.vl--; nd.n++; nd.w += v; v = -v; }
          root.n++; done++;
        });
      }
      return root;
    }
    pick(node) {
      const sq = Math.sqrt(node.n + 1), fpu = (node.n ? -node.w / node.n : 0) - 0.25; let best = null, bv = -1e9;
      for (const k of node.kids) {
        if (k.dead) continue; const n = k.n + k.vl;
        const q = n ? (k.w - k.vl) / n : fpu, u = 1.25 * k.P * sq / (1 + n), v = q + u;
        if (v > bv) { bv = v; best = k; }
      }
      return best || node.kids[0];
    }
  }

  // ---- strength: 0..9 (fractional allowed) ----
  // Levels 0-8 play with KataGo's human network set to a real player rank (it was trained on real players' games, so "12 kyu"
  // means moves like a 12 kyu's, mistakes included): one look at the position, then a move drawn from what players of that rank
  // play there. Level 9 is the full-strength 9x9 network reading ahead. While the human network loads (or if it can't), the small
  // network stands in with a rough imitation (temperature and slips), which is not rank-calibrated.
  const TABLE = [
    { rank: "20k" }, { rank: "15k" }, { rank: "12k" }, { rank: "9k" }, { rank: "6k" }, { rank: "3k" }, { rank: "1k" }, { rank: "2d" }, { rank: "5d" },
    { max: true, visits: 400, temp: 0, slip: 0, net: "big" }];
  const STANDIN = [
    { visits: 1, temp: 1.5, slip: 0.30 }, { visits: 1, temp: 1.2, slip: 0.18 }, { visits: 1, temp: 1.0, slip: 0.10 }, { visits: 4, temp: 0.9, slip: 0.05 },
    { visits: 8, temp: 0.8, slip: 0.04 }, { visits: 16, temp: 0.5, slip: 0.02 }, { visits: 32, temp: 0.3, slip: 0 }, { visits: 64, temp: 0.12, slip: 0 },
    { visits: 160, temp: 0, slip: 0 }, { visits: 400, temp: 0, slip: 0 }];
  // strength is on the rank ladder: 0 = 20 kyu ... 19 = 1 kyu, 20 = 1 dan ... 28 = 9 dan, 29 = full strength (the 9x9 network)
  const LADDER = []; for (let k = 20; k >= 1; k--) LADDER.push(k + "k"); for (let d = 1; d <= 9; d++) LADDER.push(d + "d");
  const MAXST = LADDER.length; // 29
  const RANKS = LADDER.map((r) => r.toUpperCase()).concat(["MAX"]);
  function params(st) {
    const i = Math.max(0, Math.min(MAXST, Math.round(st)));
    if (i >= MAXST) return Object.assign({ i }, TABLE[9]);
    // the stand-in (small network, not calibrated) roughly follows the ladder too
    return { i, net: "human", profile: "rank_" + LADDER[i], visits: 1, temp: 1, slip: 0, standin: STANDIN[Math.min(8, Math.round(i / 3.2))] };
  }
  // choose the move to play from a finished search
  function choose(root, prm, rand) {
    const kids = root.kids.filter((k) => !k.dead);
    if (prm.visits <= 1 || root.n <= 2) {
      // instinct only: sample the network's own policy, leaving out the long tail of moves almost nobody would play
      let pool = kids.slice().sort((a, b) => b.P - a.P); const top = pool.length ? pool[0].P : 0;
      pool = pool.filter((k, i) => i === 0 || (k.P >= 0.01 && k.P >= top * 0.04));
      if (prm.slip && rand() < prm.slip) { pool = pool.filter((k) => k.move !== PASS).slice(1, 14); if (pool.length) return pool[(rand() * pool.length) | 0].move; }
      return sample(pool.map((k) => ({ move: k.move, wgt: k.P })), prm.temp, rand);
    }
    const ranked = kids.filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
    if (prm.slip && rand() < prm.slip) { const pool = kids.slice().sort((a, b) => b.P - a.P).filter((k) => k.move !== PASS).slice(1, 10); if (pool.length) return pool[(rand() * pool.length) | 0].move; }
    return sample(ranked.map((k) => ({ move: k.move, wgt: k.n })), prm.temp, rand);
  }
  function sample(list, temp, rand) {
    if (!list.length) return PASS;
    if (!temp || temp < 0.05) return list.reduce((a, b) => (b.wgt > a.wgt ? b : a)).move;
    const ws = list.map((m) => Math.pow(Math.max(1e-9, m.wgt), 1 / temp)); let t = ws.reduce((a, b) => a + b, 0), x = rand() * t;
    for (let i = 0; i < list.length; i++) { x -= ws[i]; if (x <= 0) return list[i].move; }
    return list[0].move;
  }
  // win chance (side to move) and score lead (black) at the root
  function summary(root) {
    const best = root.kids.filter((k) => k.n > 0).sort((a, b) => b.n - a.n)[0];
    const q = root.n > 1 && best ? (best.w / best.n) : null;
    const r = root.r; const winB = r.winBlack;
    return { winBlack: winB, leadBlack: r.leadBlack, q, visits: root.n };
  }

  root.GoBrain = { Brain, features, params, choose, summary, RANKS, TABLE, LADDER, MAXST };
})(typeof self !== "undefined" ? self : globalThis);
