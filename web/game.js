// GoMatic: the screen, the little computer you play against, menus, sound and input. Rules and search live in go.js.
// The whole picture is 1-bit (black and white), drawn at a real low resolution (W x 342, W 456..640 from the screen's shape) and
// scaled up with hard square pixels.
"use strict";
document.body.classList.add("full");
const E = window.GoEngine, BLACK = E.BLACK, WHITE = E.WHITE, PASS = E.PASS;
let H = 342, W = 456;
// all drawing happens on the world canvas (wc, W x H); each frame it's copied to the screen canvas (cv, real device pixels):
// first blown up by a whole number with hard pixels, then smoothly to the final size, so every pixel stays square and no row of a
// letter ever drops out at odd sizes
const cv = document.getElementById("screen"), out = cv.getContext("2d", { alpha: false });
const wc = document.createElement("canvas"), ctx = wc.getContext("2d", { alpha: false });
const up = document.createElement("canvas"), upx = up.getContext("2d");
const VIEW = { s: 1, ox: 0, oy: 0 };
const BK = "#000", WH = "#fff";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = { get(k, d) { try { const v = localStorage.getItem("gomatic." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("gomatic." + k, JSON.stringify(v)); } catch (e) {} } };

// strength is a step on the rank ladder: 0 = 20 kyu ... 19 = 1 kyu, 20 = 1 dan ... 28 = 9 dan (KataGo's human network plays like
// a real player of that rank), 29 = full strength (the 9x9 network). Adaptive mode moves you one to three ranks a game; the fixed
// levels are ten steps on the same ladder (Chris 2026-12-01: the old ten-step adaptive jumped from 15 kyu to 20 kyu on a 2.5 loss).
const LADDER = []; for (let k = 20; k >= 1; k--) LADDER.push(k + "K"); for (let d = 1; d <= 9; d++) LADDER.push(d + "D");
const MAXST = LADDER.length;
const FIXED = [0, 5, 8, 11, 14, 17, 19, 21, 24, MAXST];
const RANK_NAMES = ["20 KYU", "15 KYU", "12 KYU", "9 KYU", "6 KYU", "3 KYU", "1 KYU", "2 DAN", "5 DAN", "FULL STRENGTH"];
const rankOf = (st) => { const i = clamp(Math.round(st), 0, MAXST); return i >= MAXST ? "MAX" : LADDER[i]; };
const rankLine = (st) => (Math.round(st) >= MAXST ? "FULL STRENGTH" : "PLAYS LIKE " + rankOf(st));

// ---------- 1-bit drawing ----------
function pattern(rows) {
  const c = document.createElement("canvas"); c.width = rows[0].length; c.height = rows.length; const g = c.getContext("2d");
  g.fillStyle = WH; g.fillRect(0, 0, c.width, c.height); g.fillStyle = BK;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "#") g.fillRect(x, y, 1, 1); }));
  return ctx.createPattern(c, "repeat");
}
const P50 = pattern(["#.", ".#"]), P25 = pattern(["#...", "....", "..#.", "...."]), P75 = pattern(["###.", "####", ".###", "####"]);
const PSTRIPE = pattern(["#", "."]);
const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const frame = (x, y, w, h, c = BK, t = 1) => { rect(x, y, w, t, c); rect(x, y + h - t, w, t, c); rect(x, y, t, h, c); rect(x + w - t, y, t, h, c); };
// rounded box with a 1px outline (r = 2 or 3 pixel corners)
function rbox(x, y, w, h, fill, line = BK, r = 3) {
  x |= 0; y |= 0; w |= 0; h |= 0;
  const cut = r === 3 ? [3, 1, 1] : [2, 1]; // pixels cut from each corner row
  for (let i = 0; i < h; i++) {
    const k = i < cut.length ? cut[i] : (h - 1 - i < cut.length ? cut[h - 1 - i] : 0);
    if (fill) rect(x + k, y + i, w - 2 * k, 1, fill);
    if (line) { if (i === 0 || i === h - 1) rect(x + k, y + i, w - 2 * k, 1, line); else { rect(x + k, y + i, 1, 1, line); rect(x + w - 1 - k, y + i, 1, 1, line); }
      if (i > 0 && i < cut.length && cut[i] < cut[i - 1]) { rect(x + cut[i], y + i, cut[i - 1] - cut[i], 1, line); rect(x + w - cut[i - 1], y + i, cut[i - 1] - cut[i], 1, line); }
      if (h - 1 - i > 0 && h - 1 - i < cut.length && cut[h - 1 - i] < cut[h - 2 - i]) { const a = cut[h - 1 - i], b = cut[h - 2 - i]; rect(x + a, y + i, b - a, 1, line); rect(x + w - b, y + i, b - a, 1, line); } }
  }
}
// filled disc made of whole pixels
function disc(cx, cy, r, c) { for (let dy = -r; dy <= r; dy++) { const dx = Math.floor(Math.sqrt(r * r - dy * dy + r * 0.8)); rect(cx - dx, cy + dy, 2 * dx + 1, 1, c); } }

// ---------- our own 5x7 lettering ----------
const GLYPHS = {
  A: "0E11111F111111", B: "1E11111E11111E", C: "0E11101010110E", D: "1E11111111111E", E: "1F10101E10101F", F: "1F10101E101010",
  G: "0E11101711110F", H: "1111111F111111", I: "0E04040404040E", J: "0702020202120C", K: "11121418141211", L: "1010101010101F",
  M: "111B1515111111", N: "11111915131111", O: "0E11111111110E", P: "1E11111E101010", Q: "0E11111115120D", R: "1E11111E141211",
  S: "0F10100E01011E", T: "1F040404040404", U: "1111111111110E", V: "11111111110A04", W: "1111111515150A", X: "11110A040A1111",
  Y: "11110A04040404", Z: "1F01020408101F", "0": "0E11131519110E", "1": "040C040404040E", "2": "0E11010204081F", "3": "1F02040201110E",
  "4": "02060A121F0202", "5": "1F101E0101110E", "6": "0608101E11110E", "7": "1F010204080808", "8": "0E11110E11110E", "9": "0E11110F01020C",
  ".": "0000000000000C", ",": "00000000000C08", ":": "000C0C000C0C00", "!": "04040404040004", "?": "0E110102040004", "-": "0000001F000000",
  "+": "0004041F040400", "/": "01010204081010", "(": "02040808080402", ")": "08040202020408", "'": "04040800000000", "%": "1819020408130B",
  "#": "0A0A1F0A1F0A0A", ">": "08040201020408", "<": "02040810080402", "=": "00001F001F0000", "*": "0004150E150400", "`": "0000000C0C0000",
  "_": "0000000000001F", '"': "0A0A0000000000", "@": "0E11171517100E", "[": "0E08080808080E", "]": "0E02020202020E", "~": "00081502000000",
};
const fontCache = {};
function fontSheet(col) {
  if (fontCache[col]) return fontCache[col];
  const keys = Object.keys(GLYPHS), c = document.createElement("canvas"); c.width = keys.length * 6; c.height = 7; const g = c.getContext("2d"); g.fillStyle = col;
  const at = {}; keys.forEach((k, i) => { at[k] = i * 6; const h = GLYPHS[k]; for (let r = 0; r < 7; r++) { const v = parseInt(h.substr(r * 2, 2), 16); for (let b = 0; b < 5; b++) if (v & (16 >> b)) g.fillRect(i * 6 + b, r, 1, 1); } });
  return (fontCache[col] = { c, at });
}
// width of a line of text: 6 px a letter (7 bold), times the scale
const textW = (s, o = {}) => s.length * (o.bold ? 7 : 6) * (o.scale || 1) - (o.scale || 1);
function text(s, x, y, o = {}) {
  const sc = o.scale || 1, col = o.col || (typeof STYLES !== "undefined" ? ST().ink : BK), f = fontSheet(col), adv = (o.bold ? 7 : 6) * sc; s = String(s).toUpperCase();
  if (o.center) x -= textW(s, o) / 2; else if (o.right) x -= textW(s, o);
  x = Math.round(x); y = Math.round(y);
  for (const ch of s) {
    const sx = f.at[ch];
    if (sx !== undefined) { ctx.drawImage(f.c, sx, 0, 5, 7, x, y, 5 * sc, 7 * sc); if (o.bold) ctx.drawImage(f.c, sx, 0, 5, 7, x + sc, y, 5 * sc, 7 * sc); }
    x += adv;
  }
}


// ---------- desktop styles (workshop round 3, 2026-12-01) ----------
// Whole desktop styles on the same layout: each draws its own desktop, windows, cards (the panel's boxes), buttons, dialogs and
// board. Chris: "realistic desktop options... and other vibes that aren't just white" (not palette swaps). All our own drawing.
// In the game (Chris, 2026-12-01): LOOK in GoMatic's settings picks 1 DESKTOP (the default) or 3 WORKSTATION. Styles 2 and 4
// were workshop options he passed on; their drawing is still here for now.
// 1 current (the 1-bit desktop), 2 original desktop (closer to the first-generation desktop: scroll bars, resize box, rounded
// screen corners, bold lettering, double-bordered dialogs), 3 workstation (the 90s: teal desktop, gray beveled windows, blue
// title bar, wooden board), 4 text mode (blue text screen: line frames, bracketed buttons, highlighted selection).
// Pick with #style-N or Settings.style.
const STYLE_HASH = (() => { const m = /style-(\d)/.exec(location.hash); return m ? +m[1] : 0; })();
const GRAY = "#c0c0c0", DGRAY = "#808080", NAVY = "#000080", TEAL = "#008080", WOOD = "#d8ac5a", WOODL = "#3b2810", TBLUE = "#0000a8", TGRAY = "#b8b8b8", TCYAN = "#00a8a8", TYEL = "#fcfc54";
const STYLES = [null,
  { id: 1, ink: BK, hi: BK, hiInk: WH, bold: false },
  { id: 2, ink: BK, hi: BK, hiInk: WH, bold: true, bars: true, round: true },
  { id: 3, ink: BK, hi: NAVY, hiInk: WH, bold: false, bevel: true },
  { id: 4, ink: TGRAY, hi: TCYAN, hiInk: BK, bold: false, tmode: true },
];
const ST = () => STYLES[clamp(STYLE_HASH || (typeof Settings !== "undefined" && Settings.style) || 1, 1, 4)];
function bevel(x, y, w, h, up, fill = GRAY) {
  rect(x, y, w, h, fill);
  rect(x, y, w, 1, up ? WH : DGRAY); rect(x, y, 1, h, up ? WH : DGRAY); rect(x, y + h - 1, w, 1, up ? BK : WH); rect(x + w - 1, y, 1, h, up ? BK : WH);
  rect(x + 1, y + h - 2, w - 2, 1, up ? DGRAY : GRAY); rect(x + w - 2, y + 1, 1, h - 2, up ? DGRAY : GRAY);
}
// a double line box in text mode
function tbox(x, y, w, h, col = TGRAY, fill = TBLUE) { rect(x, y, w, h, fill); frame(x, y, w, h, col); frame(x + 2, y + 2, w - 4, h - 4, col); }
// a card: one of the panel's boxes
function card(x, y, w, h) {
  const st = ST();
  if (st.bevel) { bevel(x, y, w, h, true); rect(x + 3, y + 3, w - 6, h - 6, WH); frame(x + 2, y + 2, w - 4, h - 4, DGRAY); return; }
  if (st.tmode) { tbox(x, y, w, h); return; }
  if (st.id === 2) { rect(x + 1, y + 1, w, h, BK); }
  rect(x, y, w, h, WH); frame(x, y, w, h);
}
// a button; state: sel (focused or chosen), def (the default), off (not available now)
function button(x, y, w, h, label, o = {}) {
  const st = ST();
  if (st.bevel) {
    if (o.def) frame(x - 1, y - 1, w + 2, h + 2, BK);
    bevel(x, y, w, h, !o.sel, GRAY); if (o.sel) frame(x + 3, y + 3, w - 6, h - 6, DGRAY);
    text(label, x + w / 2 + (o.sel ? 1 : 0), y + (h - 7) / 2 + (o.sel ? 1 : 0), { center: true, col: o.off ? DGRAY : BK });
    return;
  }
  if (st.tmode) {
    if (o.sel) rect(x, y, w, h, TCYAN);
    text("[ " + label + " ]", x + w / 2, y + (h - 7) / 2, { center: true, col: o.sel ? BK : o.off ? "#5858a8" : o.def ? TYEL : TGRAY });
    return;
  }
  if (o.def) { rbox(x - 3, y - 3, w + 6, h + 6, null, BK, 3); rbox(x - 2, y - 2, w + 4, h + 4, null, BK, 3); }
  rbox(x, y, w, h, o.sel ? BK : WH, BK, 3);
  if (o.off && !o.sel) { rect(x + 2, y + 2, w - 4, h - 4, P25); const tw = textW(label) + 4; rect(x + (w - tw) / 2, y + (h - 9) / 2, tw, 9, WH); }
  text(label, x + w / 2, y + (h - 7) / 2, { center: true, bold: st.bold, col: o.sel ? WH : BK });
}
// a dialog's frame
function dialogFrame(x, y, w, h) {
  const st = ST();
  if (st.bevel) { bevel(x, y, w, h, true); rect(x + 2, y + 2, w - 4, 16, NAVY); return 18; }
  if (st.tmode) { rect(x + 4, y + 4, w, h, BK); tbox(x, y, w, h, TGRAY, "#a8a8a8"); rect(x + 4, y + 4, w - 8, h - 8, "#a8a8a8"); return 0; }
  rect(x + 3, y + 3, w, h, BK); rect(x, y, w, h, WH); frame(x, y, w, h); frame(x + 3, y + 3, w - 6, h - 6, BK, 2);
  if (st.id === 2) frame(x + 6, y + 6, w - 12, h - 12);
  return 0;
}

