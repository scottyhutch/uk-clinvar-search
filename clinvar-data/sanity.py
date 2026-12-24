"""Checks a new build before it is published. Exits non-zero, so nothing is deployed, if any fails.

Usage: python3 sanity.py STAGE_A_DIR PUB_DIR/<release> [PREVIOUS_DIR/<release>|-]
"""
import json, os, sys

src, pub, previous = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else "-")
problems = []
a = json.load(open(f"{src}/stage_a_stats.json"))
m = json.load(open(f"{pub}/manifest.json"))
stats = a["stats"]

if stats.get("xml_error"):
    problems.append("the XML ended early: the download may be cut off")
if m["submissions"] + m["tumour_only"] != stats["submissions"]:
    problems.append(f"submissions don't reconcile: {m['submissions']} + {m['tumour_only']} tumour-only != {stats['submissions']} read")
if stats["records"] < 4_000_000:
    problems.append(f"only {stats['records']:,} records read (expected over 4.7 million)")

if stats.get("overall", 0) < 0.8 * stats["records"]:
    problems.append(f"only {stats.get('overall', 0):,} of {stats['records']:,} records have ClinVar's overall classification: its place in the XML may have moved")

# signs that ClinVar has moved or renamed something in its XML
if not 5_000 <= m["tumour_only"] <= 50_000:
    problems.append(f"{m['tumour_only']:,} tumour-only submissions (12,825 on 15 December 2026): where ClinVar gives a sample's origin may have moved")
if stats.get("cls_None", 0) > 0.001 * stats["submissions"]:
    problems.append(f"{stats['cls_None']:,} submissions have no kind of classification this build knows: {a.get('unknown_cls_tags')}")
if "criteria provided, single submitter" not in m["review"]:
    problems.append("no submission has the usual review status: its place in the XML may have moved")

sizes = [os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(pub) for f in fs]
if len(sizes) > 9000:
    problems.append(f"{len(sizes)} files: two weeks would pass Cloudflare's 20,000-file limit")
if max(sizes) > 25 * 1024 * 1024:
    problems.append(f"a file is {max(sizes) / 1e6:.1f} MB, over Cloudflare's 25 MiB limit")


def bucket(g):
    h = 0
    for ch in g:
        h = (h * 31 + ord(ch)) % 1000003
    return h % 64


for gene, least in (("CHAMP1", 400), ("TSC1", 5000), ("BRCA1", 14000)):
    idx = json.load(open(f"{pub}/index/{bucket(gene):02d}.json"))
    if gene not in idx:
        problems.append(f"{gene} missing from the gene index")
        continue
    parts = [json.load(open(f"{pub}/genes/pack-{p:04d}.json"))["genes"][gene] for p in idx[gene]]      # a big gene is split across packs
    n = sum(len(d["vars"]) + len(d.get("cnv", ())) for d in parts)
    if n < least:
        problems.append(f"{gene} has {n} records (expected at least {least})")

if not os.path.exists(f"{pub}/conditions.json"):
    problems.append("conditions.json is missing: run make_conditions.py")
else:
    conds = json.load(open(f"{pub}/conditions.json"))["conds"]
    if len(conds) < 7000:
        problems.append(f"only {len(conds):,} conditions (expected over 7,000)")
    ts = next((c for c in conds if c[0] == "Tuberous sclerosis syndrome"), None)
    if not ts or not {"TSC1", "TSC2"} <= set(ts[2]) or not ts[4]:
        problems.append("Tuberous sclerosis syndrome is missing, or lacks TSC1, TSC2 or its totals")

england = sum(json.load(open(f"{pub}/england.json"))["months"].values())
if england < 8000:
    problems.append(f"only {england:,} submissions from NHS labs in England (9,233 on 15 December 2026): a lab's ID in scorecard/hub_labs.csv may have changed")
if previous != "-" and os.path.exists(f"{previous}/england.json"):
    was = sum(json.load(open(f"{previous}/england.json"))["months"].values())
    if england < 0.9 * was:
        problems.append(f"submissions from NHS labs in England fell from {was:,} to {england:,}: a lab's ID in scorecard/hub_labs.csv may have changed")

if not os.path.exists(f"{pub}/history/stats.json"):
    problems.append("the history of changed classifications is missing: run history.py")
else:
    h = json.load(open(f"{pub}/history/stats.json"))
    if h["variants_reclassified"] < 105_000:
        problems.append(f"only {h['variants_reclassified']:,} reclassified variants (109,630 on 15 December 2026)")
    # the most in any one month so far is 34,476, so more than this in a week points to a fault in ClinVar's file or in the reading of it.
    # Publishing it would leave false changes in the list for good
    if h["changes_this_week"] > 60_000:
        problems.append(f"{h['changes_this_week']:,} classifications changed in one week")

if previous != "-" and os.path.exists(f"{previous}/manifest.json"):
    p = json.load(open(f"{previous}/manifest.json"))
    if m["submissions"] < 0.98 * p["submissions"]:
        problems.append(f"submissions fell from {p['submissions']:,} to {m['submissions']:,} since {p['release']}")

print(json.dumps({"release": m["release"], "records": stats["records"], "submissions": m["submissions"],
                  "tumour_only": m["tumour_only"], "england": england, "files": len(sizes), "largest_MB": round(max(sizes) / 1e6, 2)}))
if problems:
    print("PROBLEMS:\n- " + "\n- ".join(problems))
    sys.exit(1)
print("all checks passed")
