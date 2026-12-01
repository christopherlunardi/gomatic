"""Lists proper-noun-looking words in the repo (and in recent commit messages) that aren't ordinary dictionary words,
so a person can check that no other game, company, character or artist is named anywhere.
Usage: python3 -I tools/namecheck.py
No list of forbidden names is kept here on purpose: naming them would break the rule. Read the output and fix anything that names
something that isn't ours."""
import re, subprocess, sys

words = set(open("tools/dict.txt").read().split())
OURS = {  # our own names and ordinary technical terms that the dictionary lacks
    "gomatic", "go", "baduk", "katago", "kyu", "dan", "komi", "superko", "lexicon", "signal", "idle", "looping", "studios", "chris", "claude", "retroid", "pocket", "android", "github",
    "enable", "html", "css", "svg", "json", "js", "py", "png", "jpg", "api", "dpad", "fm", "am", "bpm", "ui", "fx",
    "shortwave", "longwave", "javascript", "chrome", "safari", "google", "fonts", "bungee", "limelight", "space", "mono",
    "webkit", "moz", "rgba", "srgb", "gamepad", "playwright", "numpy", "pil", "chatgpt", "anthropic", "readme", "md",
    "opus", "co", "authored", "noreply", "hereafter", "ghost", "jail", "port", "stacker", "deluxe",
}
files = subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.split()
texts = {f: open(f, encoding="utf-8", errors="ignore").read() for f in files
         if f not in ("tools/dict.txt", "logo.js", "web/logo.js") and not f.startswith(("nets/", "kata-wasm/", "web/kata-wasm/", "third_party/")) and not f.endswith("kata.js") and not f.endswith((".png", ".jpg", ".jpeg", ".gif", ".mp3", ".mp4"))}
texts["(commit messages)"] = subprocess.run(["git", "log", "--format=%B"], capture_output=True, text=True).stdout
hits = {}
for name, t in texts.items():
    for w in re.findall(r"\b[A-Z][a-zA-Z]{2,}\b", t):
        lw = w.lower()
        if lw in words or lw in OURS or lw.rstrip("s") in words:
            continue
        hits.setdefault(w, set()).add(name)
# never a personal name in anything a player can see (Chris 2026-12-01): the game's files and the built web app
PERSONAL = re.compile(r"lunardi|christopher|\bchris\b", re.I)
for f in [f for f in files if f in ("index.html", "game.js", "go.js", "brain.js", "brain-worker.js", "logo.js") or (f.startswith("web/") and f.endswith((".html", ".js", ".json", ".webmanifest")))]:
    txt = open(f, encoding="utf-8", errors="ignore").read()
    if f.endswith(".js") and not f.endswith("kata.js"): txt = re.sub(r"//[^\n]*|/\*.*?\*/", "", txt, flags=re.S)
    for m in PERSONAL.finditer(txt): print("PERSONAL NAME in player-facing file:", f, repr(txt[max(0, m.start() - 30):m.end() + 30])); hits.setdefault("(personal name)", set()).add(f)
if not hits:
    print("No unfamiliar proper nouns found.")
    sys.exit(0)
print("Check these (not dictionary words). Anything naming another game, company, character or artist must go:")
for w in sorted(hits):
    print(f"  {w:20s} {', '.join(sorted(hits[w]))[:90]}")
