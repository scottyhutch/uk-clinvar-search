"""Phase 1, stage B: turn stage A's buckets into the published data folder.

Usage: python3 stage_b.py STAGE_A_DIR organization_summary.txt CONFIG_DIR OUT_DIR

CONFIG_DIR holds country_overrides.json and international_ids.json (keyed by ClinVar OrgID).
OUT_DIR/<release>/ gets manifest.json, submitters.json, countries.json, genes/pack-NNNN.json, cnv/pack-NNNN.json,
and england.json (stage A's monthly count for the NHS labs in England, copied as it is).
"""
import json, os, shutil, sys, glob, time, zlib
from collections import Counter, defaultdict

src, orgfile, cfg, outroot = sys.argv[1:5]
TARGET = 1_500_000      # aim for packs of about 1.5 MB before compression
PART_MAX = 3_000_000    # a gene bigger than this is split into numbered parts
t0 = time.time()
astats = json.load(open(f"{src}/stage_a_stats.json"))
release = astats["release"]
out = f"{outroot}/{release}"
os.makedirs(f"{out}/genes", exist_ok=True)
os.makedirs(f"{out}/cnv", exist_ok=True)
shutil.copy(f"{src}/england.json", f"{out}/england.json")

# ---- submitters -------------------------------------------------------------
overrides = json.load(open(f"{cfg}/country_overrides.json"))
intl = json.load(open(f"{cfg}/international_ids.json"))
subm = {}
with open(orgfile, encoding="utf8") as f:
    hdr = f.readline().lstrip("#").rstrip("\n").split("\t")
    for line in f:
        r = dict(zip(hdr, line.rstrip("\n").split("\t")))
        oid = r["organization ID"]
        filed = r["country"].strip()
        used = overrides.get(oid, {}).get("country", filed) or "Country not given"
        if oid in intl:
            # an international body keeps its host country for the muted second line;
            # "" means no host (ENIGMA), so it never lands on "Country not given"
            used = intl[oid].get("host", used)
        subm[oid] = {"name": r["organization"], "type": r["institution type"], "filed": filed,
                     "country": used, "tier": "international" if oid in intl else "national",
                     "n": int(r["number of ClinVar submissions"] or 0)}

# ---- classification codes ---------------------------------------------------
GROUP = {"pathogenic": "PLP", "likely pathogenic": "PLP", "pathogenic/likely pathogenic": "PLP",
         "pathogenic, low penetrance": "PLP", "likely pathogenic, low penetrance": "PLP",
         "uncertain significance": "VUS", "vus-low": "VUS", "vus-mid": "VUS", "vus-high": "VUS", "benign": "BLB", "likely benign": "BLB", "benign/likely benign": "BLB"}
cls_table, rev_table, overall_table = {}, {}, {"": 0}   # overall: ClinVar's own view of the variant; 0 is none


def code(table, v):
    return table.setdefault(v or "", len(table))


def ymd(d):
    return int(d[:10].replace("-", "")) if d else 0


def compact_sub(s, conds):
    scv, ver, org, added, updated, dle, kind, desc, rev, origins, methods, cond = s
    ci = [conds.setdefault(c, len(conds)) for c in cond]
    return [int(scv[3:]), ver, org, ymd(added), ymd(updated), ymd(dle),
            code(cls_table, f"{kind}:{desc}"), code(rev_table, rev), ",".join(origins), ci]


def somatic_only(s):
    return bool(s[9]) and all(o.lower() == "somatic" for o in s[9])


def group(kind_desc):
    kind, desc = kind_desc.split(":", 1)
    if kind != "G":
        return "other"
    return GROUP.get(desc.lower(), "other")


# ---- CNVs: sorted by genome position, packed once -----------------------------
CHR = {str(i): i for i in range(1, 23)} | {"X": 23, "Y": 24, "MT": 25}
cnvs = [json.loads(l) for l in open(f"{src}/cnv.jsonl")]
cnvs.sort(key=lambda r: (CHR.get((r["loc"] or [None])[0], 99), (r["loc"] or [0, 0])[1] or 0, r["v"]))
cnv_pack_of, cnv_subs = {}, {}
pack, size, pno, cnv_files = [], 0, 0, []


def flush_cnv():
    global pack, size, pno
    if not pack:
        return
    conds = {}
    body = [[r["v"], r["n"], r["t"], ymd(r["d"]), len(r["g"]), [compact_sub(s, conds) for s in r["s"]], code(overall_table, r.get("o"))] for r in pack]
    path = f"{out}/cnv/pack-{pno:04d}.json"
    json.dump({"conds": list(conds), "vars": body}, open(path, "w"), separators=(",", ":"))
    cnv_files.append(os.path.getsize(path))
    pack, size, pno = [], 0, pno + 1