// ---------- stones ----------
// the workstation style's stones: smooth shading, a soft shadow (drawn once, like the 1-bit ones)
function stoneArtShaded(r) {
  const d = 2 * r + 3, mk = () => { const c = document.createElement("canvas"); c.width = c.height = d; return c; };
  const b = mk(), w = mk(), gb = mk(), gw = mk();
  const paint = (c, base, hl, alpha) => { const g = c.getContext("2d"); g.globalAlpha = alpha;
    g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(r + 2, r + 2, r, 0, 7); g.fill();
    const gr = g.createRadialGradient(r * 0.65, r * 0.6, r * 0.1, r, r, r * 1.05); gr.addColorStop(0, hl); gr.addColorStop(1, base);
    g.fillStyle = gr; g.beginPath(); g.arc(r + 0.5, r + 0.5, r, 0, 7); g.fill(); };
  paint(b, "#0b0b0b", "#6a6a6a", 1); paint(w, "#cfcfcf", "#ffffff", 1); paint(gb, "#0b0b0b", "#6a6a6a", 0.45); paint(gw, "#cfcfcf", "#ffffff", 0.6);
  return { r, b, w, gb, gw };
}
// each stone is a little bitmap made once: black with a shine, white with an outline and a dithered shadow
function stoneArt(r) {
  if (ST().bevel) return stoneArtShaded(r);
  const d = 2 * r + 1, mk = () => { const c = document.createElement("canvas"); c.width = c.height = d; return c; };
  const b = mk(), w = mk(), gb = mk(), gw = mk(), cb = b.getContext("2d"), cw = w.getContext("2d"), cgb = gb.getContext("2d"), cgw = gw.getContext("2d");
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
    const dx = x - r, dy = y - r, dd = Math.sqrt(dx * dx + dy * dy); if (dd > r + 0.35) continue;
    const sh = Math.hypot(x - r * 0.6, y - r * 0.6), chk = (x + y) & 1;
    // black stone, small white shine up-left
    const shine = sh > r * 0.18 && sh < r * 0.38 && x < r && y < r && dx + dy < -r * 0.5;
    cb.fillStyle = shine ? WH : BK; cb.fillRect(x, y, 1, 1);
    // white stone: outline, then a dithered crescent toward the bottom right
    const edge = dd > r - 0.75, shade = Math.hypot(x - r * 0.75, y - r * 0.75) > r * 0.92 && dx + dy > 0;
    cw.fillStyle = edge || (shade && chk) ? BK : WH; cw.fillRect(x, y, 1, 1);
    // see-through ghosts for the cursor
    if (chk) { cgb.fillStyle = BK; cgb.fillRect(x, y, 1, 1); }
    if (edge ? chk : 0) { cgw.fillStyle = BK; cgw.fillRect(x, y, 1, 1); }
    else if (!edge && !chk) { cgw.fillStyle = WH; cgw.fillRect(x, y, 1, 1); }
  }
  return { r, b, w, gb, gw };
}

// ---------- sound (all synthesized) ----------
const Sound = (() => {
  let ac = null, master = null, muted = store.get("muted", false), tag = null;
  function ensure() {
    try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch (e) {}
    if (!tag) { try { // a second of real silence, looped, so a phone's silent switch doesn't mute the game
      const n = 8000, buf = new ArrayBuffer(44 + n), v = new DataView(buf), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, "data"); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      tag = new Audio(URL.createObjectURL(new Blob([buf], { type: "audio/wav" }))); tag.loop = true; tag.volume = 0.01; tag.play().catch(() => {}); } catch (e) {} }
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.5;
      const lim = ac.createDynamicsCompressor(); master.connect(lim); lim.connect(ac.destination); } catch (e) { ac = null; } }
    if (ac && ac.state === "suspended") ac.resume();
  }
  function tone(f, t0, dur, type = "square", vol = 0.15, f2) {
    if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t0, dur, freq, q, vol) {
    if (!ac || muted) return; const n = Math.ceil(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master); s.start(ac.currentTime + t0);
  }
  return {
    ensure, muted: () => muted,
    toggle() { muted = !muted; store.set("muted", muted); if (master) master.gain.value = muted ? 0 : 0.5; },
    stone() { noise(0, 0.07, 2600, 1.4, 1.1); tone(190, 0, 0.06, "sine", 0.35, 120); },
    capture(n) { for (let i = 0; i < Math.min(n, 8); i++) { noise(0.09 + i * 0.05, 0.04, 3400 - i * 180, 3, 0.5); } },
    beep() { tone(1046, 0, 0.035, "square", 0.05); },
    select() { tone(1318, 0, 0.05, "square", 0.06); tone(1760, 0.045, 0.06, "square", 0.05); },
    bonk() { tone(150, 0, 0.16, "square", 0.12, 110); },
    pass() { tone(660, 0, 0.08, "square", 0.06); tone(440, 0.08, 0.12, "square", 0.06); },
    // the boot chime: a bright rising chord that rings out
    chime() { [[392, 0], [587.3, 0.05], [784, 0.1], [987.8, 0.15], [1568, 0.2]].forEach(([f, t], i) => { tone(f, t, 2.2 - i * 0.2, "triangle", 0.11); tone(f * 2.003, t, 0.9, "sine", 0.025); }); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.3, "square", 0.06)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.35, "triangle", 0.12)); },
    // counting ticks: black's climb on a lower voice than white's, each a little higher than the last
    tick(n, side) { tone((side ? 660 : 440) * Math.pow(2, Math.min(n, 60) / 48), 0, 0.03, "square", 0.04); },
    tickDead() { noise(0, 0.05, 1800, 2, 0.6); },
    think() { tone(2000 + Math.random() * 1600, 0, 0.012, "square", 0.012); },
  };
})();

// ---------- GoMatic's memory of you (adaptive mode) ----------
// rating: your strength on GoMatic's 0..9 scale; in adaptive mode GoMatic plays at it and moves it after every game by the result and
// the margin. Notes about how you play are kept for later (KataGo-era style learning); for now: openings, passes, resigns, captures.
const Profile = (() => {
  let p = store.get("profile", null);
  // profiles from before the rank ladder kept a 0..9 level: move it onto the ladder
  if (p && p.v !== 2) { p.rating = FIXED[clamp(Math.round(p.rating || 0), 0, 9)]; p.v = 2; store.set("profile", p); }
  if (!p) p = { v: 2, rating: 5, games: 0, wins: 0, losses: 0, streak: 0, history: [], caps: 0, openings: {} };
  const save = () => store.set("profile", p);
  return {
    get: () => p,
    // win = the player won; margin = points (positive); returns how much GoMatic's strength moved
    record(win, margin, info) {
      // one rank for a close game, two for a clear one, three for a rout (or a resignation); one more on a streak of three
      const before = p.rating, steps = margin >= 20 ? 3 : margin >= 8 ? 2 : 1;
      p.streak = win ? Math.max(1, p.streak + 1) : Math.min(-1, p.streak - 1);
      const extra = Math.abs(p.streak) >= 3 ? 1 : 0;
      p.rating = clamp(Math.round(p.rating) + (win ? 1 : -1) * (steps + extra), 0, MAXST - 1);
      p.games++; if (win) p.wins++; else p.losses++;
      p.history.push({ t: Date.now(), win, margin: Math.round(margin * 2) / 2, st: info.st, size: info.size, mode: info.mode });
      if (p.history.length > 200) p.history.shift();
      if (info.first !== undefined) p.openings[info.first] = (p.openings[info.first] || 0) + 1;
      p.caps += info.caps || 0; save(); return p.rating - before;
    },
    reset() { p = { v: 2, rating: 5, games: 0, wins: 0, losses: 0, streak: 0, history: [], caps: 0, openings: {} }; save(); },
  };
})();

// ---------- every game you play, kept on this device ----------
// Each finished game is saved whole (moves, sizes, colors, level, result, date, time taken) so GoMatic can learn from them later,
// and so they can be copied out as SGF (the standard Go record format) from the menu.
const Games = (() => {
  let list = store.get("games", []);
  const sgfPt = (N, p, G) => { if (p === PASS) return ""; const [x, y] = G.xy(p); return String.fromCharCode(97 + x) + String.fromCharCode(97 + y); };
  return {
    list: () => list,
    add(rec) { list.push(rec); if (list.length > 500) list.shift(); store.set("games", list); },
    sgf(rec) {
      const G = E.make(rec.size), you = "You", gm = "GoMatic (" + rec.level + (rec.engine === "builtin" ? ", built-in AI" : rec.engine === "standin" ? ", warming up" : "") + ")";
      let s = "(;GM[1]FF[4]CA[UTF-8]SZ[" + rec.size + "]KM[" + rec.komi + "]RU[" + (rec.rules || "Chinese") + "]PB[" + (rec.human === BLACK ? you : gm) + "]PW[" + (rec.human === WHITE ? you : gm) + "]";
      s += "RE[" + rec.re + "]DT[" + new Date(rec.t).toISOString().slice(0, 10) + "]GN[GoMatic " + rec.mode + "]";
      for (const m of rec.moves) s += ";" + (m.col === BLACK ? "B" : "W") + "[" + sgfPt(rec.size, m.p, G) + "]";
      return s + ")";
    },
    all() { return list.map((r) => this.sgf(r)).join("\n"); },
    clear() { list = []; store.set("games", list); },
  };
})();

// ---------- play data (Chris 2026-12-01: collected like the studio's other games) ----------
// With the player's yes (asked once, switch in the menu), events go to the studio site, https://idlelooping.com/api/gomatic/
// (api/gomatic.js in the website repo: one row per event in the Neon table gomatic_events). Anonymous: a random player id, nothing
// else from the device. Events wait in localStorage (gomatic.outbox) until sent: at start, after each game, when the page is hidden,
// when the device comes back online, and every 10 minutes. Not sent from claude.ai (that page can't reach other sites) or #test runs.
// Events: session, brain (network loaded / failed, backend, how long), game (a finished game, whole), quit (a game left unfinished),
// error. A game in progress is kept in gomatic.open; if the page closes mid-game it goes out as "quit" next time.
const SHARE_URL = "https://idlelooping.com/api/gomatic/";
const rid = (n = 12) => { let s = ""; for (let i = 0; i < n; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789"[(Math.random() * 36) | 0]; return s; };
const Tele = (() => {
  let share = store.get("share", null), pid = store.get("pid", ""), out = store.get("outbox", []), busy = false, errs = 0;
  if (!/^[a-z0-9]{12}$/.test(pid)) { pid = rid(); store.set("pid", pid); }
  if (!Array.isArray(out)) out = [];
  const sid = rid(8), t0 = Date.now();
  const place = () => (window.claude || /claude/.test(location.host) ? "claude" : document.body.classList.contains("pwa") ? "app" : location.protocol === "file:" ? "file" : "web");
  const device = () => { const u = navigator.userAgent; const os = /Android/.test(u) ? "android" : /iPhone|iPad/.test(u) ? "ios" : /Windows/.test(u) ? "windows" : /Mac/.test(u) ? "mac" : /Linux/.test(u) ? "linux" : "other";
    return os + " " + screen.width + "x" + screen.height + "@" + (window.devicePixelRatio || 1) + (navigator.maxTouchPoints ? " touch" : "") + (S.padMode ? " pad" : ""); };
  function add(kind, data) {
    if (share === "no") return;
    out.push(Object.assign({ id: rid(), kind, at: Date.now(), sid, build: window.GM_BUILD || 0, device: device().slice(0, 80), place: place() }, data));
    if (out.length > 1000) out = out.slice(-1000); store.set("outbox", out);
  }
  function flush() {
    if (share !== "yes" || busy || !out.length || place() === "claude" || place() === "file" || /test/.test(location.hash) || navigator.onLine === false) return;
    const batch = out.slice(0, 100); busy = true;
    fetch(SHARE_URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 1, pid, owner: !!store.get("owner", false), events: batch }) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ok) { const done = new Set([...(j.saved || []), ...(j.skipped || [])]); out = out.filter((e) => !done.has(e.id)); store.set("outbox", out); if (out.length && done.size) setTimeout(flush, 1000); } })
      .catch(() => {}).finally(() => { busy = false; });
  }
  setTimeout(flush, 8000); addEventListener("online", () => setTimeout(flush, 2000)); setInterval(flush, 6e5);
  addEventListener("visibilitychange", () => { if (document.hidden) { saveOpen(); flush(); } }); addEventListener("pagehide", () => { saveOpen(); flush(); });
  addEventListener("error", (e) => { if (errs++ < 10) add("error", { msg: String(e.message).slice(0, 300), where: (e.filename || "").split("/").pop() + ":" + e.lineno }); });
  addEventListener("unhandledrejection", (e) => { if (errs++ < 10) add("error", { msg: String(e.reason && e.reason.message || e.reason).slice(0, 300), where: "promise" }); });
  return {
    add, flush, sid, pid, t0, asked: () => share !== null, on: () => share === "yes",
    set(v) { share = v; store.set("share", v); if (v === "yes") { if (!out.some((e) => e.kind === "session" && e.sid === sid)) session(); setTimeout(flush, 500); } else { out = []; store.set("outbox", out); } },
  };
})();
function session() {
  Tele.add("session", { w: innerWidth, h: innerHeight, lang: navigator.language, ua: navigator.userAgent.slice(0, 200), installed: document.body.classList.contains("pwa"),
    games: (store.get("games", []) || []).length, rating: Profile.get().rating, settings: Object.assign({}, Settings), sound: !Sound.muted() });
}
// a game, whole: what was played, how long each move took, what GoMatic thought, hints and counting
function gameRecord(g, extra) {
  return Object.assign({ gid: g.gid, size: g.N, komi: g.komi, human: g.human === BLACK ? "black" : "white", mode: g.mode, st: Math.round(g.baseSt * 100) / 100,
    stEnd: Math.round(g.st * 100) / 100, level: rankOf(g.baseSt), engine: g.engine || null, moves: g.log.length, secs: Math.round((Date.now() - g.t0) / 1000),
    trace: g.trace, hints: g.hints, capsYou: g.b.caps[g.human], capsGoMatic: g.b.caps[g.ai] }, extra || {});
}
function saveOpen() { const g = game; if (g && !g.over && g.log.length) store.set("open", gameRecord(g, { result: "open" })); }
function clearOpen() { store.set("open", null); }
function sendQuit(g, why) { if (g && !g.over && g.log.length && !g.quitSent) { g.quitSent = true; Tele.add("quit", gameRecord(g, { why, result: "quit" })); clearOpen(); } }

