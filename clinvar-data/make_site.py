"""Assemble the folder that Wrangler publishes: this week's data, last week's (if any), latest.json and _headers.

Usage: python3 make_site.py PUB_DIR/<release> [PREVIOUS_DIR/<release>|-] SITE_DIR

Last week's folder stays published so a page opened before the switch still finds its files.
"""
import json, os, shutil, sys

current, previous, site = sys.argv[1], sys.argv[2], sys.argv[3]
rel = os.path.basename(current.rstrip("/"))
shutil.rmtree(site, ignore_errors=True)
os.makedirs(site)
shutil.copytree(current, f"{site}/{rel}")
folders = [rel]
if previous != "-" and os.path.isdir(previous):
    prev = os.path.basename(previous.rstrip("/"))
    if prev != rel:
        shutil.copytree(previous, f"{site}/{prev}")
        folders.append(prev)

m = json.load(open(f"{current}/manifest.json"))
json.dump({"release": rel, "folder": rel, "source_md5": m.get("source_md5", ""), "built": m.get("built", ""),
           "previous": folders[1] if len(folders) > 1 else None},
          open(f"{site}/latest.json", "w"), separators=(",", ":"))

rules = [
    "/*",
    "  Access-Control-Allow-Origin: *",   # public data; lets branch previews of the page read it too
    "  X-Content-Type-Options: nosniff",
    "/latest.json",
    "  Cache-Control: public, max-age=300",
]
for f in folders:  # each dated folder never changes once published
    rules += [f"/{f}/*", "  Cache-Control: public, max-age=604800, immutable"]
open(f"{site}/_headers", "w").write("\n".join(rules) + "\n")

n = sum(len(files) for _, _, files in os.walk(site))
print(f"site: {n} files, folders {folders}")
