"""Write conditions.json into a built release folder: ClinVar's conditions, their genes and other names,
and for each condition with more than one gene its totals with every ClinVar record counted once.

Usage: python3 make_conditions.py PUB_DIR/<release> gene_condition_source_id MGCONSO.RRF.gz

- Conditions and genes come from ClinVar's gene_condition_source_id file, grouped by condition name;
  a condition's genes are its associated and related genes that have ClinVar records this week.
- Other names come from MedGen (MGCONSO.RRF.gz): up to 10, shortest first, as on the UK page.
- A record with 2 to 10 genes sits in each of its genes' variant lists, and one with more than 10 genes
  sits once in the CNV packs and is referenced from each gene. A condition's totals count each
  VariationID once, leave out tumour-only submissions (kept in slot 5, as in a gene's summary) and use
  the same classification groups as stage_b.py, so the page shows a condition just as it shows a gene.

conditions.json (about 1.8 MB; the page loads it only when someone searches by condition):
  {"release": ..., "built": ..., "conds": [[name, "other|names", [genes], "OMIM,..", file], ...]}
  file is 0 for a one-gene condition (the page uses the gene's own summary); for a condition with
  several genes it is N, and conditions/NN.json (NN = N - 1, two digits) holds its totals:
  {name: {"s": {OrgID: [PLP, VUS, BLB, other, 0, tumour-only]}, "r": records, "v": {country: variants},
          "mb": MB to download every record of every gene, "packs": files that takes}}
"""
import csv, glob, gzip, json, os, sys, time
from collections import defaultdict

pub, gcs_path, mgconso_path = sys.argv[1:4]
t0 = time.time()
INTL, NOT_GIVEN = "International organisations, such as databases and registries", "Country not given"
GROUP = {"pathogenic": 0, "likely pathogenic": 0, "pathogenic/likely pathogenic": 0,
         "pathogenic, low penetrance": 0, "likely pathogenic, low penetrance": 0,
         "uncertain significance": 1, "vus-low": 1, "vus-mid": 1, "vus-high": 1, "benign": 2, "likely benign": 2, "benign/likely benign": 2}   # as stage_b.py

manifest = json.load(open(f"{pub}/manifest.json"))
subm = json.load(open(f"{pub}/submitters.json"))
cls_slot = []
for kd in manifest["classifications"]:
    kind, desc = kd.split(":", 1)
    cls_slot.append(GROUP.get(desc.lower(), 3) if kind == "G" else 3)


def country_key(org):
    o = subm.get(str(org))
    if not o:
        return NOT_GIVEN
    return INTL if o[3] == "i" else (o[2] or NOT_GIVEN)


def somatic_only(origins):
    parts = [p.strip().lower() for p in origins.split(",")] if origins else []
    return bool(parts) and all(p == "somatic" for p in parts)


def slots(subs):
    # submission tuple: [SCV, version, OrgID, added, updated, last evaluated, class code, review code, origins, conds]
    return [(s[2], 5 if somatic_only(s[8]) else cls_slot[s[6]]) for s in subs]


index = {}
for f in glob.glob(f"{pub}/index/*.json"):
    index.update(json.load(open(f)))
size = lambda p: os.path.getsize(p)

# ---- conditions, genes and names -------------------------------------------------
by_name = {}
with open(gcs_path, encoding="utf8") as f:
    for r in csv.DictReader(f, delimiter="\t"):
        name = r["DiseaseName"].strip()
        if not name:
            continue
        d = by_name.setdefault(name, {"cuis": [], "genes": [], "mim": set()})
        if r["ConceptID"] and r["ConceptID"] not in d["cuis"]:
            d["cuis"].append(r["ConceptID"])
        for g in (r["AssociatedGenes"], r["RelatedGenes"]):
            if g and g not in d["genes"]:
                d["genes"].append(g)
        if r["DiseaseMIM"]:
            d["mim"].update(m.strip() for m in r["DiseaseMIM"].split(",") if m.strip())
want = {c for d in by_name.values() for c in d["cuis"]}
names = defaultdict(list)
with gzip.open(mgconso_path, "rt", encoding="utf8") as f:
    next(f)
    for line in f:
        p = line.split("|")
        if p[0] in want and p[12] == "N":
            names[p[0]].append(p[11])


