// GoMatic's brain in its own thread: loads the KataGo networks, then answers the page's questions (pick a move, count the board,
// give a hint) without ever making the screen stutter. Messages in: {id, type, ...}; out: {id, ...} answers and {type:"status"} news.
importScripts("go.js", "kata.js", "brain.js");
const NETS = {
  // the small network: quick to load and fast everywhere; used for the lower strengths and while the big one loads
  small: { files: ["nets/g170-b6c96.bin.gz"], name: "SMALL" },
  // the 9x9 specialist: far stronger, much bigger (split in parts so every host accepts it)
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
// the best network that is ready now for this strength (the small one stands in while the big one loads or if it can't)
function pickNet(want) { if (want === "big" && S.nets.big) return "big"; if (S.nets.small) return "small"; if (S.nets.big) return "big"; return null; }

function replay(N, moves) {
  const G = GoEngine.make(N), b = new G.Board(), hist = new Set([b.key()]);
  for (const m of moves) { b.play(m.p); hist.add(b.key()); }
  return { G, b, hist };
}
const rand = Math.random;

async function onMove(m) {
  const prm = GoBrain.params(m.st), want = prm.net, net = pickNet(want); if (!net) throw new Error("no network");
  const { b, hist } = replay(m.N, m.moves), br = brainFor(net, m.N);
  // standing in with the small network for a big-network strength: read more to make up some of the difference
  const visits = net === prm.net ? prm.visits : Math.min(400, Math.max(prm.visits, 1) * 6);
  const root = await br.search(b, m.moves, m.komi, hist, { visits, maxMs: m.maxMs || 6000, batch: visits >= 16 ? 8 : 4 });
  let move = GoBrain.choose(root, Object.assign({}, prm, { visits }), rand);
  // only pass when passing is what it truly thinks is best
  const best = root.kids.filter((k) => !k.dead).sort((a, c) => (c.n - a.n) || (c.P - a.P))[0];
  if (move === -1 && best && best.move !== -1) move = best.move;
  const sm = GoBrain.summary(root);
  return { move, bestMove: best ? best.move : -1, winBlack: sm.winBlack, leadBlack: sm.leadBlack, ownership: Array.from(root.r.ownership), visits: root.n, net };
}
async function onCount(m) {
  const net = pickNet("big"); if (!net) throw new Error("no network");
  const { b } = replay(m.N, m.moves), br = brainFor(net, m.N);
  const [r] = await br.evalMany([{ b, moves: m.moves, komi: m.komi }]);
  return { ownership: Array.from(r.ownership), winBlack: r.winBlack, leadBlack: r.leadBlack, net };
}
async function onHint(m) {
  const net = pickNet("big"); if (!net) throw new Error("no network");
  const { b, hist } = replay(m.N, m.moves), br = brainFor(net, m.N);
  const root = await br.search(b, m.moves, m.komi, hist, { visits: net === "big" ? 48 : 200, maxMs: 3500, batch: 8 });
  const ranked = root.kids.filter((k) => !k.dead && k.n > 0).sort((a, c) => c.n - a.n);
  return { moves: ranked.slice(0, 3).map((k) => k.move), winBlack: root.r.winBlack, leadBlack: root.r.leadBlack, net };
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    queue = queue.then(async () => {
      try { S.backend = await KataNet.init({ wasmPath: "kata-wasm/", prefer: m.prefer }); } catch (err) { S.backend = "none"; }
      status();
      loadNet("small").catch(() => {}).then(() => { if (m.big !== false) loadNet("big").catch(() => {}); });
    });
    return;
  }
  if (m.type === "loadBig") { loadNet("big").catch(() => {}); return; }
  queue = queue.then(async () => {
    try {
      const fn = { move: onMove, count: onCount, hint: onHint }[m.type];
      post(Object.assign({ id: m.id, ok: true }, await fn(m)));
    } catch (err) { post({ id: m.id, ok: false, error: String(err && err.message || err) }); }
  });
};