// ---------- settings ----------
const Settings = Object.assign({ mode: "adaptive", level: 2, color: "black", size: 9 }, store.get("settings", {}));
Settings.komi = 6.5; // territory scoring's usual bonus for white (GoMatic switched from area scoring and 7.5 on 2026-12-01)
if (![9, 13].includes(Settings.size)) Settings.size = 9;
const saveSettings = () => store.set("settings", Settings);

// ---------- the KataGo brain (brain-worker.js) ----------
// GoMatic thinks with KataGo networks in a worker thread. Until the small network is ready, or if the worker can't run at all, he
// falls back on the light built-in search in go.js so the game always plays.
// levels 1-9 are real player ranks (KataGo's human network); 10 is full strength
const Brain = (() => {
  let w = null, seq = 0; const waits = {}; const st = { backend: null, ready: [], failed: [], loading: null, pct: 0, dead: false };
  function start() {
    if (w || st.dead) return;
    try { w = new Worker("brain-worker.js"); } catch (e) { st.dead = true; return; }
    w.onmessage = (e) => { const m = e.data;
      if (m.type === "status") { st.backend = m.backend; st.ready = m.ready; st.failed = m.failed;
        if (m.loadingNet) { st.loading = m.loadingNet; st.pct = m.pct; } if (m.loadedNet) { Tele.add("brain", { net: m.loadedNet, ms: Date.now() - Tele.t0, backend: m.backend }); if (st.loading === m.loadedNet) st.loading = null; if (m.loadedNet === "human" && S.phase === "play") say("BRAIN READY. NOW I PLAY LIKE A REAL PERSON."); }
        if (m.failedNet) { st.loading = null; Tele.add("brain", { net: m.failedNet, failed: String(m.error).slice(0, 200), backend: m.backend }); } return; }
      const cb = waits[m.id]; if (cb) { delete waits[m.id]; m.ok ? cb.ok(m) : cb.no(new Error(m.error)); } };
    w.onerror = () => { st.dead = true; for (const k in waits) { waits[k].no(new Error("worker")); delete waits[k]; } };
    w.postMessage({ type: "init" });
  }
  function ask(type, data) { return new Promise((ok, no) => { if (!w || st.dead) return no(new Error("no brain")); const id = ++seq; waits[id] = { ok, no }; w.postMessage(Object.assign({ id, type }, data)); }); }
  const load = (net) => { if (w && !st.dead) w.postMessage({ type: "loadNet", net }); };
  return { start, ask, load, st, usable: () => !!w && !st.dead && st.ready.length > 0, big: () => st.ready.includes("big") };
})();
const movesOf = (g) => g.log.map((m) => ({ p: m.p, col: m.col }));

// ---------- layout ----------
let L = null;
// Layout (Chris picked it in the 2026-12-01 workshop: "big board"): no menu bar; one window fills the screen and the board
// runs its full height, GoMatic's panel takes the rest of the width. Wide screens: W x 342, W 456..760 from the screen's shape.
// Upright screens: the board fills the width at the top and GoMatic's panel sits underneath.
function layout() {
  const r = cv.parentElement.getBoundingClientRect(); const asp = r.width > 0 && r.height > 0 ? r.width / r.height : 4 / 3;
  const tall = asp < 0.9; S.upright = false;
  if (tall) { W = 360; H = clamp(Math.round(W / asp), 460, 820); } else { H = 342; W = clamp(Math.round(H * asp), 456, 760); }
  if (wc.width !== W || wc.height !== H) { wc.width = W; wc.height = H; ctx.imageSmoothingEnabled = false; }
  const dpr = window.devicePixelRatio || 1, cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const sc = Math.min(cw / W, ch / H); VIEW.s = sc; VIEW.ox = (cw - W * sc) / 2; VIEW.oy = (ch - H * sc) / 2;
  const k = Math.max(1, Math.ceil(sc - 0.01)); if (up.width !== W * k || up.height !== H * k) { up.width = W * k; up.height = H * k; } VIEW.k = k;
  const N = game ? game.N : 9, top = 4, bar = ST().bars ? 16 : 0;
  const fit = (avail) => { const cell = Math.floor((avail - 32) / (N - 1)); return { cell, span: cell * (N - 1), bw: cell * (N - 1) + 32 }; };
  if (tall) {
    // upright: the board as wide as the screen at the top, GoMatic's panel under it (in thumb reach)
    const wx = 4, wy = top, ww = W - 8, wh = H - top - 4, inset = 22;
    const f = fit(ww - 20 - bar), bx = wx + Math.round((ww - bar - f.bw) / 2), panelH = 256;
    const py = Math.max(wy + inset + f.bw + 12, wy + wh - panelH - 4 - bar), by = wy + inset + Math.max(4, Math.round((py - 8 - (wy + inset) - f.bw) / 2));
    L = { tall, N, ...f, ww, wh, wx, wy, bx, by, gx: bx + 16, gy: by + 16, px: bx, pw: f.bw, py };
  } else {
    // the board as tall as the screen allows, the panel takes the rest of the width (at least 136)
    const wx = 3, wy = 3, ww = W - 2 * wx, wh = H - 2 * wy, inset = 22;
    let f = fit(wh - inset - 8 - bar); while (ww - bar - f.bw - 30 < 136 && f.cell > 10) f = fit(f.bw - 8 - (N - 1));
    const bx = wx + 8, by = wy + inset + Math.round((wh - inset - 6 - f.bw) / 2), px = bx + f.bw + 10, pw = wx + ww - px - 8 - bar;
    L = { tall, N, ...f, ww, wh, wx, wy, bx, by, gx: bx + 16, gy: by + 16, px, pw, py: wy + inset };
  }
  L.stone = stoneArt(Math.floor(L.cell / 2) - 1);
}
// held upright: the desktop pattern, GoMatic's face and a phone turning on its side
function drawUpright() {
  rect(0, 0, W, H, P50);
  const bw = 240, bh = 190, bx = Math.round((W - bw) / 2), by = Math.round((H - bh) / 2);
  rect(bx + 3, by + 3, bw, bh, BK); rect(bx, by, bw, bh, WH); frame(bx, by, bw, bh); frame(bx + 3, by + 3, bw - 6, bh - 6, BK, 2);
  drawFace(bx + 20, by + 24, "happy", S.t);
  // a phone that tips from upright to sideways and back
  const k = (Math.sin(S.t * 2) + 1) / 2, ang = -Math.PI / 2 * Math.min(1, Math.max(0, k * 1.4 - 0.2)), cx = bx + 170, cy = by + 66;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); ctx.fillStyle = BK; ctx.fillRect(-15, -26, 30, 52); ctx.fillStyle = WH; ctx.fillRect(-12, -21, 24, 40); ctx.fillStyle = BK; ctx.fillRect(-3, 22, 6, 2); ctx.restore();
  text("TURN ME SIDEWAYS", bx + bw / 2, by + 122, { center: true, bold: true });
  text("I ONLY FIT ON A WIDE SCREEN.", bx + bw / 2, by + 142, { center: true });
  text("(ROTATION LOCK OFF)", bx + bw / 2, by + 158, { center: true });
}
const ptXY = (p) => { const [x, y] = game.G.xy(p); return [L.gx + x * L.cell, L.gy + y * L.cell]; };
const COLS = "ABCDEFGHJKLMNOPQRST";
const ptName = (p) => { if (p === PASS) return "PASS"; const [x, y] = game.G.xy(p); return COLS[x] + (game.N - y); };

// ---------- the game ----------
let game = null;
const S = { focus: -1, homeSel: 0, phase: "splash", t: 0, dlg: null, cursor: { x: 4, y: 4 }, hover: -1, touchGhost: -1, padMode: false, mouseMode: !!(navigator.maxTouchPoints || matchMedia("(pointer:coarse)").matches),
  anims: [], say: "", sayT: 0, face: "happy", faceT: 0, hint: null, search: null, searchFor: null, thinkT: 0, toast: "", toastT: 0, boot: 0, updateReady: null };
const rand = Math.random;

function newGame() {
  if (game) sendQuit(game, "new game"); S.focus = -1;
  const N = Settings.size, G = E.make(N), b = new G.Board();
  let human = Settings.color === "white" ? WHITE : Settings.color === "random" ? (rand() < 0.5 ? BLACK : WHITE) : BLACK;
  const st = Settings.mode === "adaptive" ? Profile.get().rating : FIXED[clamp(Settings.level, 0, 9)];
  game = { N, G, b, hist: new Set([b.key()]), human, ai: E.opp ? 0 : 3 - human, st, baseSt: st, komi: Settings.komi, log: [], over: false, result: null,
    dead: new Set(), scoring: false, own: null, humanCaps: 0, first: undefined, mode: Settings.mode, t0: Date.now(), gid: rid(10), trace: [], hints: [], turnT: Date.now() };
  game.ai = 3 - human; S.hint = null; S.search = null; S.cursor = { x: (N / 2) | 0, y: (N / 2) | 0 }; S.anims = [];
  layout();
  S.phase = "play"; S.dlg = null;
  say(human === BLACK ? pick(["YOUR MOVE. GOOD LUCK!", "YOU GO FIRST.", "READY WHEN YOU ARE."]) : pick(["I'LL START.", "MY MOVE FIRST.", "HERE I GO."]));
  S.face = "happy";
  if (Brain.st.dead || (Brain.st.failed.includes("small") && Brain.st.failed.includes("human"))) say(NO_BRAIN, 99);
}
const pick = (a) => a[(rand() * a.length) | 0];
function say(s, t = 3.2) { S.say = s; S.sayT = t; }
function toast(s) { S.toast = s; S.toastT = 2.2; }

function canPlay(p) { const g = game; return g.G.legalFull(g.b, p, g.hist); }
function doMove(p) {
  const g = game, col = g.b.turn, before = g.b.caps[col];
  if (p !== PASS && !canPlay(p)) { Sound.bonk(); toast(g.b.c[p] ? "THAT POINT IS TAKEN" : p === g.b.ko ? "KO: PLAY ELSEWHERE FIRST" : "NOT ALLOWED THERE"); return false; }
  const prevC = g.b.c.slice(), now = Date.now();
  const tr = { p: p === PASS ? "pass" : ptName(p), c: col === BLACK ? "b" : "w", ms: now - g.turnT, at: now - g.t0 };
  if (col === g.ai && g.lastEval) Object.assign(tr, g.lastEval); g.lastEval = null;
  if (col === g.human && S.hint) { tr.hint = ptName(S.hint.p); tr.tookHint = S.hint.p === p; }
  g.trace.push(tr); g.turnT = now;
  g.b.play(p); g.hist.add(g.b.key()); g.log.push({ p, col }); S.hint = null;
  if (g.first === undefined && col === g.human && p !== PASS) g.first = ptName(p);
  if (p === PASS) { Sound.pass(); toast((col === g.human ? "YOU PASS" : "GOMATIC PASSES")); }
  else {
    Sound.stone(); S.anims.push({ k: "drop", p, t: 0 });
    const caps = g.b.caps[col] - before;
    if (caps) {
      Sound.capture(caps);
      for (const q of g.G.PTS) if (prevC[q] && !g.b.c[q] && q !== p) S.anims.push({ k: "poof", p: q, col: prevC[q], t: 0 });
      if (col === g.human) { g.humanCaps += caps; S.face = caps >= 3 ? "oh" : "think"; S.faceT = 1.2; say(caps >= 3 ? pick(["OH NO! MY STONES!", "OUCH.", "I DIDN'T SEE THAT."]) : pick(["NICE CAPTURE.", "HMM.", "FAIR ENOUGH."])); }
      else { S.face = "smug"; S.faceT = 1.2; if (caps >= 2) say(pick(["GOT THEM!", "THOSE ARE MINE.", "CAPTURED!"])); }
    }
  }
  if (g.b.passes >= 2) startScoring();
  if (g.log.length % 6 === 0) saveOpen();
  return true;
}