def other_names(name, cuis):
    seen, out = {name.lower()}, []
    for c in cuis:
        for x in names[c]:
            if x.lower() not in seen:
                seen.add(x.lower())
                out.append(x)
    return sorted(out, key=len)[:10]


conds = []
for name, d in sorted(by_name.items(), key=lambda kv: kv[0].lower()):
    genes = sorted(g for g in d["genes"] if g in index)
    if genes:
        conds.append([name, "|".join(other_names(name, d["cuis"])), genes, ",".join(sorted(d["mim"])), 0])

# ---- totals for conditions with several genes, each VariationID once ---------------
multi = [c for c in conds if len(c[2]) > 1]
need = {g for c in multi for g in c[2]}
cnv = {}            # VariationID -> slots, for records with more than 10 genes
cnv_pack_size = {}
for p in sorted(glob.glob(f"{pub}/cnv/pack-*.json")):
    no = int(p[-9:-5])
    cnv_pack_size[no] = size(p)
    for v in json.load(open(p))["vars"]:   # [VariationID, name, type, created, n_genes, submissions]
        cnv[v[0]] = slots(v[5])
gene_vids = defaultdict(set)    # gene -> VariationIDs, its own and its CNVs
gene_cnvpacks = defaultdict(set)
rec = {}                        # VariationID -> slots
by_pack = defaultdict(list)
for g in need:
    for p in index[g]:
        by_pack[p].append(g)
for p, genes in sorted(by_pack.items()):
    doc = json.load(open(f"{pub}/genes/pack-{p:04d}.json"))["genes"]
    for g in genes:
        part = doc[g]
        for v in part["vars"]:          # [VariationID, name, type, created, submissions]
            gene_vids[g].add(v[0])
            rec.setdefault(v[0], slots(v[4]))
        for vid, cp in part.get("cnv", []):
            gene_vids[g].add(vid)
            gene_cnvpacks[g].add(cp)
            rec.setdefault(vid, cnv.get(vid, []))
gene_pack_size = {p: size(f"{pub}/genes/pack-{p:04d}.json") for p in by_pack}

for c in multi:
    vids = set().union(*(gene_vids[g] for g in c[2]))
    s = defaultdict(lambda: [0, 0, 0, 0, 0, 0])
    v = defaultdict(int)
    for vid in vids:
        where = set()
        for org, slot in rec[vid]:
            s[str(org)][slot] += 1
            if slot != 5:
                where.add(country_key(org))
        for k in where:
            v[k] += 1
    packs = {p for g in c[2] for p in index[g]}
    cpacks = set().union(*(gene_cnvpacks[g] for g in c[2]))
    mb = (sum(gene_pack_size[p] for p in packs) + sum(cnv_pack_size[p] for p in cpacks)) / 1e6
    c[4] = {"s": dict(s), "r": len(vids), "v": dict(v), "mb": round(mb, 1), "packs": len(packs) + len(cpacks)}

NFILES = 32
os.makedirs(f"{pub}/conditions", exist_ok=True)
files = defaultdict(dict)
for i, c in enumerate(multi):
    k = i % NFILES
    files[k][c[0]] = c[4]
    c[4] = k + 1
for k, d in files.items():
    json.dump(d, open(f"{pub}/conditions/{k:02d}.json", "w"), separators=(",", ":"), ensure_ascii=False)
out = {"release": manifest["release"], "built": manifest["built"], "conds": conds}
path = f"{pub}/conditions.json"
json.dump(out, open(path, "w"), separators=(",", ":"), ensure_ascii=False)
mbs = sorted(x["mb"] for d in files.values() for x in d.values())
print(json.dumps({"conditions": len(conds), "multi_gene": len(multi), "dropped_no_records": len(by_name) - len(conds),
                  "file_MB": round(size(path) / 1e6, 2), "largest_totals_file_KB": round(max(size(f"{pub}/conditions/{k:02d}.json") for k in files) / 1e3), "full_download_MB_median": mbs[len(mbs) // 2] if mbs else 0,
                  "full_download_MB_max": mbs[-1] if mbs else 0, "seconds": round(time.time() - t0)}))
