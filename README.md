# GoMatic

The personal Go computer, from Idle Looping Studios. Play Go against GoMatic, a little computer with a face, on a black-and-white
desktop from another era. It learns how strong you are and plays to match, or you can set its level yourself.

Play: https://christopherlunardi.github.io/gomatic/ (Chrome: Install app, or Add to home screen; it plays offline).

- Rules: area scoring, komi 7.5, no repeating a whole-board position (superko). 9x9 to start.
- Controls: d-pad/arrows/WASD move, A/Space place, X/P pass, Y/H hint, Menu/Esc menu, M sound. Mouse: click; touch: tap twice.

Build: `python3 -I tools/release.py && python3 -I tools/web.py`, commit, push (GitHub Pages deploys `web/`).