// ---------- GoMatic's turn ----------
function aiStep(dt) {
  const g = game; if (!g || g.over || g.scoring || g.b.turn !== g.ai || S.dlg) return;
  // GoMatic only ever plays with KataGo (Chris 2026-12-01): until it's ready he waits; where it can't run he says so
  if (!S.search) {
    if (!Brain.usable()) {
      if (brainGone()) { if (S.sayT <= 0) say(NO_BRAIN, 99); S.face = "sad"; }
      else if (S.sayT <= 0) say(Date.now() - Tele.t0 > 30000 ? "MY BRAIN IS SLOW TO LOAD HERE. " + brainLine() : "WAKING UP MY BRAIN...", 2);
      return;
    }
    S.thinkT = 0; S.face = "think"; S.search = brainMove(g);
  }
  S.thinkT += dt; if (rand() < 0.12) Sound.think();
  const s = S.search;
  if (s.light) { if (!s.light.done) { s.light.step(12); return; } if (S.thinkT < 0.55) return; S.search = null; finishLight(g, s.light); return; }
  if (!s.res || S.thinkT < 0.55) return;
  S.search = null; if (s.game !== g) return;
  if (s.res === "fail") { S.search = null; return; }
  finishBrain(g, s.res);
}
const NO_BRAIN = "MY BRAIN CAN'T RUN ON THIS PAGE. PLAY ME IN THE GOMATIC APP.";
const brainGone = () => Brain.st.dead || (Brain.st.failed.includes("small") && Brain.st.failed.includes("human") && !Brain.st.ready.length);
// the light search's strength for a level (old scale), used only when the KataGo brain isn't available
const lightSims = (st) => E.make(9).params(st * 9 / MAXST).sims;
function brainMove(g) {
  if (Math.round(g.st) >= MAXST) Brain.load("big");
  const job = { game: g, res: null };
  Brain.ask("move", { N: g.N, moves: movesOf(g), komi: g.komi, st: g.st, maxMs: 7000 }).then((r) => { job.res = r; }, () => { job.res = "fail"; });
  return job;
}
function react(g, winAi, mv) {
  if (g.mode === "adaptive") g.st = clamp(g.baseSt + (winAi > 0.9 ? -2 : winAi > 0.75 ? -1 : winAi < 0.15 ? 2 : 0), Math.max(0, g.baseSt - 2), Math.min(MAXST - 1, g.baseSt + 2));
  S.face = winAi > 0.75 ? "smug" : winAi < 0.3 ? "worried" : "happy"; S.faceT = 0;
  if (mv !== PASS && rand() < 0.08) say(winAi > 0.7 ? pick(["THIS IS GOING WELL.", "I LIKE MY POSITION."]) : winAi < 0.3 ? pick(["YOU'RE PLAYING WELL.", "TRICKY..."]) : pick(["HMM, HOW ABOUT THIS.", "LET'S SEE...", "INTERESTING."]));
}
function finishBrain(g, r) {
  g.calibrated = r.calibrated; g.engine = r.calibrated ? "katago" : "standin";
  const winAi = g.ai === BLACK ? r.winBlack : 1 - r.winBlack, leadAi = g.ai === BLACK ? r.leadBlack : -r.leadBlack;
  g.own = Float32Array.from(r.ownership); g.ownFromNet = true;
  g.est = { winB: r.winBlack, leadB: r.leadBlack };
  g.lastEval = { winB: Math.round(r.winBlack * 1000) / 1000, leadB: Math.round(r.leadBlack * 10) / 10, visits: r.visits, net: r.net, think: Math.round(S.thinkT * 1000) };
  // resign when truly lost (two moves running), never at the gentlest strengths
  g.lowCount = winAi < 0.03 && g.b.moves > g.N * 2 ? (g.lowCount || 0) + 1 : 0;
  if (g.lowCount >= 2 && g.st >= 8) { endGame({ resign: g.ai }); return; }
  let mv = r.move;
  // you passed and the count already favors GoMatic: he passes too
  if (g.b.last === PASS && g.b.moves > 1 && leadAi > 0.5 && winAi > 0.6) mv = PASS;
  if (mv !== PASS && !canPlay(mv)) mv = r.bestMove !== PASS && canPlay(r.bestMove) ? r.bestMove : PASS;
  react(g, winAi, mv); doMove(mv);
}
function finishLight(g, s) {
  g.calibrated = false; g.engine = "builtin"; g.lastEval = { winAi: Math.round(s.winrate() * 1000) / 1000, sims: s.sims, net: "builtin", think: Math.round(S.thinkT * 1000) };
  g.own = s.ownership(); g.ownFromNet = false;
  const wr = s.winrate();
  if (g.b.moves > g.N * 3 && wr < 0.04 && g.st >= 8) { endGame({ resign: g.ai }); return; }
  let mv = g.G.pick(s, g.st * 9 / MAXST, rand);
  if (g.G.settled(g.b, g.own) && (g.b.last === PASS || g.b.moves > g.N * g.N * 0.6)) mv = PASS;
  if (g.b.last === PASS && g.b.moves > 1) { const d = g.b.territory(g.G.deadStones(g.b, g.own)).diff - g.komi; if ((g.ai === BLACK ? d : -d) > 1 && wr > 0.55) mv = PASS; }
  if (mv !== PASS && !canPlay(mv)) mv = s.ranked().map((m) => m.move).find((m) => m === PASS || canPlay(m));
  if (mv === undefined) mv = PASS;
  react(g, wr, mv); doMove(mv);
}

// ---------- hint ----------
function askHint() {
  const g = game; if (!g || g.over || g.scoring || g.b.turn !== g.human || S.searchFor) return;
  say("LET ME THINK FOR YOU...", 2); Sound.beep();
  if (Brain.usable()) { const job = { game: g, res: null }; S.searchFor = job;
    Brain.ask("hint", { N: g.N, moves: movesOf(g), komi: g.komi }).then((r) => { job.res = r; }, () => { job.res = "fail"; }); return; }
  say(brainGone() ? NO_BRAIN : "STILL WAKING UP. ASK AGAIN IN A MOMENT.", 4);
}
function hintStep() {
  const h = S.searchFor; if (!h) return; const g = game; let move;
  if (h.light) { if (!h.light.done) { h.light.step(10); return; } const r = h.light.ranked().find((m) => m.move === PASS || canPlay(m.move)); move = r ? r.move : undefined; }
  else { if (!h.res) return; if (h.game !== g) { S.searchFor = null; return; } if (h.res === "fail") { S.searchFor = null; say("SORRY, I LOST MY TRAIN OF THOUGHT."); return; } move = h.res.moves.find((m) => m === PASS || canPlay(m)); }
  S.searchFor = null; if (move === undefined || g.b.turn !== g.human) return;
  if (move === PASS) { say("I'D PASS HERE."); g.hints.push({ move: g.log.length + 1, said: "pass" }); return; }
  S.hint = { p: move, t: 0 }; say("TRY " + ptName(move) + ".");
  g.hints.push({ move: g.log.length + 1, said: ptName(move), net: h.res && h.res.net || "builtin" });
  const [x, y] = g.G.xy(move); S.cursor = { x, y };
}

// ---------- end of the game ----------
function startScoring() {
  const g = game; g.scoring = true; S.search = null; g.dead = new Set();
  say("COUNTING...", 6); S.face = "think";
  const light = () => { const s = new g.G.Search(g.b, null, { sims: 3000, komi: g.komi, maxMs: 2500 }).run(); markDead(g, s.ownership(), -0.2); };
  const ask = () => {
    if (game !== g || !g.scoring) return;
    if (!Brain.usable()) { if (brainGone()) light(); else setTimeout(ask, 500); return; }
    Brain.ask("count", { N: g.N, moves: movesOf(g), komi: g.komi }).then((r) => { if (game === g && g.scoring) markDead(g, r.ownership, -0.3, true); }, () => { if (game === g && g.scoring) light(); });
  };
  ask();
}
// stones whose owner (by the estimate) is the other side are dead; own is black's view per board point (or per network index)
function markDead(g, own, cut, net) {
  const N = g.N, ownAt = (p) => { if (!net) return own[p]; const [x, y] = g.G.xy(p); return own[y * N + x]; };
  g.dead = new Set(); const seen = new Set();
  for (const p of g.G.PTS) { if (!g.b.c[p] || seen.has(p)) continue; const ch = g.b.chain(p); ch.forEach((q) => seen.add(q));
    const sign = g.b.c[p] === BLACK ? 1 : -1; let avg = 0; for (const q of ch) avg += ownAt(q) * sign; avg /= ch.length;
    if (avg < cut) ch.forEach((q) => g.dead.add(q)); }
  g.countBy = { dead: [...g.dead].map(ptName), net: net ? "katago" : "builtin" }; g.fixes = 0;
  S.face = "happy"; const sc = score();
  say("MY COUNT: " + (sc.diff > 0 ? "BLACK" : "WHITE") + " BY " + Math.abs(sc.diff) + ". TAP GROUPS TO FIX, THEN DONE.", 30);
}
function toggleDead(p) {
  const g = game; if (!g.b.c[p]) return; const ch = g.b.chain(p), on = !g.dead.has(p);
  // a whole connected area of that colour goes together
  for (const s of ch) on ? g.dead.add(s) : g.dead.delete(s); Sound.beep(); g.fixes = (g.fixes || 0) + 1;
}
function score() { const g = game, t = g.b.territory(g.dead); return { diff: t.diff - g.komi, black: t.black, white: t.white + g.komi, own: t.own, t }; }
// ---------- the count, shown (Chris 2026-12-01: show the counting in a cool way so people understand the score) ----------
// After DONE COUNTING: the dead stones lift off one by one, then every black point (stones and the empty points they surround)
// lights up with a tick while BLACK's counter climbs, then white's, then komi is added to white, then the winner. Any press skips.
function startCount(how) {
  // territory counting (Chris 2026-12-01: "the stones you collected, the spaces you surrounded, and then your bonus"):
  // 1 dead stones come off and join the captor's pile, 2 black's captured stones count up, 3 black's surrounded spaces tick in,
  // 4 the same for white, 5 white's komi bonus. Each step is a list of events played one per tick.
  // Chris 2026-12-01: slower, and a clear break between black's count and white's. Each event has its own time: ticks are a
  // steady beat (slower when there are few), and each side's count is introduced, then held on its total before the next.
  const g = game, t = g.b.territory(g.dead), own = t.own, dead = [...g.dead], ev = [];
  const nTicks = dead.length + g.b.caps[BLACK] + g.b.caps[WHITE] + t.bT + t.wT, beat = clamp(9 / Math.max(1, nTicks), 0.07, 0.16);
  let at = 0.6; const add = (e, wait = beat) => { e.at = at; ev.push(e); at += wait; };
  if (dead.length) { add({ k: "say", text: "DEAD STONES COME OFF" }, 0.7); for (const p of dead) add({ k: "dead", p, to: g.b.c[p] === BLACK ? WHITE : BLACK }); at += 0.8; }
  for (const side of [BLACK, WHITE]) {
    const nm = side === BLACK ? "BLACK" : "WHITE";
    add({ k: "turn", side, text: nm + "'S CAPTURED STONES" }, 0.8);
    for (let i = 0; i < g.b.caps[side]; i++) add({ k: "cap", side });
    at += 0.5; add({ k: "say", side, text: nm + "'S SURROUNDED SPACES" }, 0.7);
    for (const p of g.G.PTS) if ((g.b.c[p] === 0 || g.dead.has(p)) && (side === BLACK ? own[p] > 0 : own[p] < 0)) add({ k: "space", side, p });
    at += 0.3; add({ k: "total", side, text: nm + " HAS " + (side === BLACK ? t.black : t.white) }, 1.6);
  }
  add({ k: "komi", text: "WHITE GETS " + g.komi + " KOMI FOR MOVING SECOND" }, 2.2);
  S.cnt = { g, how, ev, i: 0, t: 0, end: at, own, side: 0, shown: new Set(), gone: new Set(), pile: { 1: 0, 2: 0 }, spaces: { 1: 0, 2: 0 }, phase: "", komi: false, done: false, endT: 0 };
  S.face = "think"; say("LET'S COUNT IT UP.", 30);
}
function countStep(dt) {
  // holding A (or Space/Enter, or a finger on the screen) runs the count four times as fast (Chris: speed it up, don't skip)
  const c = S.cnt; if (!c || c.done) return; c.t += dt * (S.fastKey || S.fastPad || S.fastTouch ? 4 : 1);
  while (c.i < c.ev.length && c.ev[c.i].at <= c.t) {
    const e = c.ev[c.i++];
    if (e.k === "dead") { c.gone.add(e.p); c.pile[e.to]++; S.anims.push({ k: "poof", p: e.p, col: c.g.b.c[e.p], t: 0 }); Sound.tickDead(); }
    else if (e.k === "cap") { c.pile[e.side]++; Sound.tickDead(); }
    else if (e.k === "space") { c.shown.add(e.p); c.spaces[e.side]++; Sound.tick(c.spaces[e.side], e.side - 1); }
    else if (e.k === "turn") { c.side = e.side; c.phase = e.text; Sound.beep(); }
    else if (e.k === "say") { c.phase = e.text; if (e.side) c.side = e.side; }
    else if (e.k === "total") { c.phase = e.text; c.held = e.side; Sound.select(); }
    else if (e.k === "komi") { c.komi = true; c.side = WHITE; c.phase = e.text; Sound.select(); }
  }
  if (c.t >= c.end) { c.done = true; S.cnt = null; endGame(Object.assign({}, c.how, { counted: true })); }
}
function skipCount() { const c = S.cnt; if (!c) return; c.done = true; S.cnt = null; endGame(Object.assign({}, c.how, { counted: true })); }
function drawCountBanner() {
  const c = S.cnt, g = game; if (!c) return;
  const w = Math.min(L.bw - 16, 280), x = L.bx + (L.bw - w) / 2, h = 84, y = L.by + L.bw / 2 - h / 2;
  card(x, y, w, h);
  [BLACK, WHITE].forEach((side, k) => {
    const cx = x + 8 + k * (w / 2), cw = w / 2 - 14, tot = c.pile[side] + c.spaces[side] + (side === WHITE && c.komi ? g.komi : 0);
    if (c.side === side) { rect(cx - 4, y + 4, w / 2 - 6, 20, BK); }
    const ink = c.side === side ? WH : BK;
    disc(cx + 6, cy(y), 5, ink); if (side === WHITE) disc(cx + 6, cy(y), 4, ink === WH ? BK : WH);
    text(String(tot), cx + 16, y + 7, { scale: 2, bold: true, col: ink });
    text("SPACES " + c.spaces[side], cx, y + 26); text("CAPTURES " + c.pile[side], cx, y + 36);
    // the captured stones themselves, in a growing row
    const n = c.pile[side], fit = Math.floor((cw - 14) / 7);
    for (let i = 0; i < Math.min(n, fit); i++) { const sx = cx + 3 + i * 7, sy = y + 50; disc(sx, sy, 3, BK); if (side === BLACK) disc(sx, sy, 2, WH); }
    if (n > fit) text("+" + (n - fit), cx + 3 + fit * 7, y + 47);
    if (side === WHITE && c.komi) text("+" + g.komi + " KOMI", cx, y + 58);
  });
  rect(x + w / 2, y + 6, 1, h - 24, BK); rect(x + 6, y + h - 16, w - 12, 1, BK);
  text(c.phase || "COUNTING", x + w / 2, y + h - 11, { center: true });
  function cy(y0) { return y0 + 13; }
}

