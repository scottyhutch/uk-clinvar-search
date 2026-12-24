"""Which labs have ever changed a classification, for "Has it been reclassified?" on both pages.

Usage: python3 history.py STAGE_A_DIR HISTORY_IN PUB_DIR/<release> HISTORY_OUT

ClinVar's weekly release holds only each lab's classification today. HISTORY_IN is what was known up to last week:
  last.bin    the class last seen for every submission (one byte each, by submission number), then its review date (four bytes each)
  changes.tsv every change of class so far: submission, from, to, review date before, review date now, month ClinVar first showed it
or, the first time, what history_seed.sh made from ClinVar's monthly copies: last.bin and events.tsv, whose months are worked out here.
This week's classes are compared with last.bin, any change is added, and the same two files go to HISTORY_OUT for next week.

PUB_DIR gets history/NN.json (64 files, by the same gene hash as index/) and history/cnv.json, always written afresh from the
whole list against this week's genes, variants and labs. The format is described in public/shared/reclass.js.
"""
import glob, json, os, sys
from collections import Counter, defaultdict
import numpy as np

src, before, pub, after = sys.argv[1:5]
N = 12_000_000      # submission numbers must stay below this; also in history_months.c
CLASS = {"benign": 4, "benign/likely benign": 4, "likely benign": 5, "uncertain significance": 6, "vus-low": 6, "vus-mid": 6, "vus-high": 6,
         "likely pathogenic": 7, "likely pathogenic, low penetrance": 7, "pathogenic": 8, "pathogenic/likely pathogenic": 8, "pathogenic, low penetrance": 8}
NAME = {4: "B", 5: "LB", 6: "VUS", 7: "LP", 8: "P"}
SIDE = {4: 1, 5: 1, 6: 2, 7: 3, 8: 3}      # benign, uncertain, pathogenic
ymd = lambda d: int(d[:10].replace("-", "")) if d else 0
release = json.load(open(f"{src}/stage_a_stats.json"))["release"]

buf = open(f"{before}/last.bin", "rb")
last = np.frombuffer(buf.read(N), dtype=np.uint8).copy()
last_date = np.frombuffer(buf.read(4 * N), dtype=np.int32).copy()
if len(last) != N or len(last_date) != N:
    sys.exit("last.bin is cut short: the history can't be carried on from it")
changes = defaultdict(list)      # submission -> [[from, to, review date before, review date now, month shown], ...]
seeding = not os.path.exists(f"{before}/changes.tsv")
months = {}
if seeding:
    for line in open(f"{before}/events.tsv"):
        s, _, month, seen, a, b, d0, d1 = line.split("\t")
        changes[int(s)].append([int(a), int(b), int(d0), int(d1), 0])
        months.setdefault(int(s), []).append((int(month.replace("-", "")), int(seen.replace("-", ""))))
else:
    for line in open(f"{before}/changes.tsv"):
        s, *x = map(int, line.split("\t"))
        changes[s].append(x)

