# GoMatic

The personal Go computer, from Idle Looping Studios. Play Go against GoMatic, a little computer with a face, on a black-and-white
desktop from another era. It learns how strong you are and plays to match, or you can set its level yourself.

Play: install the web app from this repo's GitHub Pages site (Chrome: Install app, or Add to home screen; it plays offline).

- Rules: area scoring, komi 7.5, no repeating a whole-board position (superko). 9x9 and 13x13.
- GoMatic thinks with KataGo networks running on your device (graphics chip or processor, offline). Third-party licenses: third_party/.
- Controls: d-pad/arrows/WASD move, A/Space place, X/P pass, Y/H hint, Menu/Esc menu, M sound. Mouse: click; touch: tap twice.

Build: `python3 -I tools/release.py && python3 -I tools/web.py`, commit, push (GitHub Pages deploys `web/`).
