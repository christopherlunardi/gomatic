// GoMatic's bridge to a KataGo neural network (bundled by tools/kata/build.mjs into kata.js as window.KataNet).
// The network code (parser, graph, post-processing) is from web-katrain (MIT, see third_party/web-katrain/LICENSE).
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-core/dist/public/chained_ops/register_all_chained_ops';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-backend-webgpu';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { parseKataGoModelV8 } from './loadModelV8';
import { KataGoModelV8Tf } from './modelV8';
import { postprocessKataGoV8 } from './evalV8';
import { humanSlMetadataRow } from './humanSlProfile';

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const ds = new (globalThis as any).DecompressionStream('gzip');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

// pick the fastest backend on this device: each one that starts runs a small stack of network-sized convolutions, and the
// quickest wins (a weak graphics chip can lose to the processor, so it isn't assumed)
async function timeBackend(): Promise<number> {
  const x = tf.randomNormal([1, 9, 9, 96]) as tf.Tensor4D, w = tf.randomNormal([3, 3, 96, 96]) as tf.Tensor4D;
  const run = async () => { const y = tf.tidy(() => { let h = x; for (let i = 0; i < 6; i++) h = tf.relu(tf.conv2d(h, w, 1, 'same')) as tf.Tensor4D; return h; }); await y.data(); y.dispose(); };
  await run(); const t = performance.now(); for (let i = 0; i < 3; i++) await run(); const ms = (performance.now() - t) / 3;
  tf.dispose([x, w]); return ms;
}
async function init(opts: { wasmPath?: string; prefer?: string[] } = {}): Promise<string> {
  if (opts.wasmPath) setWasmPaths(opts.wasmPath);
  const order = opts.prefer || ['webgpu', 'webgl', 'wasm', 'cpu'];
  let best = '', bestMs = 1e9;
  for (const b of order) {
    try {
      if (!(await tf.setBackend(b))) continue; await tf.ready();
      const ms = await Promise.race([timeBackend(), new Promise<number>((r) => setTimeout(() => r(1e9), 8000))]);
      if (ms < bestMs) { bestMs = ms; best = b; }
      if (b === 'cpu' && best) break;
    } catch (e) { /* next */ }
  }
  if (best) { await tf.setBackend(best); await tf.ready(); }
  return tf.getBackend();
}

class Net {
  model: KataGoModelV8Tf; name: string; version: number; human: boolean;
  constructor(m: KataGoModelV8Tf) { this.model = m; this.name = m.modelName; this.version = m.modelVersion; this.human = m.metaEncoderVersion > 0; }
  // evaluate n positions of size N: spatial [n*N*N*22] (NHWC), global [n*19]; toMove[i] 1 black / 2 white.
  // profile (human network only): who the network should play like, e.g. "rank_13k" (KataGo's human profiles)
  async eval(spatial: Float32Array, global: Float32Array, n: number, N: number, toMove: number[], profile?: string) {
    const s = tf.tensor4d(spatial, [n, N, N, 22]), g = tf.tensor2d(global, [n, 19]);
    let m: tf.Tensor2D | undefined;
    if (this.human) { profile = profile || 'rank_9d';
      const rows = new Float32Array(n * 192);
      for (let i = 0; i < n; i++) humanSlMetadataRow({ profile, nextPlayer: toMove[i] === 1 ? 'black' : 'white', boardArea: N * N, out: rows.subarray(i * 192, i * 192 + 192) });
      m = tf.tensor2d(rows, [n, 192]);
    }
    const out = this.model.forward(s, g, m);
    const [pol, pas, val, sv, own] = await Promise.all([out.policy.data(), out.policyPass.data(), out.value.data(), out.scoreValue.data(), out.ownership.data()]);
    tf.dispose([s, g, out.policy, out.policyPass, out.value, out.scoreValue, out.ownership]); if (m) m.dispose();
    const pc = this.model.policyOutChannels, svc = this.model.scoreValueChannels, osm = this.model.postProcessParams?.outputScaleMultiplier ?? 1;
    const res = [];
    for (let i = 0; i < n; i++) {
      const area = N * N, policy = new Float32Array(area + 1);
      for (let p = 0; p < area; p++) policy[p] = pol[(i * area + p) * pc] * osm;
      policy[area] = pas[i * pc] * osm;
      const ev = postprocessKataGoV8({ nextPlayer: toMove[i] === 1 ? 'black' : 'white', valueLogits: val.subarray(i * 3, i * 3 + 3) as any,
        scoreValue: sv.subarray(i * svc, i * svc + svc) as any, postProcessParams: this.model.postProcessParams as any, modelVersion: this.version });
      // ownership: from the side to move's view in the net; turned to black's view here
      const ownership = new Float32Array(area), sign = toMove[i] === 1 ? 1 : -1;
      for (let p = 0; p < area; p++) ownership[p] = sign * Math.tanh(own[i * area + p] * osm);
      res.push({ policy, winBlack: ev.blackWinProb, leadBlack: ev.blackScoreLead, ownership });
    }
    return res;
  }
}

async function load(bytes: Uint8Array): Promise<Net> {
  const raw = await gunzip(bytes);
  const parsed = parseKataGoModelV8(raw);
  return new Net(new KataGoModelV8Tf(parsed));
}

(globalThis as any).KataNet = { init, load, tf, backend: () => tf.getBackend() };
