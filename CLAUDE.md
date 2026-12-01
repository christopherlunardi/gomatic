# GoMatic (repo: gomatic)

Chris's Go (baduk) game from Idle Looping Studios: you play against GoMatic, a little personal computer with a face, on a
1-bit desktop in the style of an early-80s personal computer. One HTML page, played on
the repo's GitHub Pages site, installed as an offline web app on his phone and Retroid Pocket (on-screen d-pad, A/B/X/Y,
Select/Menu in the studio's handheld shell; keys, mouse or any controller in a browser). No claude.ai artifact (Chris 2026-12-01:
it can't serve the KataGo networks) and no demo on the studio site; idlelooping.com only receives the play data (api/gomatic.js)
and shows videos.
Built the same way as Lexicon Signal (the lexicon-signal repo), which is the template for how things are made and shipped.

Read the workflow in `.claude/skills/gomatic-dev/SKILL.md` before changing anything, and keep it up to date.

## Spelling
- American English everywhere (color, center, gray): game text, code, comments, docs, commits.

## Originality rules (the repo is public)
- Everything here is our own: names, art, lettering, sounds, code. The look is inspired by early personal computers in general; never
  copy a real system's icons, fonts, sounds, logos or wording, and never name another computer, game, company or character anywhere in
  the repo (code, comments, docs, file names, commit messages, store text). Describe what a thing does instead.
- Third-party code or networks (KataGo, when it comes in) keep their license files and notices in `third_party/`.
- Before every commit run `python3 -I tools/namecheck.py` and fix anything it finds.

## Other projects
- Never change Hereafter Man, Port Stacker Deluxe or Lexicon Signal while working on this game. Lexicon Signal may be read for reference.

## Layout
- `index.html` the page body: the studio's handheld shell (CSS + buttons) and the canvas. The artifact host adds doctype and head.
- `go.js` rules (any board size via `GoEngine.make(N)`), scoring, and the built-in opponent (Monte Carlo tree search with RAVE), the fallback when KataGo can't run.
- `game.js` everything on screen: boot, desktop, window, board, GoMatic's face and speech, dialogs, sound, input, adaptive profile.
- `brain-worker.js` + `brain.js` + `kata.js` the KataGo brain (networks in `web/nets/`, licenses in `third_party/`).
- `logo.js` the studio logo as 1-bit bitmaps, made by `tools/logo.py` from `art/logo/` (never edit by hand).
- `web/` the installable web app for GitHub Pages, made by `tools/web.py`; never edit web/ by hand.
