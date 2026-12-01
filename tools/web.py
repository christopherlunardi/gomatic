"""Make the installable web app: a self-contained site in web/ that GitHub Pages serves and Chrome can install (phone, Retroid).
It plays offline: a service worker keeps every file in a cache named after the build, checks for a newer build in the background and
the game offers it in the menu. Installed, the page drops the on-screen controller and fills the display (.pwa).
The game is index.html unchanged, wrapped in a full document (the artifact host normally adds the doctype and head).
usage (from the repo root, after tools/release.py so the build number is current): python3 -I tools/web.py"""
import json, pathlib, shutil
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "web"
build = int((ROOT / "tools/build.txt").read_text().strip())
# web/ is rebuilt from scratch, except web/nets/: the KataGo networks live there (the one copy in the repo), so web/ is the whole
# game, AI included (the studio site's demo copies web/ as it is)
if OUT.exists():
    for p in OUT.iterdir():
        if p.name == "nets": continue
        shutil.rmtree(p) if p.is_dir() else p.unlink()
(OUT / "icons").mkdir(parents=True)
for f in ["go.js", "logo.js", "game.js", "brain.js", "brain-worker.js", "kata.js"]: shutil.copy(ROOT / f, OUT / f)
shutil.copytree(ROOT / "kata-wasm", OUT / "kata-wasm")
assert (OUT / "nets/g170-b6c96.bin.gz").exists(), "web/nets/ is missing the networks"
# (the service worker caches the networks apart from the build's files, so an update doesn't download them again)

page = (ROOT / "index.html").read_text()
page = page.replace('<script src="go.js">', f'<script>window.GM_BUILD = {build};</script><script src="go.js">', 1)
for tag in ['<!DOCTYPE html>\n', '<meta charset="utf-8">\n', '<meta name="viewport" content="width=device-width,initial-scale=1">\n', "<title>GoMatic</title>\n"]: page = page.replace(tag, "", 1)
head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">'
        '<title>GoMatic</title><meta name="description" content="The personal Go computer, from Idle Looping Studios.">'
        '<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#000000">'
        '<link rel="icon" href="icons/icon-192.png"><link rel="apple-touch-icon" href="icons/icon-192.png">'
        '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">'
        '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"></head><body>')
(OUT / "index.html").write_text(head + page + '<script src="pwa.js"></script></body></html>')

# icons: GoMatic's face (the same little computer the game draws), 1-bit on the desktop's 50% dither
FACE = ["....................#....................",
        "...................###...................",
        "....................#....................",
        "....................#....................",
        "....................#....................",
        "..####################################...",
        ".##..................................##..",
        ".#.#..##########################......#..",
        ".#.#.#..........................#.....#..",
        ".#.#.#..........................#.....#..",
        ".#.#.#.......##.........##......#.....#..",
        ".#.#.#.......##.........##......#.....#..",
        ".#.#.#.......##.........##......#.....#..",
        ".#.#.#.......##.........##......#.....#..",
        ".#.#.#..........................#.....#..",
        ".#.#.#..........................#.....#..",
        ".#.#.#........#.........#.......#.....#..",
        ".#.#.#.........#########........#.....#..",
        ".#.#.#..........................#.....#..",
        ".#.#..##########################......#..",
        ".#.#..................................#..",
        ".#.#..###..............#############..#..",
        ".#.#..###..............#############..#..",
        ".#.#..................................#..",
        ".##..................................##..",
        "..####################################...",
        "....##################################...",
        "...#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.##..",
        "...##################################....",]
def icon(size, fit, path):
    n = 64; im = Image.new("1", (n, n), 1); d = im.load()
    for y in range(n):
        for x in range(n):
            if (x + y) % 2 == 0: d[x, y] = 0
    fw, fh = len(FACE[0]), len(FACE); ox, oy = (n - fw) // 2, (n - fh) // 2 + 2
    for y in range(-2, fh + 2):
        for x in range(-2, fw + 2):
            if 0 <= ox + x < n and 0 <= oy + y < n: d[ox + x, oy + y] = 1
    for y, row in enumerate(FACE):
        for x, ch in enumerate(row): d[ox + x, oy + y] = 0 if ch == "#" else 1
    k = max(1, round(size * fit / n)); big = im.resize((n * k, n * k), Image.NEAREST)
    out = Image.new("RGB", (size, size), (0, 0, 0)); out.paste(big.convert("RGB"), ((size - n * k) // 2, (size - n * k) // 2)); out.save(OUT / "icons" / path)
icon(512, 1, "icon-512.png"); icon(192, 1, "icon-192.png"); icon(512, .75, "icon-maskable-512.png")

(OUT / "manifest.webmanifest").write_text(json.dumps({
    "name": "GoMatic", "short_name": "GoMatic", "description": "The personal Go computer, from Idle Looping Studios.",
    "id": "./", "start_url": "./", "scope": "./", "display": "fullscreen", "display_override": ["fullscreen", "standalone"],
    "orientation": "landscape", "background_color": "#000000", "theme_color": "#000000", "categories": ["games"],
    "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
              {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
              {"src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, indent=1) + "\n")
(OUT / "version.json").write_text(json.dumps({"build": build}) + "\n")
shutil.copy(ROOT / "tools/web/pwa.js", OUT / "pwa.js")
files = sorted(str(p.relative_to(OUT)) for p in OUT.rglob("*") if p.is_file() and p.name != "version.json" and not str(p.relative_to(OUT)).startswith("nets/"))
sw = (ROOT / "tools/web/sw.js").read_text().replace("__BUILD__", str(build)).replace("__FILES__", json.dumps(["./"] + files))
(OUT / "sw.js").write_text(sw)
(OUT / ".nojekyll").write_text("")
print("web app build", build, "->", len(files) + 1, "files")