function endGame(how) {
  const g = game; if (g.over) return;
  if (!how.resign && !how.counted && !S.cnt && g.scoring) { startCount(how); return; } g.over = true; g.scoring = false; S.search = null; S.searchFor = null;
  let winner, margin = 0, line;
  if (how.resign) { winner = 3 - how.resign; line = (how.resign === g.human ? "YOU RESIGNED" : "GOMATIC RESIGNS"); margin = 12; }
  else { const sc = score(); winner = sc.diff > 0 ? BLACK : WHITE; margin = Math.abs(sc.diff);
    line = (winner === BLACK ? "BLACK" : "WHITE") + " WINS BY " + margin + " (" + sc.black + " TO " + sc.white + ")"; g.tally = sc.t; }
  const won = winner === g.human; g.result = { winner, margin, line, won };
  Games.add({ t: g.t0 || Date.now(), secs: Math.round((Date.now() - (g.t0 || Date.now())) / 1000), size: g.N, komi: g.komi, human: g.human, mode: g.mode,
    st: Math.round(g.baseSt * 10) / 10, level: rankOf(g.baseSt), rules: "Japanese", moves: movesOf(g), dead: [...g.dead],
    re: (winner === BLACK ? "B+" : "W+") + (how.resign ? "R" : margin), won, calibrated: g.calibrated !== false, engine: g.engine || "katago" });
  let moved = 0; const stBefore = Profile.get().rating;
  if (g.mode === "adaptive" && g.engine === "katago") moved = Profile.record(won, margin, { st: g.baseSt, size: g.N, mode: g.mode, first: g.first, caps: g.humanCaps });
  Tele.add("game", gameRecord(g, { result: (winner === BLACK ? "B+" : "W+") + (how.resign ? "R" : margin), won, resign: how.resign ? (how.resign === g.human ? "you" : "gomatic") : null,
    count: g.countBy || null, finalDead: [...g.dead].map(ptName), fixes: g.fixes || 0, ratingBefore: stBefore, ratingAfter: Profile.get().rating }));
  clearOpen(); setTimeout(() => Tele.flush(), 1500);
  setTimeout(maybeUpdate, 4000);
  won ? Sound.win() : Sound.lose(); S.face = won ? "sad" : "smug"; S.faceT = 0;
  const learn = g.mode === "adaptive" && moved ? "NEXT GAME I'LL PLAY LIKE A " + rankOf(Profile.get().rating) + (moved > 0 ? " (UP " : " (DOWN ") + Math.abs(moved) + ")." : "";
  openDialog(resultDialog(won, line, learn));
}

// ---------- dialogs ----------
// a dialog: {title, lines, rows:[{kind:"choice",label,opts,get,set}|{kind:"buttons",btns:[{label,act,def}]}], sel, bsel, onBack}
function openDialog(d) { d.sel = d.sel || d.rows.findIndex((r) => r.kind !== "text"); d.bsel = d.bsel || 0; S.dlg = d; d.t = 0; }
function closeDialog() { S.dlg = null; }
function controlPanel(first) {
  const pr = Profile.get();
  const rows = [
    { kind: "choice", label: "MODE", opts: ["ADAPTIVE", "FIXED"], get: () => Settings.mode === "adaptive" ? 0 : 1, set: (i) => { Settings.mode = i ? "fixed" : "adaptive"; } },
    { kind: "choice", label: "LEVEL", opts: RANK_NAMES.map((n, i) => (i + 1) + "  " + n), get: () => Settings.level, set: (i) => { Settings.level = i; },
      hide: () => Settings.mode === "adaptive", note: () => Settings.level === 9 ? "NO MERCY" : "PLAYS LIKE A REAL " + RANK_NAMES[clamp(Settings.level, 0, 9)] },
    { kind: "text", hide: () => Settings.mode !== "adaptive", text: () => pr.games ? "I'VE LEARNED FROM " + pr.games + " GAME" + (pr.games > 1 ? "S" : "") + " WITH YOU." : "I'LL LEARN YOUR LEVEL AS WE PLAY.",
      text2: () => "NEXT GAME I'LL PLAY LIKE " + rankOf(pr.rating) + (pr.games ? "  (W " + pr.wins + " L " + pr.losses + ")" : "") },
    { kind: "choice", label: "YOU PLAY", opts: ["BLACK", "WHITE", "RANDOM"], get: () => ["black", "white", "random"].indexOf(Settings.color), set: (i) => { Settings.color = ["black", "white", "random"][i]; } },
    { kind: "choice", label: "BOARD", opts: ["9 X 9", "13 X 13"], get: () => Math.max(0, [9, 13].indexOf(Settings.size)), set: (i) => { Settings.size = [9, 13][i]; } },
    { kind: "buttons", btns: [{ label: "PLAY", def: true, act: () => { saveSettings(); Sound.select(); newGame(); } }].concat(first ? [] : [{ label: "CANCEL", act: () => { Sound.beep(); closeDialog(); } }]) },
  ];
  return { title: "GOMATIC SETTINGS", rows, onBack: first ? null : () => closeDialog() };
}
// asked once, the first time: may GoMatic send what happens in your games to the studio
function shareDialog() {
  return { title: "HELP GOMATIC LEARN", lines: ["MAY GOMATIC SEND HOW YOUR GAMES GO", "(MOVES, TIMES, HINTS, HIS THINKING) TO", "IDLE LOOPING STUDIOS? IT'S ANONYMOUS:", "NO NAME, NO ACCOUNT. SWITCH IT IN THE MENU."],
    rows: [{ kind: "buttons", btns: [{ label: "SURE", def: true, act: () => { Sound.select(); Tele.set("yes"); closeDialog(); } }, { label: "NO THANKS", act: () => { Sound.beep(); Tele.set("no"); closeDialog(); } }] }] };
}
function menuDialog() {
  const g = game, live = g && !g.over && !g.scoring;
  const btns = [["RESUME", () => closeDialog()], ["NEW GAME", () => openDialog(controlPanel(false))], ["HOME", () => goHome()]];
  if (live) btns.push(["PASS", () => { closeDialog(); if (g.b.turn === g.human) doMove(PASS); else toast("WAIT FOR YOUR TURN"); }], ["RESIGN", () => openDialog(confirmDialog("RESIGN THIS GAME?", "RESIGN", () => endGame({ resign: g.human })))]);
  btns.push([() => "SOUND: " + (Sound.muted() ? "OFF" : "ON"), () => { Sound.toggle(); }]);
  btns.push([() => "LOOK: " + (Settings.style === 3 ? "WORKSTATION" : "DESKTOP"), () => { Settings.style = Settings.style === 3 ? 1 : 3; saveSettings(); layout(); }]);
  btns.push([() => "SEND PLAY DATA: " + (Tele.on() ? "ON" : "OFF"), () => { Tele.set(Tele.on() ? "no" : "yes"); toast(Tele.on() ? "THANKS! PLAY DATA ON" : "PLAY DATA OFF"); }]);
  btns.push([() => "COPY MY GAMES (" + Games.list().length + ")", () => { const t = Games.all();
    if (!t) { toast("NO FINISHED GAMES YET"); return; }
    try { navigator.clipboard.writeText(t).then(() => toast("COPIED AS SGF"), () => toast("COPY DIDN'T WORK HERE")); } catch (e) { toast("COPY DIDN'T WORK HERE"); } }]);
  btns.push(["FORGET ME", () => openDialog(confirmDialog("FORGET EVERYTHING I'VE LEARNED ABOUT YOU?", "FORGET", () => { Profile.reset(); Games.clear(); toast("MEMORY CLEARED"); closeDialog(); }))]);
  if (S.updateReady) btns.push(["LOAD NEW BUILD", () => reloadBuild()]);
  return { title: "GOMATIC", rows: btns.map(([label, act]) => ({ kind: "buttons", wide: true, btns: [{ label, act: () => { Sound.beep(); act(); } }] })), onBack: () => closeDialog() };
}
function confirmDialog(q, yes, act) {
  return { title: q, rows: [{ kind: "buttons", btns: [{ label: "CANCEL", act: () => { Sound.beep(); closeDialog(); } }, { label: yes, def: true, act: () => { Sound.beep(); act(); } }] }], onBack: () => closeDialog() };
}
function resultDialog(won, line, learn) {
  return { title: won ? "YOU WIN!" : "GOMATIC WINS", big: true, lines: [line].concat(learn ? [learn] : []),
    rows: [{ kind: "buttons", btns: [{ label: "PLAY AGAIN", def: true, act: () => { Sound.select(); newGame(); } }, { label: "SETTINGS", act: () => { Sound.beep(); openDialog(controlPanel(true)); } }, { label: "HOME", act: () => { Sound.beep(); goHome(); } }] }],
    onBack: () => closeDialog() };
}
// geometry of the open dialog (also used for clicks)
function dialogGeom(d) {
  const rows = d.rows.filter((r) => !r.hide || !r.hide()); const w = Math.min(W - 40, d.wide ? 380 : 340);
  let h = 14 + (d.big ? 16 : 10) + 6 + (d.lines ? d.lines.length * 11 + 4 : 0);
  const geo = [];
  for (const r of rows) {
    const rh = r.kind === "buttons" ? 22 : r.kind === "text" ? 24 : r.note ? 29 : 18; geo.push({ r, y: h, h: rh }); h += rh + 3;
  }
  h += 12; const x = Math.round((W - w) / 2), y = Math.round(20 + (H - 20 - h) / 2);
  return { x, y, w, h, rows: geo };
}
function drawDialog(d) {
  const G = dialogGeom(d), { x, y, w, h } = G;
  const tb = dialogFrame(x, y, w, h), st = ST(), dink = st.tmode ? BK : BK, tcol = st.bevel ? WH : dink;
  let ty = y + 14;
  if (tb) { text(d.title, x + 8, y + 6, { bold: true, col: WH }); ty += 8; }
  else if (d.big) { text(d.title, x + w / 2, ty, { center: true, bold: true, scale: 2, col: dink }); ty += 20; } else { text(d.title, x + w / 2, ty, { center: true, bold: true, col: dink }); ty += 14; }
  if (tb && d.big) { text(d.title, x + w / 2, ty, { center: true, bold: true, scale: 2, col: BK }); ty += 20; }
  if (d.lines) { for (const l of d.lines) { text(l, x + w / 2, ty, { center: true, col: dink }); ty += 11; } }
  const vis = G.rows.map((g) => g.r), selR = d.rows[d.sel];
  G.rows.forEach(({ r, y: ry, h: rh }) => {
    const yy = y + ry, on = r === selR;
    if (r.kind === "text") { text(r.text(), x + w / 2, yy + 3, { center: true, col: dink }); text(r.text2(), x + w / 2, yy + 14, { center: true, col: dink }); }
    else if (r.kind === "choice") {
      text(r.label, x + 16, yy + 5, { bold: true, col: dink }); const cx = x + 112, cw = w - 112 - 16;
      if (on) { rect(x + 8, yy + 6, 4, 5, BK); }
      const label = r.opts[r.get()], multi = r.opts.length > 1;
      if (st.bevel) { bevel(cx, yy, cw, 17, false, on ? NAVY : WH); } else if (st.tmode) { rect(cx, yy, cw, 17, on ? TCYAN : BK); } else rbox(cx, yy, cw, 17, on ? BK : WH, BK, 3);
      const cc = st.bevel ? (on ? WH : BK) : st.tmode ? (on ? BK : TGRAY) : on ? WH : BK;
      text(label, cx + cw / 2, yy + 5, { center: true, col: cc });
      if (multi) { text("<", cx + 5, yy + 5, { col: cc }); text(">", cx + cw - 10, yy + 5, { col: cc }); }
      if (r.note && r.note()) text(r.note(), cx + cw / 2, yy + 20, { center: true, col: dink });
    } else if (r.kind === "buttons") {
      const n = r.btns.length, bw = r.wide ? 160 : Math.min(96, (w - 30 - (n - 1) * 8) / n), tot = n * bw + (n - 1) * 8; let bx = x + (w - tot) / 2;
      r.btns.forEach((b, i) => {
        const lab = typeof b.label === "function" ? b.label() : b.label, sel = on && d.bsel === i;
        if (st.tmode) { if (sel) rect(bx, yy, bw, 17, TBLUE); text("[ " + lab + " ]", bx + bw / 2, yy + 5, { center: true, col: sel ? TYEL : BK }); }
        else button(bx, yy, bw, 17, lab, { sel, def: b.def });
        b._r = [bx, yy, bw, 17]; bx += bw + 8;
      });
    }
    r._y = [yy, rh];
  });
  d._g = G;
}
function dialogRows(d) { return d.rows.filter((r) => r.kind !== "text" && (!r.hide || !r.hide())); }
function dialogInput(k) {
  const d = S.dlg, rows = dialogRows(d); let r = d.rows[d.sel]; if (!rows.includes(r)) { d.sel = d.rows.indexOf(rows[0]); r = rows[0]; }
  const i = rows.indexOf(r);
  if (k === "up" || k === "down") { const j = clamp(i + (k === "up" ? -1 : 1), 0, rows.length - 1); if (j !== i) { d.sel = d.rows.indexOf(rows[j]); d.bsel = Math.max(0, rows[j].btns ? rows[j].btns.findIndex((b) => b.def) : 0); Sound.beep(); } return; }
  if (k === "left" || k === "right") {
    const s = k === "left" ? -1 : 1;
    if (r.kind === "choice" && r.opts.length > 1) { r.set((r.get() + s + r.opts.length) % r.opts.length); Sound.beep(); }
    else if (r.kind === "buttons") { const j = clamp(d.bsel + s, 0, r.btns.length - 1); if (j !== d.bsel) { d.bsel = j; Sound.beep(); } }
    return;
  }
  if (k === "a") { if (r.kind === "buttons") r.btns[d.bsel].act(); else if (r.kind === "choice") dialogInput("right"); return; }
  if (k === "b" || k === "start") { if (d.onBack) { Sound.beep(); d.onBack(); } }
}
function dialogClick(x, y) {
  const d = S.dlg; if (!d._g) return; const G = d._g;
  if (x < G.x || x > G.x + G.w || y < G.y || y > G.y + G.h) return;
  for (const r of dialogRows(d)) {
    if (!r._y) continue; const [yy, rh] = r._y; if (y < yy - 3 || y > yy + rh + 2) continue;
    d.sel = d.rows.indexOf(r);
    if (r.kind === "choice") { const cx = G.x + 112, cw = G.w - 128; dialogInput(x < cx + cw / 2 ? "left" : "right"); }
    if (r.kind === "buttons") r.btns.forEach((b, i) => { if (b._r && x >= b._r[0] - 3 && x <= b._r[0] + b._r[2] + 3) { d.bsel = i; b.act(); } });
    return;
  }
}

