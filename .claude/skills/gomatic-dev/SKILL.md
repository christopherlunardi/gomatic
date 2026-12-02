---
name: gomatic-dev
description: Work on GoMatic (repo gomatic), Chris's Go game against a little 1-bit computer: change it, test it on every screen, publish the phone link and the web app.
---
# GoMatic dev loop (repo: gomatic)

Rules that always apply: see CLAUDE.md (originality, American spelling, never touch other projects). Chris dictates by voice; "I don't
know" is filler. Keep replies short: what changed, one question if needed. Show looks as pictures. Fable model only when he asks.

## Never his name (Chris 2026-12-01, emphatic)
- Chris's name must never appear anywhere a player can see: game text, links, page titles, SGF, data. Never show or link the GitHub Pages
  address in the game (it has his name). No studio-site demo (Chris 2026-12-01: the site hosts the data and videos only). tools/namecheck.py
  prints PERSONAL NAME for any hit in the game's files; fix before committing.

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
- Rank ladder (2026-12-01, after Chris's data showed adaptive dropping 15k to 20k on a 2.5-point loss): strength is a step on
  0 = 20k ... 19 = 1k, 20 = 1d ... 28 = 9d, 29 = full strength. Adaptive moves 1 rank for a close game (<8), 2 for a clear one
  (<20), 3 for a rout or resignation, +1 more on a streak of 3; mid-game lean within 2 ranks (the panel shows the base rank).
  The ten fixed levels are FIXED = [0,5,8,11,14,17,19,21,24,29] on the same ladder. Old 0..9 profiles migrate (p.v = 2).
- Modes (older notes below; the ladder above replaces their numbers): ADAPTIVE (default) plays at your rating (Profile, saved in localStorage gomatic.profile: 0..9, moves after each game by
  result and margin, faster in the first 5 games and on streaks; mid-game he eases off when far ahead and pushes when behind, within
  one level) and FIXED (10 levels, NOVICE..MAXIMUM). FORGET ME in the menu clears the profile.
- Strength 0..9 (brain.js `TABLE`): levels 1-9 = KataGo's human network (b18c384nbt-humanv0, trained on real players' games) told
  to play like a real 20k 15k 12k 9k 6k 3k 1k 2d 5d (profile "rank_Xk"), one look at the board and a move drawn from its policy;
  level 10 = the 9x9 network at full strength (400 visits). Chris 2026-12-01: the old guessed ranks were far too generous ("no way
  that was 13k"), so ranks must come from the human network, never from guesses. Caveat: the human network learned mostly from
  19x19 games, so ranks on 9x9/13x13 are approximate. While it loads, the small network stands in (STANDIN table, not calibrated;
  the panel says WARMING UP).

## Play data (Chris 2026-12-01: "collected nicely the same way" as the other games, "all data you think will be useful")
- Asked once at first start (HELP GOMATIC LEARN, gomatic.share yes/no; menu SEND PLAY DATA switches it). Events queue in
  gomatic.outbox and post to https://idlelooping.com/api/gomatic/ (api/gomatic.js in idleloopingwebsite: one row per event in the
  Neon table gomatic_events, same database as the other games; columns pid, eid, kind, at, sid, build, device, place, size, level,
  result, moves, data jsonb). Read it with the Neon connector. Not sent from claude.ai, file: or #test pages.
