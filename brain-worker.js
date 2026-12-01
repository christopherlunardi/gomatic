// GoMatic's brain in its own thread: loads the KataGo networks, then answers the page's questions (pick a move, count the board,
// give a hint) without ever making the screen stutter. Messages in: {id, type, ...}; out: {id, ...} answers and {type:"status"} news.
importScripts("go.js", "kata.js", "brain.js");
const NETS = {
  // the small network: quick to load and fast everywhere; used for the lower strengths and while the big one loads
  small: { files: ["nets/g170-b6c96.bin.gz"], name: "SMALL" },
  // KataGo's human network: plays like a real player of a chosen rank (about 99 MB, split in parts so every host accepts it)
  human: { files: [0, 1, 2, 3].map((i) => "nets/b18c384nbt-humanv0.part" + i), name: "HUMAN" },
  // the 9x9 specialist: full strength, also as big; loaded only when needed (top level, hints, counting)
  big: { files: ["nets/kata9x9-b18c384nbt.part0", "nets/kata9x9-b18c384nbt.part1", "nets/kata9x9-b18c384nbt.part2", "nets/kata9x9-b18c384nbt.part3"], name: "BIG" },
};
const S = { backend: null, nets: {}, loading: {}, brains: {}, failed: {} };
const post = (m) => self.postMessage(m);
const status = (extra) => post(Object.assign({ type: "status", backend: S.backend, ready: Object.keys(S.nets), failed: Object.keys(S.failed) }, extra || {}));

async function fetchParts(files, onProgress) {
  const sizes = [], bufs = []; let got = 0, total = 0;
  for (const f of files) {
    const r = await fetch(f); if (!r.ok) throw new Error(f + " " + r.status);
    total += +(r.headers.get("content-length") || 0);
    const rd = r.body.getReader(), chunks = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; got += value.length; onProgress(got, total); }
    const buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; } bufs.push(buf); sizes.push(n);
  }
  const all = new Uint8Array(sizes.reduce((a, b) => a + b, 0)); let o = 0; for (const b of bufs) { all.set(b, o); o += b.length; }
  return all;
}
function loadNet(which) {
  if (S.nets[which]) return Promise.resolve(S.nets[which]);
  if (S.loading[which]) return S.loading[which];
  let lastPct = -1;
  S.loading[which] = fetchParts(NETS[which].files, (got, total) => {
    const pct = total ? Math.floor(got / total * 100) : 0; if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; status({ loadingNet: which, pct }); }
  }).then((bytes) => KataNet.load(bytes)).then((net) => { S.nets[which] = net; status({ loadedNet: which }); return net; })
    .catch((e) => { S.failed[which] = String(e); status({ failedNet: which, error: String(e) }); throw e; });
  return S.loading[which];
}
function brainFor(which, N) {
  const k = which + N; if (!S.brains[k]) S.brains[k] = new GoBrain.Brain(S.nets[which], N); return S.brains[k];
}
// the best network ready now for what's wanted; others stand in while it loads (or if it can't)
function pickNet(want) {
  if (S.nets[want]) return want;
  for (const n of ["big", "human", "small"]) if (S.nets[n]) return n;
  return null;
}

function replay(N, moves) {
  const G = GoEngine.make(N), b = new G.Board(), hist = new Set([b.key()]);
  for (const m of moves) { b.play(m.p); hist.add(b.key()); }
  return { G, b, hist };
}
const rand = Math.random;