# ---- this week's release, against the class last seen ---------------------------------------------------------------
info, genes_of, new = {}, {}, 0      # info: submission -> (VariationID, lab, date updated), for submissions with a change
for path in sorted(glob.glob(f"{src}/buckets/g*.jsonl")) + [f"{src}/cnv.jsonl"]:
    cnv = path.endswith("cnv.jsonl")
    for line in open(path):
        r = json.loads(line)
        keep = False
        for scv, _, org, _, updated, evaluated, kind, desc, _, origins, _, _ in r["s"]:
            s = int(scv[3:])
            if s >= N:
                sys.exit(f"submission number {s} is over {N:,}: raise N here and in history_months.c")
            if kind != "G" or (origins and all(o.lower() == "somatic" for o in origins)):
                continue
            now = CLASS.get((desc or "").lower())
            if now:      # a wording that isn't one of the five classes neither counts as a change nor replaces the last one that was
                if last[s] and last[s] != now:
                    changes[s].append([int(last[s]), now, int(last_date[s]), ymd(evaluated), ymd(updated) // 100])
                    new += 1
                last[s], last_date[s] = now, ymd(evaluated)
            if s in changes:
                info[s] = (r["v"], org, ymd(updated) // 100)
                keep = True
        if keep:
            genes_of[r["v"]] = None if cnv else [g for g in r["g"] if g != "-"]

if seeding:
    # the month ClinVar first showed each change: from the submission's own record if that was its latest update, else the month
    # most of that copy's other changes were made (a few copies were made late), or else the month before the copy
    back = lambda m: m - 1 if m % 100 > 1 else m - 89
    usual = defaultdict(Counter)
    for s, m in months.items():
        if s in info:
            (month, seen), updated = m[-1], info[s][2]
            if len(changes[s]) == len(m) and seen <= updated <= month and back(month) == seen:
                usual[month][updated] += 1
    when = {m: c.most_common(1)[0][0] for m, c in usual.items() if sum(c.values()) >= 20}
    for s, m in months.items():
        for i, (month, seen) in enumerate(m):
            c = changes[s][i]
            c[4] = when.get(month, back(month))
            if i == len(changes[s]) - 1 and s in info and seen <= info[s][2] <= month:
                c[4] = info[s][2]

os.makedirs(after, exist_ok=True)
with open(f"{after}/last.bin", "wb") as f:
    f.write(last.tobytes()); f.write(last_date.tobytes())
with open(f"{after}/changes.tsv", "w") as f:
    for s in sorted(changes):
        for c in changes[s]:
            f.write("\t".join(map(str, [s, *c])) + "\n")


# ---- what the pages show ---------------------------------------------------------------------------------------------
def told(raw):
    """A submission's changes as the page tells them, and the month of the lab's review before the first of them (0 if it gave no date).
    [times, now] in place of the changes if it goes back and forth; [] if nothing is left to tell."""
    if sum(SIDE[c[0]] != SIDE[c[1]] for c in raw) >= 3 or len(raw) >= 5:
        return [len(raw), NAME[raw[-1][1]]], 0
    kept = []
    for c in raw:      # there and back with no further review by the lab is a slip in the file, not a change of mind
        if kept and c[1] == kept[-1][0] and c[3] in (kept[-1][2], kept[-1][3]):
            kept.pop()
        else:
            kept.append(c)
    steps = []
    for a, b, d0, d1, shown in kept:
        own = d1 // 100 if d1 > d0 and d1 // 100 <= shown else 0      # the month the lab itself reviewed it, if it gave a new date
        steps.append([own or shown, NAME[a], NAME[b]] + ([shown] if own else []))
    return steps, (kept[0][2] // 100 if kept else 0)


flips = lambda st: isinstance(st[0], int)
by_variant = defaultdict(list)
for s in sorted(info):
    v, org, _ = info[s]
    st, first = told(changes[s])
    if not st:
        continue
    # a lab with several submissions of one variant (for different conditions) is one lab: the same move is listed once, with its latest date
    same = next((x for x in by_variant[v] if x[0] == org and (flips(x[1]) or flips(st) or (x[1][0][1], x[1][-1][2]) == (st[0][1], st[-1][2]))), None)
    if same is None:
        by_variant[v].append([org, st, first, [s]])
    elif not flips(st) and (flips(same[1]) or st[-1][0] > same[1][-1][0]):
        same[1:] = [st, first, [s, *same[3]]]      # the submission whose changes are told comes first
    else:
        same[3].append(s)


def bucket(g):
    h = 0
    for ch in g:
        h = (h * 31 + ord(ch)) % 1000003
    return h % 64


names = {k: v[0] for k, v in json.load(open(f"{pub}/submitters.json")).items()}
shards, wide = [defaultdict(dict) for _ in range(64)], {}
for v, entries in by_variant.items():
    if not entries:
        continue
    if genes_of[v] is None:
        wide[v] = entries
    else:
        for g in genes_of[v]:
            shards[bucket(g)][g][v] = entries
os.makedirs(f"{pub}/history", exist_ok=True)


def write(name, key, body, entries):
    labs = {str(o): names.get(str(o), "A lab") for o in sorted({x[0] for e in entries for x in e})}
    json.dump({"from": "2016-08", "release": release, "labs": labs, key: body}, open(f"{pub}/history/{name}.json", "w"), separators=(",", ":"), ensure_ascii=False)


for i, d in enumerate(shards):
    write(f"{i:02d}", "genes", d, [e for g in d.values() for e in g.values()])
write("cnv", "vars", wide, wide.values())
crossed = sum(any(not flips(st) and any(SIDE[a] != SIDE[b] for a, b in [({v: k for k, v in NAME.items()}[x[1]], {v: k for k, v in NAME.items()}[x[2]]) for x in st]) for _, st, *_ in e) for e in by_variant.values())
stats = {"release": release, "seeded": seeding, "submissions_changed": len(changes), "changes_this_week": new, "variants": sum(map(bool, by_variant.values())), "variants_reclassified": crossed}
json.dump(stats, open(f"{pub}/history/stats.json", "w"))
print(json.dumps(stats))
