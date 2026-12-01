---
name: gomatic-dev
description: Work on GoMatic (repo gomatic), Chris's Go game against a little 1-bit computer: change it, test it on every screen, publish the phone link and the web app.
---
# GoMatic dev loop (repo: gomatic)

Rules that always apply: see CLAUDE.md (originality, American spelling, never touch other projects). Chris dictates by voice; "I don't
know" is filler. Keep replies short: what changed, one question if needed. Show looks as pictures. Fable model only when he asks.

## The look (decided 2026-12-01)
- Pure 1-bit: black and white only, dithered patterns for gray. The world is W x 342 (W 456..640 from the screen's shape) drawn on
  `wc`, then shown on the screen canvas by a whole-number hard-pixel blow-up followed by a smooth fit (`present`), so pixels stay
  square and letters never lose rows at odd sizes.
- Desktop: 50% dither, a menu bar (our stone mark, FILE GAME GOMATIC SOUND, clock), one window with a striped title bar.
- Our own 5x7 lettering (`GLYPHS`, capitals only), bold = drawn twice one pixel apart. No outside fonts on the game screen.
- Stones are bitmaps made in code (`stoneArt`): black with a shine, white with an outline and a dithered shadow; dithered ghosts for
  where you'd play; dead stones are ghosts with a square; territory is small squares.
- GoMatic (`drawFace`): a boxy computer with an antenna and a face on its screen; moods happy, think (antenna bobs, eyes scan),
  smug, oh, worried, sad. He talks in the speech box. He is the character: settings are "GOMATIC SETTINGS", he learns you.
- Boot (`drawBoot`, Chris: the studio logo like the other games, but as a computer starting up): screen switches on, chime, the
  wave mark draws itself across a box, the lettering arrives, STARTING UP progress bar, zoom rectangles into the desktop. Any press
  skips. The logo bitmaps come from `art/logo/` through `tools/logo.py`.

## Play
- Area scoring, komi 7.5, superko on real moves (`legalFull`), simple ko inside the search.
- Two passes: GoMatic estimates dead stones from its ownership map; you tap groups to toggle, then DONE COUNTING (or KEEP PLAYING).
- GoMatic passes when the board is settled, or right after you pass if the count already wins for him; resigns when hopeless
  (strength 2+).
- Modes: ADAPTIVE (default) plays at your rating (Profile, saved in localStorage gomatic.profile: 0..9, moves after each game by
  result and margin, faster in the first 5 games and on streaks; mid-game he eases off when far ahead and pushes when behind, within
  one level) and FIXED (10 levels, NOVICE..MAXIMUM). FORGET ME in the menu clears the profile.
- Strength 0..9 (`TABLE` in brain.js, ranks 30K 24K 18K 13K 9K 5K 1K 3D 6D PRO, rough): visits read per move, temperature on the
  network's own choices, and slips (a move from the network's top dozen) for human-looking mistakes. 0-3 use the small network,
  4-9 the big one (the small one stands in with 6x the visits while the big one loads or if it fails).

## The brain (KataGo, added 2026-12-01)
- `brain-worker.js` runs in its own thread: picks the fastest backend on the device by timing (webgpu, webgl, wasm, cpu), loads
  `nets/g170-b6c96.bin.gz` (small, CC0, 3.8 MB) then the big 9x9 network `nets/kata9x9-b18c384nbt.part0..3` (98 MB split in four so
  every host takes it; joined when loaded). Questions: move, count (ownership for dead stones), hint. Answers carry win chance,
  lead and ownership. The big network also plays 13x13 well (checked: sensible openings); 19x19 not offered yet.
- `brain.js` = network inputs from our Board (KataGo v7 features; ladder and pass-alive planes left empty), PUCT search with
  batching, strength table, move choice. `kata.js` + `kata-wasm/` = TensorFlow.js + the network reader, built by
  `cd tools/kata && npm install && node build.mjs` from `tools/kata/src` (adapted from web-katrain, MIT). Never edit kata.js.
- If the worker or networks can't run, GoMatic falls back to the light search in go.js (the game always plays).
- Licenses: third_party/ (KataGo network license notice must ship with the networks; keep it).
- Counting: the network's ownership marks dead stones (group average below -0.3 for its owner); GoMatic says his count.
- Web app: networks live in nets/ only (web/nets/ is ignored); the Pages workflow copies them in; the service worker keeps them in
  their own cache (gomatic-nets) shared across builds, so an update doesn't download 100 MB again.

## Controls
- Pad/shell: d-pad move, A place, B back, X pass (asks), Y hint, Menu/Start menu. Keys: arrows/WASD, Space/Enter/Z, X/Backspace,
  P/V pass, H/C hint, Esc menu, M sound. Mouse: click; touch: first tap shows the ghost, second tap places.
- Standard gamepad mapping: 0 A, 1 B, 2 Y, 3 X, 8 Select, 9 Start.

## Next (planned with Chris 2026-12-01)
- Adaptive mode learning his habits (openings, fights, endgame) on top of the rating. Size is fine: Chris wants high functionality
  over a small download. 19x19 later ("just 13x13 for now"); it needs a general network, not the 9x9 one.
- Measure speed on the Retroid (panel shows KATAGO BIG/SMALL GPU/CPU).

## Every change
1. Edit `game.js` / `go.js` / `index.html`. `node --check` both scripts. Engine tests run in node (`require('./go.js').make(9)`).
2. Screenshots: serve the repo with `python3 -m http.server`, shoot with Playwright (Chrome at /usr/bin/google-chrome) at 1280x800,
   phone 390x844 with touch, and 640x480. Hashes: `#boot` (skip splash), `#desk` (settings), `#play` (straight into a game).
   `window.GM_TEST` exposes S, game, doMove, endGame, startScoring, newGame for scripted games.
Live link: https://claude.ai/artifact/1CJNgCchy3hmoVpqiDMoX9 (slug 0193e36e-9bda-434a-83cc-08c889fdb34c).
3. `python3 -I tools/release.py` then `python3 -I tools/web.py`. Name check, commit, push (deploys the web app), republish the link
   (publish index.html with files go.js, logo.js, game.js, brain.js, brain-worker.js, kata.js, kata-wasm/*, and nets/* in a second
   call, two parts per call: the host takes 64 MiB a call).