async function onMove(m) {
  const prm = GoBrain.params(m.st);
  if (prm.net === "big" && !S.nets.big) loadNet("big").catch(() => {});
  const net = pickNet(prm.net); if (!net) throw new Error("no network");
  const { b, hist } = replay(m.N, m.moves), br = brainFor(net, m.N);
  // the rank-calibrated way (human network at a rank) or a stand-in (another network, roughly weakened)
  let use;
  if (net === prm.net) use = prm;
  else if (net === "human") use = { visits: 400, temp: 0, slip: 0, profile: "rank_9d" };
  else use = prm.standin || { visits: 400, temp: 0, slip: 0 };
  if (net === "big" && prm.net === "human") use = prm.standin;
  const root = await br.search(b, m.moves, m.komi, hist, { visits: use.visits, maxMs: m.maxMs || 6000, batch: use.visits >= 16 ? 8 : 4, profile: use.profile });
  let move = GoBrain.choose(root, use, rand);
  // only pass when passing is what it truly thinks is best
  const best = root.kids.filter((k) => !k.dead).sort((a, c) => (c.n - a.n) || (c.P - a.P))[0];
  if (move === -1 && best && best.move !== -1) move = best.move;
  // the human network's own win/score sense is a player's; ask the strongest network ready for the real picture
  let r = root.r;
  if (net === "human" && (S.nets.big || S.nets.small)) { const nb = S.nets.big ? "big" : "small"; [r] = await brainFor(nb, m.N).evalMany([{ b, moves: m.moves, komi: m.komi }]); }
  return { move, bestMove: best ? best.move : -1, winBlack: r.winBlack, leadBlack: r.leadBlack, ownership: Array.from(r.ownership), visits: root.n, net,
    calibrated: net === prm.net };
}
// strongest judge ready: the 9x9 network, else the human network at its strongest, else the small one
function judge() { if (S.nets.big) return { net: "big" }; if (S.nets.human) return { net: "human", profile: "rank_9d" }; if (S.nets.small) return { net: "small" }; return null; }
async function onCount(m) {
  if (!S.nets.big) loadNet("big").catch(() => {});
  const j = judge(); if (!j) throw new Error("no network");
  const { b } = replay(m.N, m.moves), br = brainFor(j.net, m.N);
  const [r] = await br.evalMany([{ b, moves: m.moves, komi: m.komi }], j.profile);
  return { ownership: Array.from(r.ownership), winBlack: r.winBlack, leadBlack: r.leadBlack, net: j.net };
}
async function onHint(m) {
  if (!S.nets.big) loadNet("big").catch(() => {});
  const j = judge(); if (!j) throw new Error("no network");
  const { b, hist } = replay(m.N, m.moves), br = brainFor(j.net, m.N);
  const root = await br.search(b, m.moves, m.komi, hist, { visits: j.net === "small" ? 200 : 48, maxMs: 3500, batch: 8, profile: j.profile });
  const ranked = root.kids.filter((k) => !k.dead && k.n > 0).sort((a, c) => c.n - a.n);
  return { moves: ranked.slice(0, 3).map((k) => k.move), winBlack: root.r.winBlack, leadBlack: root.r.leadBlack, net: j.net };
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    queue = queue.then(async () => {
      // a graphics driver can hang while starting up: give it 15 seconds, then use the processor
      const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms));
      try { S.backend = await Promise.race([KataNet.init({ wasmPath: "kata-wasm/", prefer: m.prefer }), timeout(15000)]); }
      catch (err) { try { S.backend = await KataNet.init({ wasmPath: "kata-wasm/", prefer: ["wasm", "cpu"] }); } catch (e2) { S.backend = "none"; status({ failedNet: "small", error: "no backend: " + e2 }); } }
      status();
      // the small network first (plays at once), then the human one (most levels); the 9x9 one waits until it's wanted
      loadNet("small").catch(() => {}).then(() => loadNet("human").catch(() => {})).then(() => { if (m.big) loadNet("big").catch(() => {}); });
    });
    return;
  }
  if (m.type === "loadBig") { loadNet("big").catch(() => {}); return; }
  if (m.type === "loadNet") { loadNet(m.net).catch(() => {}); return; }
  queue = queue.then(async () => {
    try {
      const fn = { move: onMove, count: onCount, hint: onHint }[m.type];
      post(Object.assign({ id: m.id, ok: true }, await fn(m)));
    } catch (err) { post({ id: m.id, ok: false, error: String(err && err.message || err) }); }
  });
};
