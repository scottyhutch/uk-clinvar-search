"""Makes the test site (dev/site) from public/. Each change below must still find its place in the pages, or the build stops.

- a banner on every page says it's a test, and search engines are asked to leave it alone
- visits aren't counted
- links between the two pages stay on the test site
- "Has it been reclassified?" reads dev/history, until the weekly data has files of its own
"""
import pathlib, re, shutil

here = pathlib.Path(__file__).resolve().parent
site, public = here / "site", here.parent / "public"
if site.exists():
    shutil.rmtree(site)
shutil.copytree(public, site)
shutil.copytree(here / "history", site / "history")
shutil.copy(here / "robots.txt", site / "robots.txt")

BANNER = ('<div role="note" style="background:#7a2e00;color:#fff;font:600 15px/1.4 system-ui,sans-serif;text-align:center;padding:10px 16px">'
          'Test version, not live. Please don\'t rely on it. '
          '<a href="%s" style="color:#fff">Go to the live page</a></div>')
LIVE = "https://clinvar.raredisease.tools/"


def swap(text, old, new, page, times=1):
    if text.count(old) != times:
        raise SystemExit("%s: expected %d of %r, found %d" % (page, times, old[:60], text.count(old)))
    return text.replace(old, new)


for page, live, url in (("index.html", LIVE, "const wurl = p => DATA + "), ("world/index.html", LIVE + "world/", "const url = path => DATA + ")):
    f = site / page
    t = f.read_text(encoding="utf8")
    t, n = re.subn(r'<script data-goatcounter=[^>]*></script>\n?', "", t)
    if n != 1 or "data-goatcounter" in t:
        raise SystemExit(page + ": the visit counter wasn't taken out")
    t = re.sub(r'<link rel="canonical"[^>]*>', '<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex">', t, count=1)
    t = t.replace('<a href="' + LIVE, '<a href="/')
    arg = url.split("const ")[1].split(" = ")[1].split(" ")[0]
    t = swap(t, url, url.replace("DATA + ", '%s.startsWith("history/") ? "/" + %s : DATA + ' % (arg, arg)), page)
    t = swap(t, "<title>", "<title>TEST: ", page)
    t = swap(t, "<body>", "<body>\n" + BANNER % live, page)
    f.write_text(t, encoding="utf8")

h = site / "_headers"
h.write_text(h.read_text(encoding="utf8").rstrip("\n") + "\n  X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noimageindex\n  Cache-Control: no-cache\n", encoding="utf8")
print("dev/site is ready")