for r in cnvs:
    cnv_pack_of[r["v"]] = pno
    cnv_subs[r["v"]] = [(s[2], s[6] + ":" + s[7], somatic_only(s)) for s in r["s"]]
    pack.append(r)
    size += len(r["n"]) + 60 * len(r["s"]) + 40
    if size > TARGET:
        flush_cnv()
flush_cnv()
cnv_by_gene = defaultdict(list)
for line in open(f"{src}/cnv_index.tsv"):
    g, v = line.rstrip("\n").split("\t")
    cnv_by_gene[g].append(int(v))

# ---- genes: one bucket at a time, then packed ---------------------------------
gene_docs = {}   # gene -> list of serialized parts (strings); kept small by writing packs as we go
manifest_genes = {}
gene_files, pending, pending_size, gpno = [], [], 0, 0
gene_stats = {}


def write_pack(items):
    global gpno
    path = f"{out}/genes/pack-{gpno:04d}.json"
    with open(path, "w") as f:
        f.write('{"genes":{' + ",".join(f'{json.dumps(g)}:{doc}' for g, doc in items) + "}}")
    gene_files.append(os.path.getsize(path))
    for g, _ in items:
        manifest_genes.setdefault(g, []).append(gpno)
    gpno += 1


def summarise(records, cnv_ids):
    # org -> PLP, VUS, BLB, other, of which multi-gene, tumour-only (kept out of the first four, as on the UK page)
    summ = defaultdict(lambda: [0, 0, 0, 0, 0, 0])
    idx = {"PLP": 0, "VUS": 1, "BLB": 2, "other": 3}
    for r in records:
        for s in r["s"]:
            if somatic_only(s):
                summ[s[2]][5] += 1
            else:
                summ[s[2]][idx[group(s[6] + ":" + s[7])]] += 1
    for v in cnv_ids:
        for org, kd, som in cnv_subs.get(v, ()):
            row = summ[org]
            if som:
                row[5] += 1
            else:
                row[idx[group(kd)]] += 1
                row[4] += 1
    return {str(k): v for k, v in summ.items()}


org_n, org_tumour = Counter(), Counter()   # per organisation, from this release, each submission once
for r in cnvs:
    for s in r["s"]:
        (org_tumour if somatic_only(s) else org_n)[str(s[2])] += 1

all_genes = []
for bfile in sorted(glob.glob(f"{src}/buckets/g*.jsonl")):
    bno = int(os.path.basename(bfile)[1:3])
    by_gene = defaultdict(list)
    seen = set()
    for line in open(bfile):
        r = json.loads(line)
        if r["v"] in seen:  # older stage A output could hold a record twice in one bucket
            continue
        seen.add(r["v"])
        first = r["g"][0]
        if (first == "-" and bno == 0) or (first != "-" and zlib.crc32(first.encode()) % 64 == bno):
            for s in r["s"]:  # count a record once: in the bucket of its first gene
                (org_tumour if somatic_only(s) else org_n)[str(s[2])] += 1
        for g in r["g"]:
            # a record with several genes is copied into each gene's bucket: build each gene only in its own
            if g == "-" or zlib.crc32(g.encode()) % 64 != bno:
                continue
            by_gene[g].append(r)
    for g, recs in by_gene.items():
        all_genes.append(g)
        cn = sorted(cnv_by_gene.get(g, []))
        conds = {}
        vars_ = [[r["v"], r["n"], r["t"], ymd(r["d"]), [compact_sub(s, conds) for s in r["s"]], code(overall_table, r.get("o"))] for r in recs]
        summary = summarise(recs, cn)
        nsub = sum(len(r["s"]) for r in recs)
        gene_stats[g] = {"records": len(recs), "cnv_records": len(cn), "submissions": nsub,
                         "cnv_submissions": sum(len(cnv_subs.get(v, ())) for v in cn)}
        cnv_refs = [[v, cnv_pack_of[v]] for v in cn]
        doc = json.dumps({"summary": summary, "conds": list(conds), "vars": vars_, "cnv": cnv_refs}, separators=(",", ":"))
        if len(doc) > PART_MAX:
            # split the variants into numbered parts; part 0 keeps the summary and CNV refs
            nparts = len(doc) // PART_MAX + 1
            step = len(vars_) // nparts + 1
            for i in range(nparts):
                part = {"part": i, "of": nparts, "conds": list(conds), "vars": vars_[i * step:(i + 1) * step]}
                if i == 0:
                    part |= {"summary": summary, "cnv": cnv_refs}
                write_pack([(g, json.dumps(part, separators=(",", ":")))])
            gene_stats[g]["parts"] = nparts
        else:
            pending.append((g, doc))
            pending_size += len(doc)
            if pending_size > TARGET:
                write_pack(pending)
                pending, pending_size = [], 0
    print(f"{bfile}: {len(by_gene)} genes, {time.time()-t0:.0f}s", file=sys.stderr, flush=True)