- Events: session (screen, language, installed, rating, settings), brain (network loaded/failed, backend, ms since start), game
  (whole game: trace of every move with ms taken and, for GoMatic's moves, win chance/lead/visits/network/think time; hints with
  whether you took them; GoMatic's count, the final dead stones and how many fixes; level and rating before/after; captures; secs),
  quit (a game left unfinished: new game started, or the page closed mid-game: kept in gomatic.open and sent next start), error.
- Keep adding fields when new features come in (what's useful for tuning GoMatic and learning the player).

## Game records (Chris 2026-12-01: "collect my game data")
- Every finished game is saved whole in localStorage gomatic.games (last 500): moves, size, komi, your color, mode, level, result,
  dead stones, date, seconds. Menu > COPY MY GAMES copies them all as SGF. FORGET ME clears games and profile. Nothing leaves the
  device yet (no server); for learning his habits later, these are the source.

## The brain (KataGo, added 2026-12-01)
- `brain-worker.js` runs in its own thread: picks the fastest backend on the device by timing (webgpu, webgl, wasm, cpu), loads
  `web/nets/g170-b6c96.bin.gz` (small, CC0, 3.8 MB), then the human network `web/nets/b18c384nbt-humanv0.part0..3` (99 MB in four parts so
  every host takes them), and the 9x9 network `web/nets/kata9x9-b18c384nbt.part0..3` (98 MB) only when wanted (level 10, hints,
  counting). Judging (win chance, counting, hints) uses the strongest network ready. Questions: move, count (ownership for dead stones), hint. Answers carry win chance,
  lead and ownership. The big network also plays 13x13 well (checked: sensible openings); 19x19 not offered yet.
- `brain.js` = network inputs from our Board (KataGo v7 features; ladder and pass-alive planes left empty), PUCT search with
  batching, strength table, move choice. `kata.js` + `kata-wasm/` = TensorFlow.js + the network reader, built by
  `cd tools/kata && npm install && node build.mjs` from `tools/kata/src` (adapted from web-katrain, MIT). Never edit kata.js.
- GoMatic only ever plays with KataGo (Chris 2026-12-01: "why would it ever be on a built in brain"). Until a network is ready he
  waits (WAKING UP MY BRAIN); where none can run (the claude.ai link) he says to play at the GitHub site and doesn't move. The light
  search in go.js is kept only to count a finished game on such a page.
- Licenses: third_party/ (KataGo network license notice must ship with the networks; keep it).
- Counting: the network's ownership marks dead stones (group average below -0.3 for its owner); GoMatic says his count.
- The networks live in web/nets/ (the only copy; tools/web.py keeps that folder when it rebuilds web/), so web/ is the complete
  game, AI included: the GitHub site and the studio site's demo (which copies web/) both have everything. Chris 2026-12-01: the game
  must be completely self-contained. The service worker keeps the networks in their own cache (gomatic-nets) shared across builds.

## Screens (Chris 2026-12-01)
- Always full screen, no on-screen pad (body.full): with no controller it's a touch game; keys, mouse and real controllers still work.
  Touch devices start with the cursor hidden (mouseMode) and no "X PASS Y HINT" line.
- Landscape only: W x 342 world, W 456..760 from the screen's shape. Held upright: drawUpright (GoMatic + a phone tipping
  sideways, TURN ME SIDEWAYS). Manifest orientation landscape (Android locks it; iPhones ignore it, hence the screen).
- Idea for later (Chris): a phone version where the board fills a lot of space up top. Not now.

## Workshop round 1 (2026-12-01, DECIDED: layout 2 big board, home 2 desktop icons, meter 2 win chance; the other options'
## code was removed). History:
- Chris: the d-pad can't reach PASS/HINT/RESIGN; the top menu bar is just decoration; wants more room for the board; asked for
  a few home screens and ideas to maximize play space; wants an upright touch version (board filling the top, options below);
  asked about a live score (keep it simple).
- In the game: #look-1 classic (menu bar + window), #look-2 big board (window fills the screen, no menu bar), #look-3 bezel (no
  window, black strip for GoMatic); #home-1 settings box, #home-2 desktop icons, #home-3 big GoMatic + menu; #meter-1 none,
  #meter-2 win-chance bar, #meter-3 point lead. Upright screens get the tall arrangement in every look. The d-pad leaves the
  board past its right edge (bottom edge when upright) into the panel buttons; left (up) goes back; B returns to the board.
- Workshop page: GoMatic Workshop artifact, slug 1532cb72-7160-4a28-9b43-63781eaa5df6 (built from /home/claude/workshop or a
  fresh copy: index.html + img/). Chris taps one option per question and presses Send: db doc feedback/round-1
  {picks:{layout,home,meter}, notes, submitted, at} (db rule: feedback read view, write owner). Read it with db_get. Record his picks here, then make them
  the defaults and drop the others.