// ---------- the little computer ----------
// GoMatic himself: a boxy personal computer with an antenna and a face on its screen. moods: happy, think, smug, oh, worried, sad
function drawFace(x, y, mood, t) {
  x |= 0; y |= 0;
  const bob = mood === "think" ? Math.round(Math.sin(t * 8)) : 0;
  // antenna
  rect(x + 21, y + 1 + bob, 1, 6 - bob, BK); disc(x + 21, y + 1 + bob, 2, BK); if (mood === "think" && (t * 4 | 0) % 2) rect(x + 21, y + 1 + bob, 1, 1, WH);
  // case
  rbox(x + 2, y + 7, 40, 34, WH, BK, 3); rect(x + 3, y + 39, 38, 1, BK); rect(x + 4, y + 8, 1, 30, BK);
  // screen
  rbox(x + 8, y + 11, 28, 20, WH, BK, 2);
  // slot and badge
  rect(x + 24, y + 34, 13, 2, BK); rect(x + 8, y + 34, 3, 2, BK);
  // base
  rect(x + 6, y + 41, 32, 1, BK); rect(x + 4, y + 42, 36, 4, P50); frame(x + 4, y + 42, 36, 4);
  // the face
  const blink = mood !== "sad" && ((t % 4.3) < 0.12);
  const ex = mood === "think" ? Math.round(Math.sin(t * 2.6) * 2) : 0;
  const eye = (cx) => {
    if (blink) { rect(cx - 1, y + 18, 3, 1, BK); return; }
    if (mood === "smug") { rect(cx - 1, y + 18, 3, 1, BK); rect(cx - 1, y + 17, 3, 1, BK); return; }
    if (mood === "oh") { rect(cx - 1, y + 15, 3, 4, BK); return; }
    if (mood === "sad") { rect(cx - 1, y + 17, 3, 1, BK); rect(cx, y + 18, 1, 2, BK); return; }
    rect(cx + ex, y + 15, 2, 4, BK);
  };
  eye(x + 16); eye(x + 27);
  const mx = x + 22, my = y + 24;
  if (mood === "happy" || mood === "smug") { rect(mx - 5, my - 1, 1, 1, BK); rect(mx - 4, my, 9, 1, BK); rect(mx + 5, my - 1, 1, 1, BK); if (mood === "smug") rect(mx + 6, my - 2, 1, 1, BK); }
  else if (mood === "oh") { frame(mx - 2, my - 2, 4, 4); }
  else if (mood === "think") { rect(mx - 3, my, 7, 1, BK); }
  else if (mood === "worried") { rect(mx - 4, my, 3, 1, BK); rect(mx - 1, my - 1, 3, 1, BK); rect(mx + 2, my, 3, 1, BK); }
  else if (mood === "sad") { rect(mx - 5, my + 1, 1, 1, BK); rect(mx - 4, my, 9, 1, BK); rect(mx + 5, my + 1, 1, 1, BK); }
}

// ---------- the desktop, window and board ----------
function drawDesktop() { const st = ST(); rect(0, 0, W, H, st.bevel ? TEAL : st.tmode ? TBLUE : P50); if (st.tmode) for (let y = 0; y < H; y += 9) for (let x = (y / 9 & 1) * 3; x < W; x += 6) rect(x, y + 4, 1, 1, "#0000d0"); }
function drawWindow(x, y, w, h, title) {
  const st = ST();
  if (st.bevel) {
    bevel(x, y, w, h, true); const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, NAVY); g.addColorStop(1, "#1084d0");
    ctx.fillStyle = g; ctx.fillRect(x + 3, y + 3, w - 6, 16); text(title, x + 8, y + 7, { bold: true, col: WH });
    for (let i = 0; i < 3; i++) { const bx = x + w - 22 - i * 18; bevel(bx, y + 5, 16, 12, true); if (i === 0) { for (let k = 0; k < 6; k++) { rect(bx + 5 + k, y + 8 + k, 2, 1, BK); rect(bx + 10 - k, y + 8 + k, 2, 1, BK); } } else if (i === 1) frame(bx + 4, y + 7, 8, 7, BK); else rect(bx + 4, y + 13, 6, 2, BK); }
    rect(x + 3, y + 20, w - 6, h - 23, GRAY); return;
  }
  if (st.tmode) { tbox(x, y, w, h, TGRAY); const tw = textW(title) + 12; rect(x + (w - tw) / 2, y, tw, 9, TBLUE); text(title, x + w / 2, y + 1, { center: true, col: TYEL }); return; }
  if (st.id === 2) rect(x + 2, y + 2, w, h, BK);
  rect(x + 1, y + 1, w + 1, h + 1, BK); rect(x, y, w, h, WH); frame(x, y, w, h);
  if (st.bars) {
    // the first-generation window: scroll bars down the right and along the bottom, a resize box in the corner
    const sx = x + w - 16, sy = y + h - 16;
    rect(sx, y + 19, 1, h - 19, BK); rect(x, sy, w, 1, BK);
    rect(sx + 1, y + 36, 15, sy - y - 52, P50); rect(x + 17, sy + 1, sx - x - 33, 15, P50);
    const arrow = (ax, ay, dir) => { rect(ax, ay, 15, 15, WH); frame(ax, ay, 15, 15); for (let i = 0; i < 4; i++) { const l = 1 + 2 * i;
      if (dir === "up") rect(ax + 7 - i, ay + 4 + i, l, 1, BK); else if (dir === "dn") rect(ax + 7 - i, ay + 10 - i, l, 1, BK); else if (dir === "lf") rect(ax + 4 + i, ay + 7 - i, 1, l, BK); else rect(ax + 10 - i, ay + 7 - i, 1, l, BK); } };
    arrow(sx + 1, y + 20, "up"); arrow(sx + 1, sy - 16, "dn"); arrow(x + 1, sy + 1, "lf"); arrow(sx - 16, sy + 1, "rt");
    rect(sx + 1, sy + 1, 15, 15, WH); frame(sx + 4, sy + 4, 7, 7); rect(sx + 7, sy + 7, 6, 6, WH); frame(sx + 7, sy + 7, 6, 6);
  }
  // title bar: stripes, a close box at the left, the title on a white gap
  rect(x + 1, y + 1, w - 2, 18, WH); for (let i = 0; i < 6; i++) rect(x + 2, y + 4 + i * 2, w - 4, 1, BK);
  rect(x + 8, y + 3, 13, 13, WH); frame(x + 9, y + 4, 11, 11);
  const tw = textW(title, { bold: true }) + 16; rect(x + (w - tw) / 2, y + 2, tw, 15, WH); text(title, x + w / 2, y + 6, { center: true, bold: true });
  rect(x, y + 19, w, 1, BK);
}
// a small square marking whose point this is (o > 0 black's)
function mark(x, y, o) { if (o > 0) rect(x - 3, y - 3, 7, 7, BK); else { rect(x - 3, y - 3, 7, 7, WH); frame(x - 3, y - 3, 7, 7); } }
function drawBoard() {
  const g = game, { bx, by, bw, gx, gy, cell, N, stone } = L;
  const st = ST(), bg = st.bevel ? WOOD : st.tmode ? "#000060" : WH, ln = st.bevel ? WOODL : st.tmode ? TGRAY : BK;
  if (st.bevel) { bevel(bx - 2, by - 2, bw + 4, bw + 4, false); rect(bx, by, bw, bw, WOOD); for (let i = 0; i < bw; i += 3) rect(bx, by + i, bw, 1, i % 7 ? "#d3a654" : "#dcb468"); }
  else if (st.tmode) tbox(bx, by, bw, bw, TGRAY, bg);
  else { rect(bx + 2, by + 2, bw, bw, BK); rect(bx, by, bw, bw, WH); frame(bx, by, bw, bw); }
  for (let i = 0; i < N; i++) { rect(gx, gy + i * cell, (N - 1) * cell + 1, 1, ln); rect(gx + i * cell, gy, 1, (N - 1) * cell + 1, ln); }
  rect(gx - 1, gy - 1, (N - 1) * cell + 3, 1, ln); rect(gx - 1, gy + (N - 1) * cell + 1, (N - 1) * cell + 3, 1, ln);
  rect(gx - 1, gy - 1, 1, (N - 1) * cell + 3, ln); rect(gx + (N - 1) * cell + 1, gy - 1, 1, (N - 1) * cell + 3, ln);
  const stars = N === 9 ? [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]] : N === 13 ? [[3, 3], [9, 3], [6, 6], [3, 9], [9, 9]] : [[3, 3], [9, 3], [15, 3], [3, 9], [9, 9], [15, 9], [3, 15], [9, 15], [15, 15]];
  for (const [x, y] of stars) rect(gx + x * cell - 1, gy + y * cell - 1, 3, 3, ln);
  const lab = st.bevel ? WOODL : st.tmode ? TYEL : BK;
  for (let i = 0; i < N; i++) { text(COLS[i], gx + i * cell, by + 4, { center: true, col: lab }); text(String(N - i), bx + 7, gy + i * cell - 3, { center: true, col: lab }); }
  const dead = g.scoring || g.over ? g.dead : null, sc = g.scoring || (g.over && !g.result.line.includes("RESIGN")) ? g.b.area(g.dead) : null;
  const animP = new Set(S.anims.filter((a) => a.k === "drop").map((a) => a.p));
  for (const p of g.G.PTS) {
    const c = g.b.c[p]; const [x, y] = ptXY(p), r = stone.r;
    if (c) {
      const cnt = S.cnt && S.cnt.g === g ? S.cnt : null;
      // after the count the dead stones stay off the board; their points show whose they became
      if (g.over && g.dead.has(p) && !cnt) { const o = sc && sc.own[p]; if (o) mark(x, y, o); continue; }
      if (cnt && cnt.gone.has(p)) { if (cnt.shown.has(p)) { const o = cnt.own[p]; mark(x, y, o); } continue; }
      const isDead = dead && dead.has(p);
      const d = c;
      let img = d === BLACK ? (isDead ? stone.gb : stone.b) : (isDead ? stone.gw : stone.w);
      if (animP.has(p)) { const a = S.anims.find((a) => a.k === "drop" && a.p === p); if (a.t < 0.05) img = d === BLACK ? stone.gb : stone.gw; }
      ctx.drawImage(img, x - r, y - r);
      if (isDead) { rect(x - 3, y - 3, 7, 7, d === BLACK ? WH : BK); }
      if (p === g.b.last && !dead) { const mc = d === BLACK ? WH : BK; frame(x - 3, y - 3, 7, 7, mc); }

    } else if (sc && sc.own[p] && (!S.cnt || S.cnt.shown.has(p))) { const o = sc.own[p]; mark(x, y, o); }
  }
  for (const a of S.anims) if (a.k === "poof") { const [x, y] = ptXY(a.p), r = Math.round(stone.r * (1 - a.t / 0.3)); if (r > 1) { ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip(); rect(x - r, y - r, 2 * r + 1, 2 * r + 1, a.col === BLACK ? P50 : P25); ctx.restore(); } }
  // hint: a blinking ring
  if (S.hint) { const [x, y] = ptXY(S.hint.p); if ((S.hint.t * 3 | 0) % 2 === 0) { ctx.drawImage(g.human === BLACK ? stone.gb : stone.gw, x - stone.r, y - stone.r); } frame(x - stone.r - 2, y - stone.r - 2, 2 * stone.r + 5, 2 * stone.r + 5, BK, 1); }
  // where you'd play: the cursor (pad/keys) or the mouse/touch ghost
  if (!g.over && !S.dlg && S.focus < 0) {
    const show = g.scoring ? -1 : (S.mouseMode ? (S.touchGhost >= 0 ? S.touchGhost : S.hover) : g.G.pt(S.cursor.x, S.cursor.y));
    if (show >= 0 && !g.b.c[show] && g.b.turn === g.human && !g.scoring) { const [x, y] = ptXY(show); ctx.drawImage(g.human === BLACK ? stone.gb : stone.gw, x - stone.r, y - stone.r); }
    if (!S.mouseMode) { const p = g.G.pt(S.cursor.x, S.cursor.y), [x, y] = ptXY(p), r = stone.r + 2, k = 5;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const cx = x + sx * r, cy = y + sy * r; rect(sx < 0 ? cx : cx - k + 1, cy, k, 1, BK); rect(cx, sy < 0 ? cy : cy - k + 1, 1, k, BK);
        rect(sx < 0 ? cx + 1 : cx - k + 1, cy + (sy < 0 ? 1 : -1), k - 1, 1, WH); } }
  }
}
function drawPanel() {
  const g = game, x = L.px, w = L.pw; let y = L.py;
  // GoMatic and what he's saying
  card(x, y, w, 64);
  const mood = S.faceT > 0 || S.face !== "happy" ? S.face : "happy";
  if (ST().tmode) rect(x + 5, y + 6, 44, 52, "#a8a8a8");
  drawFace(x + 4, y + 8, mood, S.t);
  text("GOMATIC", x + 52, y + 8, { bold: true, col: ST().tmode ? TYEL : undefined });
  const lvl = g.mode === "adaptive" ? "ADAPTIVE" : "LEVEL " + (Settings.level + 1);
  text(lvl, x + 52, y + 19); text(g.engine === "builtin" ? "BUILT-IN AI" : g.calibrated === false ? "WARMING UP" : rankLine(g.baseSt).replace("PLAYS LIKE ", "LIKE A "), x + 52, y + 29);
  const yours = g.human === BLACK ? "YOU: BLACK" : "YOU: WHITE"; text(yours, x + 52, y + 39);
  const status = g.over ? (g.result.won ? "YOU WON" : "I WON") : g.scoring ? "COUNTING" : S.search ? "THINKING" + ".".repeat((S.t * 3 | 0) % 4) : g.b.turn === g.human ? "YOUR MOVE" : "";
  rect(x + 52, y + 50, w - 56, 10, ST().hi); text(status, x + 55, y + 52, { col: ST().hiInk });
  y += 68;
  // the speech line
  card(x, y, w, 40);
  if (S.say) { const words = S.say.split(" "), lines = []; let ln = ""; for (const wd of words) { if ((ln + " " + wd).trim().length * 6 > w - 10) { lines.push(ln); ln = wd; } else ln = (ln + " " + wd).trim(); } lines.push(ln);
    lines.slice(0, 3).forEach((l, i) => text(l, x + 5, y + 5 + i * 11)); }
  y += 44;
  // captures and move
  card(x, y, w, 36);
  const mini = (cx, cy, col) => { disc(cx, cy, 3, BK); if (col === WHITE) disc(cx, cy, 2, WH); };
  mini(x + 9, y + 9, g.human); text("YOU", x + 16, y + 6); text(String(g.b.caps[g.human]), x + w - 8, y + 6, { right: true });
  mini(x + 9, y + 20, g.ai); text("GOMATIC", x + 16, y + 17); text(String(g.b.caps[g.ai]), x + w - 8, y + 17, { right: true });
  text("MOVE " + g.b.moves + "   KOMI " + g.komi, x + 5, y + 27);
  y += 40;
  // who's ahead (Chris picked "win chance" in the 2026-12-01 workshop): GoMatic's own estimate after each of his moves
  if (g.est && !g.over) {
    card(x, y, w, 28);
    const youW = g.human === BLACK ? g.est.winB : 1 - g.est.winB, lead = (g.human === BLACK ? 1 : -1) * g.est.leadB;
    {
      text("YOU " + Math.round(youW * 100) + "%", x + 5, y + 4); text(Math.round((1 - youW) * 100) + "% GOMATIC", x + w - 5, y + 4, { right: true });
      const st = ST(), fg = st.bevel ? NAVY : st.tmode ? TCYAN : BK, bk = st.bevel ? WH : st.tmode ? TBLUE : P25, ln = st.tmode ? TGRAY : BK;
      const bx = x + 5, bw2 = w - 10, fw = Math.round((bw2 - 2) * youW); frame(bx, y + 15, bw2, 9, ln); rect(bx + 1, y + 16, fw, 7, fg); rect(bx + 1 + fw, y + 16, bw2 - 2 - fw, 7, bk);
      rect(bx + Math.round(bw2 / 2), y + 13, 1, 13, ln);
    }
    y += 32;
  }
  // buttons
  const bw = (w - 6) / 2; S.panelBtns = [];
  const btn = (bx, by, bw, label, act, on = true) => {
    const i = S.panelBtns.length, foc = S.focus === i && !S.mouseMode;
    button(bx, by, bw, 17, label, { sel: foc, off: !on }); S.panelBtns.push({ r: [bx, by, bw, 17], act, on }); };
  if (S.cnt) { const coarse = matchMedia("(pointer:coarse)").matches && !S.padMode;
    text(coarse ? "HOLD THE SCREEN: FASTER" : "HOLD A: FASTER  START: SKIP", x + w / 2, y + 3, { center: true, col: ST().tmode ? TGRAY : BK });
    btn(x, y + 14, w, "SKIP", () => { Sound.beep(); skipCount(); }); }
  else if (g.scoring) { btn(x, y, w, "DONE COUNTING", () => endGame({})); btn(x, y + 21, w, "KEEP PLAYING", () => { g.scoring = false; g.dead.clear(); g.b.passes = 0; say("OK, PLAY ON."); }); }
  else if (g.over) { btn(x, y, bw, "AGAIN", () => newGame()); btn(x + bw + 6, y, bw, "SETTINGS", () => openDialog(controlPanel(true))); }
  else { const my = g.b.turn === g.human; btn(x, y, bw, "PASS", () => doMove(PASS), my); btn(x + bw + 6, y, bw, "HINT", askHint, my); btn(x, y + 21, bw, "RESIGN", () => openDialog(confirmDialog("RESIGN THIS GAME?", "RESIGN", () => endGame({ resign: g.human })))); btn(x + bw + 6, y + 21, bw, "MENU", () => openDialog(menuDialog())); }
  y += 42;
  const ink = ST().tmode ? TGRAY : BK;
  if ((S.padMode || !S.mouseMode) && !matchMedia("(pointer:coarse)").matches || S.padMode) { text(S.cnt ? "" : g.scoring ? "A MARK  X DONE" : S.focus >= 0 ? "LEFT: BACK TO BOARD" : "RIGHT EDGE: BUTTONS", x + w / 2, y + 2, { center: true, col: ink }); }
  text(brainLine(), x + w / 2, y + 14, { center: true, col: ink });
}