if pending:
    write_pack(pending)
    pending, pending_size = [], 0   # or the next pack would carry these genes a second time

# genes that appear only in CNVs still need an entry
for g, vs in cnv_by_gene.items():
    if g not in manifest_genes:
        cn = sorted(vs)
        doc = json.dumps({"summary": summarise([], cn), "conds": [], "vars": [], "cnv": [[v, cnv_pack_of[v]] for v in cn]}, separators=(",", ":"))
        pending.append((g, doc)); pending_size += len(doc)
        gene_stats[g] = {"records": 0, "cnv_records": len(cn), "submissions": 0,
                         "cnv_submissions": sum(len(cnv_subs.get(v, ())) for v in cn)}
        if pending_size > TARGET:
            write_pack(pending); pending, pending_size = [], 0
if pending:
    write_pack(pending)

# ---- small files --------------------------------------------------------------
# an organisation in this week's XML but not yet in organization_summary.txt (it can be a day older):
# its name comes from the overrides, else from the XML's SubmitterName (stage A saves them)
xml_names_path = f"{src}/xml_org_names.json"
xml_names = json.load(open(xml_names_path)) if os.path.exists(xml_names_path) else {}
for k in set(org_n) | set(org_tumour):
    if k not in subm:
        name = (overrides.get(k, {}).get("name") or xml_names.get(k)
                or f"Not in ClinVar's submitter list (organisation {k})")
        subm[k] = {"name": name, "type": "", "filed": "",
                   "country": overrides.get(k, {}).get("country", "Country not given"), "tier": "national", "n": 0}
        print(f"note: OrgID {k} is in the XML but not in organization_summary.txt", file=sys.stderr)
json.dump({k: [v["name"], v["type"], v["country"], v["tier"][0], v["filed"], org_n.get(k, 0), org_tumour.get(k, 0)] for k, v in subm.items()},
          open(f"{out}/submitters.json", "w"), separators=(",", ":"), ensure_ascii=False)
cc = defaultdict(lambda: [0, 0])
for k, v in subm.items():
    key = "International organisations, such as databases and registries" if v["tier"] == "international" else (v["country"] or "Country not given")
    cc[key][0] += 1
    cc[key][1] += org_n.get(k, 0)
json.dump(sorted(([k, *v] for k, v in cc.items()), key=lambda x: -x[2]), open(f"{out}/countries.json", "w"), ensure_ascii=False)
# gene index split into 64 files by a simple hash the page repeats in JavaScript:
#   let h = 0; for (const c of gene) h = (h * 31 + c.charCodeAt(0)) % 1000003; bucket = h % 64
def index_bucket(g):
    h = 0
    for ch in g:
        h = (h * 31 + ord(ch)) % 1000003
    return h % 64


os.makedirs(f"{out}/index", exist_ok=True)
by_first = defaultdict(dict)
for g, packs in manifest_genes.items():
    k = f"{index_bucket(g):02d}"
    by_first[k][g] = packs
for k, d in by_first.items():
    json.dump(d, open(f"{out}/index/{k}.json", "w"), separators=(",", ":"))
index_sizes = [os.path.getsize(f"{out}/index/{k}.json") for k in by_first]
manifest = {"release": release, "source_md5": os.environ.get("CLINVAR_MD5", ""),
            "submissions": sum(org_n.values()), "tumour_only": sum(org_tumour.values()), "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "classifications": list(cls_table), "review": list(rev_table), "overall": list(overall_table), "index": sorted(by_first)}
json.dump(manifest, open(f"{out}/manifest.json", "w"), separators=(",", ":"))
json.dump(gene_stats, open(f"{outroot}/gene_stats_{release}.json", "w"))
sizes = gene_files + cnv_files
print(json.dumps({"seconds": round(time.time() - t0), "genes": len(manifest_genes), "gene_packs": len(gene_files),
                  "cnv_packs": len(cnv_files), "files_total": len(sizes) + 4 + len(index_sizes), "largest_index_KB": round(max(index_sizes) / 1e3),
                  "largest_pack_MB": round(max(sizes) / 1e6, 2), "total_MB": round(sum(sizes) / 1e6, 1),
                  "manifest_KB": round(os.path.getsize(f"{out}/manifest.json") / 1e3)}))
