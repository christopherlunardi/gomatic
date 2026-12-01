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
- Strength (`params` in go.js): sims 60..30000 a move, temperature and slips at the low end for human-looking mistakes.

## Controls
- Pad/shell: d-pad move, A place, B back, X pass (asks), Y hint, Menu/Start menu. Keys: arrows/WASD, Space/Enter/Z, X/Backspace,
  P/V pass, H/C hint, Esc menu, M sound. Mouse: click; touch: first tap shows the ghost, second tap places.
- Standard gamepad mapping: 0 A, 1 B, 2 Y, 3 X, 8 Select, 9 Start.

## Next (planned with Chris 2026-12-01)
- KataGo as the main brain, offline in the page (research how: ONNX/WebGPU/WASM), with a strength slider; adaptive mode drives it
  and learns his habits (openings, fights, endgame). Size is fine: Chris wants high functionality over a small download.
- 13x13 and 19x19 (the engine already takes any size; layout needs a smaller cell and stone).

## Every change
1. Edit `game.js` / `go.js` / `index.html`. `node --check` both scripts. Engine tests run in node (`require('./go.js').make(9)`).
2. Screenshots: serve the repo with `python3 -m http.server`, shoot with Playwright (Chrome at /usr/bin/google-chrome) at 1280x800,
   phone 390x844 with touch, and 640x480. Hashes: `#boot` (skip splash), `#desk` (settings), `#play` (straight into a game).
   `window.GM_TEST` exposes S, game, doMove, endGame, startScoring, newGame for scripted games.
Live link: https://claude.ai/artifact/1CJNgCchy3hmoVpqiDMoX9 (slug 0193e36e-9bda-434a-83cc-08c889fdb34c).
3. `python3 -I tools/release.py` then `python3 -I tools/web.py`. Name check, commit, push (deploys the web app), republish the link
   (publish index.html with files go.js, logo.js, game.js).