// what GoMatic is thinking with, for the panel
function brainLine() {
  const b = Brain.st, hw = b.backend === "webgpu" || b.backend === "webgl" ? "GPU" : b.backend ? "CPU" : "";
  if (b.dead || (!b.ready.length && b.failed.length)) return "BRAIN: BUILT-IN";
  if (b.loading && !b.ready.includes(b.loading)) return "LOADING " + { human: "HUMAN", big: "BIG", small: "SMALL" }[b.loading] + " BRAIN " + b.pct + "%";
  if (!b.ready.length) return "WAKING UP...";
  const lvl = game ? clamp(Math.round(game.st), 0, 9) : 0, want = lvl === 9 ? "big" : "human";
  const using = b.ready.includes(want) ? want : ["big", "human", "small"].find((n) => b.ready.includes(n));
  return "KATAGO " + { big: "FULL", human: "HUMAN", small: "SMALL" }[using] + " " + hw;
}

// ---------- the boot ----------
// The studio's logo as a computer starting up: the screen switches on, the chime rings, the wave draws itself across a box,
// the lettering arrives and a progress bar fills; then GoMatic's window opens with zoom rectangles. Any press skips.
let LOGO = null;
function logoBitmaps() {
  if (LOGO) return LOGO; LOGO = {};
  for (const k of ["wave", "text"]) {
    const d = window.IL_LOGO && window.IL_LOGO[k]; if (!d) continue; const bin = atob(d.bits), c = document.createElement("canvas"); c.width = d.w; c.height = d.h;
    const g = c.getContext("2d"), im = g.createImageData(d.w, d.h);
    for (let i = 0; i < d.w * d.h; i++) { const on = bin.charCodeAt(i >> 3) & (128 >> (i & 7)); im.data[i * 4 + 3] = on ? 255 : 0; }
    g.putImageData(im, 0, 0); LOGO[k] = c;
  }
  return LOGO;
}
const BOOT_END = 4.6;
function drawBoot(t) {
  rect(0, 0, W, H, BK);
  if (t < 0.25) { const k = t / 0.25, h = Math.max(1, Math.round(H * k * k)); rect(0, (H - h) / 2, W, h, k < 0.5 ? WH : P50); return; }
  rect(0, 0, W, H, P50);
  const lg = logoBitmaps(), bw = 240, bh = 120, bx = Math.round((W - bw) / 2), by = Math.round((H - bh) / 2) - 8;
  if (t > 0.55) {
    rect(bx + 2, by + 2, bw, bh, BK); rect(bx, by, bw, bh, WH); frame(bx, by, bw, bh); frame(bx + 3, by + 3, bw - 6, bh - 6, BK, 2);
    if (lg.wave) { const k = clamp((t - 0.8) / 1.0, 0, 1), ww = Math.round(lg.wave.width * (1 - Math.pow(1 - k, 2)));
      if (ww > 0) ctx.drawImage(lg.wave, 0, 0, ww, lg.wave.height, bx + (bw - lg.wave.width) / 2, by + 18, ww, lg.wave.height); }
    if (lg.text && t > 1.9) { const rows = Math.round(lg.text.height * clamp((t - 1.9) / 0.35, 0, 1)); ctx.drawImage(lg.text, 0, 0, lg.text.width, rows, bx + (bw - lg.text.width) / 2, by + 62, lg.text.width, rows); }
  }
  if (t > 2.6) {
    const py = by + bh + 18, pw = 160, px = Math.round((W - pw) / 2), k = clamp((t - 2.7) / 1.2, 0, 1);
    rect(px - 30, py - 14, pw + 60, 36, WH); frame(px - 30, py - 14, pw + 60, 36);
    text(k < 1 ? "STARTING UP..." : "WELCOME TO GOMATIC", W / 2, py - 7, { center: true });
    frame(px, py + 4, pw, 9); rect(px + 1, py + 5, Math.round((pw - 2) * k), 7, P75);
  }
  if (t > 4.1) { const k = clamp((t - 4.1) / 0.5, 0, 1); for (let i = 1; i <= 4; i++) { const f = clamp(k * 1.3 - i * 0.08, 0, 1), w = 20 + (W - 60) * f, h = 14 + (H - 70) * f; frame((W - w) / 2, (H - h) / 2 + 6, w, h); } }
}

// ---------- splash ----------
function drawSplash(t) {
  rect(0, 0, W, H, BK);
  if ((t * 1.6 | 0) % 2 === 0) text(window.matchMedia("(pointer:coarse)").matches ? "TAP TO START" : "PRESS ANY BUTTON", W / 2, H / 2 - 3, { center: true, col: WH });
}
function startBoot() { if (S.phase !== "splash") return; Sound.ensure(); S.phase = "boot"; S.boot = 0; }
function endBoot() {
  S.phase = "desk"; layoutForDesk();
  const st = store.get("settings", null);
  game = null; if (!Tele.asked()) openDialog(shareDialog());
  say(Profile.get().games ? "WELCOME BACK!" : "HELLO! I'M GOMATIC.");
}
function layoutForDesk() { layout(); }

// ---------- home screens (workshop 2026-12-01) ----------
// Home (Chris picked it in the 2026-12-01 workshop): desktop icons PLAY, SETTINGS, RECORD; d-pad across (down when upright), A or a tap.
const HOME_ITEMS = [["PLAY", () => { Sound.select(); newGame(); }], ["SETTINGS", () => { Sound.beep(); openDialog(controlPanel(false)); }], ["RECORD", () => { Sound.beep(); openDialog(recordDialog()); }]];
function recordDialog() {
  const pr = Profile.get(), n = Games.list().length;
  return { title: "YOUR RECORD", lines: [pr.games ? "WINS " + pr.wins + "   LOSSES " + pr.losses : "NO RATED GAMES YET", "GOMATIC PLAYS YOU LIKE A " + rankOf(pr.rating), n + " GAME" + (n === 1 ? "" : "S") + " SAVED ON THIS DEVICE"],
    rows: [{ kind: "buttons", btns: [{ label: "OK", def: true, act: () => { Sound.beep(); closeDialog(); } }] }], onBack: () => closeDialog() };
}
function drawHome() {
  S.homeHit = [];
  const sel = S.homeSel, top = 0;
  {
    // three big desktop icons in a row (a column when upright), the selected one inverted under its label
    const tall = L.tall, n = 3, iw = 64, gap = tall ? 26 : 40, tot = tall ? n * 70 + (n - 1) * gap : n * iw + (n - 1) * gap;
    const x0 = tall ? (W - iw) / 2 : (W - tot) / 2, y0 = tall ? top + (H - top - tot) / 2 : top + (H - top) / 2 - 44;
    HOME_ITEMS.forEach(([label], i) => {
      const x = Math.round(tall ? x0 : x0 + i * (iw + gap)), y = Math.round(tall ? y0 + i * (70 + gap) : y0);
      card(x, y, iw, 52);
      if (i === 0) drawFace(x + 10, y + 3, "happy", S.t);
      else if (i === 1) { for (let k = 0; k < 3; k++) { rect(x + 14, y + 14 + k * 10, 36, 2, BK); rect(x + 18 + ((S.t * 0 + k * 11) % 26), y + 11 + k * 10, 5, 8, BK); } }
      else { disc(x + 24, y + 26, 10, BK); disc(x + 40, y + 26, 10, BK); disc(x + 40, y + 26, 9, WH); rect(x + 30, y + 24, 4, 1, WH); }
      const on = sel === i, tw = textW(label, { bold: true }) + 8;
      const st = ST(); rect(x + iw / 2 - tw / 2, y + 58, tw, 11, on ? st.hi : st.tmode ? TBLUE : st.bevel ? TEAL : WH); text(label, x + iw / 2, y + 60, { center: true, bold: true, col: on ? st.hiInk : st.tmode ? TGRAY : st.bevel ? WH : BK });
      S.homeHit.push([x - 6, y - 4, iw + 12, 76, i]);
    });
    const msg = S.say || "PICK ONE.", w = textW(msg) + 16; card(W / 2 - w / 2, H - 26, w, 15); text(msg, W / 2, H - 22, { center: true });
    return;
  }
}
function homeInput(k) {
  const prev = L.tall ? "up" : "left", next = L.tall ? "down" : "right";
  if (k === prev) { S.homeSel = (S.homeSel + 2) % 3; Sound.beep(); } else if (k === next) { S.homeSel = (S.homeSel + 1) % 3; Sound.beep(); }
  else if (k === "a" || k === "start") HOME_ITEMS[S.homeSel][1]();
}
function goHome() { if (game) sendQuit(game, "home"); game = null; S.focus = -1; closeDialog(); layout(); say(""); }

