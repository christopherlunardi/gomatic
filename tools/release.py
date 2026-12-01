"""Make a new build: bumps the build number in tools/build.txt (the web app's cache is named after it) and refuses code that sits
after a // comment on the same line in the scripts. Then run tools/web.py.
usage: python3 -I tools/release.py"""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
for f in ["game.js", "go.js"]:
    bad = [n for n, l in enumerate((ROOT / f).read_text().split("\n"), 1) if re.search(r"[;}]\s+// [^\n]*[;{]\s*\S+\(", l) and "://" not in l]
    if bad: sys.exit(f"check line(s) {', '.join(map(str, bad))} of {f}: code after a // comment is cut off")
bt = ROOT / "tools/build.txt"; build = int(bt.read_text().strip()) + 1; bt.write_text(str(build) + "\n")
print("released build", build)