## Rules: territory scoring (Chris 2026-12-01: "the stones you collected, the spaces you surrounded, and then your bonus")
- Score = surrounded empty points (dead stones' points included) + prisoners (captured in play + the other side's dead stones);
  komi 6.5 to white (Settings.komi forced). Board.territory(dead) in go.js. KataGo is told territory rules (global inputs 9 and 10,
  no komi wave) so its play, win chance and counting match. SGF RU[Japanese]. (Before this: area scoring, komi 7.5.)
- The count animation: dead stones come off into the captor's pile, then for black then white the captured stones count up as a
  row of little stones and the surrounded spaces tick in, then white's komi. Banner: total, SPACES n, CAPTURES n, the pile, phase.
- Pace (Chris: "a little too fast and not separated"): each event has its own time; ticks are a steady beat (0.07-0.16 s,
  ~9 s for a whole board), and each side is introduced ("BLACK'S CAPTURED STONES"), counted, then held on "BLACK HAS n" before
  white starts. The side being counted is lit in the banner.
- Hold A / Space / Enter / a finger on the screen: the count runs 4x (S.fastKey/fastPad/fastTouch). Start/Esc or the panel's
  SKIP button skips; a plain tap does nothing (Chris likes the slow count).
- LOOK (Desktop/Workstation) lives in the pause menu, not in game setup (Chris: themes in game setup "is kind of odd").

## The count, shown (Chris 2026-12-01: "show the counting of the score in a cool way... important for people to understand")
- DONE COUNTING (or X) runs startCount: dead stones poof off one by one, then each black point (stones + surrounded empties) gets
  marked with a tick while a big counter climbs, then white's, then komi is added ("WHITE GETS 7.5 KOMI FOR MOVING SECOND"),
  then the result. ~4 s total whatever the size; any press skips. Afterwards dead stones stay off with their points marked.
  Chris may want a switch to turn it off later.

## Workshop round 2 (2026-12-01, DECIDED: keep the current black and white)
- Six color looks (recolored screens: green screen, amber, LCD...) were tried and dropped. Chris: "Sticking with the colors we
  already have. I was not thinking a few reversed colors but some other realistic desktop options... and some other vibes that
  aren't just white." So if looks come back, they are whole desktop styles (different windows, patterns, icons, layouts of the
  same era and others), not palette swaps. Not now: "get the next version of the game in the current color".

## Workshop round 3 (2026-12-01, DECIDED): keep the 1-bit desktop as the look; WORKSTATION is a second look, chosen with
## LOOK in GoMatic's settings (Settings.style 1 or 3, applies at once). Styles 2 and 4 were passed on (code still present).
- STYLES in game.js (#style-N / Settings.style): 1 current 1-bit desktop; 2 original desktop (scroll bars + resize box on the
  window, rounded screen corners, bold lettering, double-bordered dialogs, heavier shadows); 3 workstation (teal desktop, gray
  beveled windows, blue gradient title bar with three boxes, raised buttons, sunken fields, wooden board, shaded stones);
  4 text mode (blue screen, double-line frames, [ BRACKETED ] buttons, cyan highlight, yellow labels). Pieces: card(), button(),
  dialogFrame(), bevel(), tbox(); drawWindow/drawDesktop/drawBoard branch on ST(). All our own drawing; no real system named.
- Picks: db doc feedback/round-3 {picks:{style}, notes} on the GoMatic Workshop artifact.

## Updates
- A new build downloads in the background (service worker) and is switched to at once when no game is under way, otherwise a few
  seconds after that game ends (maybeUpdate). Chris 2026-12-01: updates never showed because it waited for LOAD NEW BUILD.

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
3. `python3 -I tools/release.py` then `python3 -I tools/web.py`. Name check, commit, push (deploys the web app). No claude.ai artifact for
   this game (dropped 2026-12-01: the host can't serve the networks).