// ---------- draw ----------
function draw() {
  if (S.phase === "splash") return drawSplash(S.t);
  if (S.phase === "boot") return drawBoot(S.boot);
  drawDesktop();
  if (game) {
    drawWindow(L.wx, L.wy, L.ww, L.wh, "GOMATIC  " + game.N + "X" + game.N);
    drawBoard(); drawPanel(); drawCountBanner();
  } else drawHome();
  if (S.toastT > 0) { const w = textW(S.toast) + 16, x = (W - w) / 2, y = H - 24; card(x, y, w, 15); text(S.toast, W / 2, y + 4, { center: true }); }
  if (S.dlg) drawDialog(S.dlg);
  // the original desktop style's rounded screen corners
  if (ST().round) for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) for (let i = 0; i < 6; i++) { const l = [6, 4, 3, 2, 1, 1][i]; rect(sx > 0 ? cx : cx - l, sy > 0 ? cy + i : cy - 1 - i, l, 1, BK); }
}

// the next panel button in a direction (by position), or "board" when moving back toward the board
function navBtn(i, mv) {
  const bs = S.panelBtns, c = bs[i].r, cx = c[0] + c[2] / 2, cy = c[1] + c[3] / 2; let best = -1, bd = 1e9;
  bs.forEach((b, j) => { if (j === i) return; const x = b.r[0] + b.r[2] / 2, y = b.r[1] + b.r[3] / 2, dx = x - cx, dy = y - cy;
    const along = dx * mv[0] + dy * mv[1], side = Math.abs(dx * mv[1]) + Math.abs(dy * mv[0]); if (along <= 2) return; const d = along + side * 2; if (d < bd) { bd = d; best = j; } });
  if (best >= 0) return best;
  if (L.tall ? mv[1] < 0 : mv[0] < 0) return "board";
  return i;
}
// ---------- input ----------
function press(k) {
  Sound.ensure();
  if (S.phase === "splash") { startBoot(); return; }
  if (S.phase === "boot") { if (S.boot > 0.4) { S.boot = BOOT_END; } return; }
  if (S.dlg) { dialogInput(k); return; }
  if (S.cnt) { if (k === "start") skipCount(); return; }
  if (!game) { homeInput(k); return; }
  const g = game; S.mouseMode = false;
  if (k === "start") { Sound.beep(); openDialog(menuDialog()); return; }
  if (g.over) { if (k === "a" || k === "b") openDialog(resultDialog(g.result.won, g.result.line, "")); return; }
  const mv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[k];
  // the d-pad leaves the board past its right edge (its bottom edge when upright) into GoMatic's buttons, and comes back the same way
  if (S.focus >= 0) {
    const bs = S.panelBtns || []; if (!bs.length) { S.focus = -1; return; }
    if (mv) { const j = navBtn(S.focus, mv); if (j === "board") { S.focus = -1; Sound.beep(); } else if (j !== S.focus) { S.focus = j; Sound.beep(); } return; }
    if (k === "a") { const bb = bs[S.focus]; if (bb && bb.on) { Sound.beep(); bb.act(); } else Sound.bonk(); return; }
    if (k === "b") { S.focus = -1; Sound.beep(); return; }
  }
  if (mv) {
    const out = L.tall ? (mv[1] > 0 && S.cursor.y === g.N - 1) : (mv[0] > 0 && S.cursor.x === g.N - 1);
    if (out && (S.panelBtns || []).length) { S.focus = 0; Sound.beep(); return; }
    S.cursor.x = clamp(S.cursor.x + mv[0], 0, g.N - 1); S.cursor.y = clamp(S.cursor.y + mv[1], 0, g.N - 1); return;
  }
  const p = g.G.pt(S.cursor.x, S.cursor.y);
  if (g.scoring) { if (k === "a") toggleDead(p); if (k === "x") endGame({}); return; }
  if (g.b.turn !== g.human) { if (k === "a") toast("GOMATIC IS THINKING"); return; }
  if (k === "a") doMove(p);
  if (k === "x") openDialog(confirmDialog("PASS YOUR TURN?", "PASS", () => { closeDialog(); doMove(PASS); }));
  if (k === "y") askHint();
}
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right",
  " ": "a", Enter: "a", z: "a", x: "b", Backspace: "b", c: "y", h: "y", v: "x", p: "x", Escape: "start", m: "mute" };
addEventListener("keyup", (e) => { const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k === "a") S.fastKey = false; });
addEventListener("keydown", (e) => {
  if (KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key] === "a") S.fastKey = true;
  const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!k) { if (S.phase === "splash") startBoot(); return; }
  e.preventDefault(); if (e.repeat && !["up", "down", "left", "right"].includes(k)) return;
  if (k === "mute") { Sound.ensure(); Sound.toggle(); toast("SOUND " + (Sound.muted() ? "OFF" : "ON")); return; }
  press(k);
});
// mouse and touch: positions in world pixels
function worldXY(e) { const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * cv.width / r.width, py = (e.clientY - r.top) * cv.height / r.height; return [(px - VIEW.ox) / VIEW.s, (py - VIEW.oy) / VIEW.s]; }
function present() {
  upx.imageSmoothingEnabled = false; upx.drawImage(wc, 0, 0, up.width, up.height);
  out.fillStyle = BK; out.fillRect(0, 0, cv.width, cv.height);
  const exact = Math.abs(VIEW.s - VIEW.k) < 0.01; out.imageSmoothingEnabled = !exact; out.imageSmoothingQuality = "high";
  out.drawImage(up, Math.round(VIEW.ox), Math.round(VIEW.oy), Math.round(W * VIEW.s), Math.round(H * VIEW.s));
}
function boardPoint(x, y) {
  if (!game || !L) return -1; const i = Math.round((x - L.gx) / L.cell), j = Math.round((y - L.gy) / L.cell);
  if (i < 0 || j < 0 || i >= game.N || j >= game.N) return -1;
  if (Math.hypot(x - (L.gx + i * L.cell), y - (L.gy + j * L.cell)) > L.cell * 0.6) return -1;
  return game.G.pt(i, j);
}
cv.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { S.mouseMode = true; const [x, y] = worldXY(e); S.hover = boardPoint(x, y); } });
["pointerup", "pointercancel", "pointerleave"].forEach((ev) => cv.addEventListener(ev, () => { S.fastTouch = false; }));
cv.addEventListener("pointerdown", (e) => {
  e.preventDefault(); Sound.ensure();
  if (S.phase === "splash") { startBoot(); return; }
  if (S.phase === "boot") { press("a"); return; }
  S.mouseMode = true; const [x, y] = worldXY(e);
  if (S.dlg) { dialogClick(x, y); return; }
  if (S.cnt) { for (const b of S.panelBtns || []) { const [bx, by, bw, bh] = b.r; if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { b.act(); return; } } S.fastTouch = true; return; }
  if (!game) { for (const [hx, hy, hw, hh, i] of S.homeHit || []) if (x >= hx && x <= hx + hw && y >= hy && y <= hy + hh) { S.homeSel = i; HOME_ITEMS[i][1](); return; } return; }
  for (const b of S.panelBtns || []) { const [bx, by, bw, bh] = b.r; if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { if (b.on) { Sound.beep(); b.act(); } else Sound.bonk(); return; } }
  const p = boardPoint(x, y), g = game; if (p < 0 || g.over) return;
  if (g.scoring) { toggleDead(p); return; }
  if (g.b.turn !== g.human) { toast("GOMATIC IS THINKING"); return; }
  // touch: the first tap shows where the stone would go, a second tap on the same point places it
  if (e.pointerType !== "mouse") { if (S.touchGhost !== p && !g.b.c[p]) { S.touchGhost = p; Sound.beep(); return; } S.touchGhost = -1; }
  doMove(p);
});
cv.addEventListener("contextmenu", (e) => e.preventDefault());

// the handheld shell's buttons
const held = {};
function bindBtn(id, k) {
  const el = document.getElementById(id); if (!el) return;
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.classList.add("on"); press(k); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => el.addEventListener(ev, () => el.classList.remove("on")));
}
[["btnA", "a"], ["btnB", "b"], ["btnX", "x"], ["btnY", "y"], ["btnStart", "start"], ["btnSel", "select"]].forEach(([i, k]) => bindBtn(i, k));
(() => { const dp = document.getElementById("dpad"); if (!dp) return; let cur = null, rep = null;
  const dir = (e) => { const r = dp.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2; return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down"); };
  const set = (d) => { if (d === cur) return; cur = d; dp.className = "dpad" + (d ? " on-" + { up: "up", down: "dn", left: "lf", right: "rt" }[d] : ""); clearInterval(rep); if (d) { press(d); let n = 0; rep = setInterval(() => { if (++n > 3) press(d); }, 70); } };
  dp.addEventListener("pointerdown", (e) => { e.preventDefault(); dp.setPointerCapture(e.pointerId); set(dir(e)); });
  dp.addEventListener("pointermove", (e) => { if (cur) set(dir(e)); });
  ["pointerup", "pointercancel"].forEach((ev) => dp.addEventListener(ev, () => set(null)));
})();
// controllers: standard mapping, bottom face = A, right = B, left = Y, top = X (the shell's diamond)
const padPrev = {}; let padRep = {};
function pollPad(dt) {
  const gp = Array.from((navigator.getGamepads && navigator.getGamepads()) || []).find(Boolean); if (!gp) return;
  if (!S.padMode) { S.padMode = true; document.body.classList.add("padmode"); setTimeout(() => { layout(); }, 50); }
  const bt = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed), ax = gp.axes || [];
  S.fastPad = bt(0);
  const st = { a: bt(0), b: bt(1), y: bt(2), x: bt(3), select: bt(8), start: bt(9),
    up: bt(12) || ax[1] < -0.5, down: bt(13) || ax[1] > 0.5, left: bt(14) || ax[0] < -0.5, right: bt(15) || ax[0] > 0.5 };
  for (const k in st) {
    if (st[k] && !padPrev[k]) { press(k); padRep[k] = -0.28; }
    else if (st[k] && ["up", "down", "left", "right"].includes(k)) { padRep[k] += dt; if (padRep[k] > 0.08) { padRep[k] = 0; press(k); } }
    padPrev[k] = st[k];
  }
}

// ---------- updates (installed web app) ----------
// a new build arrived in the background: switch to it right away unless a game is under way (then at the end of that game)
window.ssUpdateReady = (b) => { S.updateReady = b || "NEW"; maybeUpdate(); };
function maybeUpdate() { if (!S.updateReady || S.updating) return; const g = game; if (!g || g.over || !g.log.length) { S.updating = true; toast("UPDATING..."); setTimeout(reloadBuild, 600); } }
function reloadBuild() { if (window.GM_RELOAD) window.GM_RELOAD(); else location.reload(); }

// ---------- loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; S.t += dt;
  pollPad(dt);
  if (S.phase === "boot") { if (S.boot < 0.3 && S.boot + dt >= 0.3) Sound.chime(); S.boot += dt; if (S.boot >= BOOT_END) endBoot(); }
  if (S.sayT > 0) S.sayT -= dt;
  if (S.faceT > 0) { S.faceT -= dt; if (S.faceT <= 0 && S.face !== "think" && game && !game.over) S.face = "happy"; }
  if (S.toastT > 0) S.toastT -= dt;
  if (S.hint) S.hint.t += dt;
  for (const a of S.anims) a.t += dt; S.anims = S.anims.filter((a) => a.t < 0.35);
  if (S.dlg) S.dlg.t += dt;
  if (game && S.phase === "play") { aiStep(dt); hintStep(); countStep(dt); }
  draw(); present();
  requestAnimationFrame(loop);
}
function boot() {
  layout(); Brain.start();
  { const open = store.get("open", null); if (open && open.gid) { Tele.add("quit", Object.assign(open, { why: "closed", result: "quit" })); clearOpen(); } }
  if (Tele.on()) session();
  addEventListener("resize", () => layout()); if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(cv.parentElement);
  const bt = document.getElementById("buildTag"); if (bt && window.GM_BUILD) bt.textContent = "BUILD " + window.GM_BUILD;
  // test hooks: #play skips the splash and boot straight into a game; #boot skips the splash
  const h = location.hash;
  if (h.includes("play")) { S.phase = "desk"; newGame(); }
  else if (h.includes("boot")) { S.phase = "boot"; }
  else if (h.includes("desk")) { S.phase = "desk"; }
  requestAnimationFrame(loop);
}
window.GM_TEST = { S, get game() { return game; }, doMove, endGame, startScoring, newGame };
boot();
