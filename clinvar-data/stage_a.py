"""Phase 1, stage A: stream ClinVar's weekly VCV XML from stdin into on-disk buckets.

Usage: curl -s URL | zcat | python3 stage_a.py OUTDIR [MULTI_GENE_THRESHOLD]

One compact JSON line per VariationArchive record:
  records with <= T genes  -> buckets/gNN.jsonl (a copy per gene, bucket = hash(gene) % 64)
  records with  > T genes  -> cnv.jsonl (once) + cnv_index.tsv (gene <tab> VariationID)
Memory stays flat: each record is cleared after it is written.

It also counts, by month, the new germline submissions from the NHS labs in England listed in
scorecard/hub_labs.csv (england.json), for the chart on the UK page. Only England's totals are written.
"""
import csv, json, sys, os, time, zlib
from collections import Counter
from lxml import etree

out = sys.argv[1]
T = int(sys.argv[2]) if len(sys.argv) > 2 else 10
NB = 64
os.makedirs(f"{out}/buckets", exist_ok=True)
bf = [open(f"{out}/buckets/g{i:02d}.jsonl", "w") for i in range(NB)]
cnv = open(f"{out}/cnv.jsonl", "w")
cnvidx = open(f"{out}/cnv_index.tsv", "w")
stats = Counter()
ngenes_hist = Counter()
cls_tags = Counter()
org_names = {}  # OrgID -> SubmitterName as the XML gives it
release = None
t0 = time.time()

HUB_LABS = {int(r["id"]) for r in csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scorecard", "hub_labs.csv"), encoding="utf-8"))}
england = Counter()  # "2025-08" -> submissions first shared that month

CLS_KIND = {"GermlineClassification": "G", "SomaticClinicalImpact": "S", "OncogenicityClassification": "O"}


def bucket(gene):
    return zlib.crc32(gene.encode()) % NB


def text(el, path):
    x = el.find(path)
    return x.text if x is not None else None


ctx = etree.iterparse(sys.stdin.buffer, events=("start", "end"), tag=("ClinVarVariationRelease", "VariationArchive"), huge_tree=True)
try:
    for ev, el in ctx:
        if el.tag == "ClinVarVariationRelease":
            if ev == "start":
                release = el.get("ReleaseDate")
            continue
        if ev != "end":
            continue
        stats["records"] += 1
        rt = el.get("RecordType")
        cr = el.find("ClassifiedRecord")
        if cr is None:
            stats[f"skipped_{rt}"] += 1
            el.clear()
            while el.getprevious() is not None:
                del el.getparent()[0]
            continue
        allele = cr[0]  # SimpleAllele | Haplotype | Genotype
        genes = sorted({g.get("Symbol") for g in allele.iter("Gene") if g.get("Symbol")})
        loc = None
        for sl in allele.iterfind("Location/SequenceLocation"):
            if sl.get("Assembly") == "GRCh38":
                st = sl.get("start") or sl.get("innerStart") or sl.get("outerStart")
                sp = sl.get("stop") or sl.get("innerStop") or sl.get("outerStop")
                loc = [sl.get("Chr"), int(st) if st else None, int(sp) if sp else None]
                break
        # ClinVar's own overall view of the variant (germline), and whether an expert panel or guideline set it
        overall = ""
        gc = cr.find("Classifications/GermlineClassification")
        if gc is not None:
            d, rs = (text(gc, "Description") or "").strip(), (text(gc, "ReviewStatus") or "").strip().lower()
            if d:
                overall = d + "|" + ("panel" if rs == "reviewed by expert panel" else "guideline" if rs == "practice guideline" else "")
                stats["overall"] += 1
        # submitted condition names, by ClinicalAssertion ID
        conds = {}
        for tm in cr.iterfind("TraitMappingList/TraitMapping"):
            mg = tm.find("MedGen")
            if mg is not None:
                conds.setdefault(tm.get("ClinicalAssertionID"), set()).add(mg.get("Name"))
        subs = []
        for ca in cr.iterfind("ClinicalAssertionList/ClinicalAssertion"):
            acc = ca.find("ClinVarAccession")
            c = ca.find("Classification")
            kind = desc = rev = dle = None
            if c is not None:
                dle = c.get("DateLastEvaluated")
                rev = text(c, "ReviewStatus")
                for ch in c:
                    if ch.tag in CLS_KIND:
                        kind, desc = CLS_KIND[ch.tag], (ch.text or "").strip()
                        if not desc:  # somatic types may nest a Description
                            d = ch.find("Description")
                            desc = (d.text or "").strip() if d is not None else ""
                        break
                    elif ch.tag == "NoClassification":
                        kind, desc = "N", "no classification provided"
                        break
                    elif ch.tag not in ("ReviewStatus", "Comment", "Citation", "XRef"):
                        cls_tags[ch.tag] += 1
            origins = sorted({o.text for o in ca.iterfind("ObservedInList/ObservedIn/Sample/Origin") if o.text})
            methods = sorted({m.text for m in ca.iterfind("ObservedInList/ObservedIn/Method/MethodType") if m.text})
            if acc.get("OrgID") and acc.get("SubmitterName"):
                org_names.setdefault(acc.get("OrgID"), acc.get("SubmitterName"))
            subs.append([
                acc.get("Accession"), int(acc.get("Version") or 0), int(acc.get("OrgID") or 0),
                acc.get("DateCreated"), acc.get("DateUpdated"), dle, kind, desc, rev,
                origins, methods, sorted(conds.get(ca.get("ID"), ())),
            ])
            if kind == "G" and int(acc.get("OrgID") or 0) in HUB_LABS:
                england[acc.get("DateCreated")[:7]] += 1
            stats[f"cls_{kind}"] += 1
        stats["submissions"] += len(subs)
        rec = {"v": int(el.get("VariationID")), "a": el.get("Accession"), "n": el.get("VariationName"),
               "t": el.get("VariationType"), "d": el.get("DateCreated"), "g": genes, "loc": loc, "s": subs, "o": overall}
        line = json.dumps(rec, separators=(",", ":")) + "\n"
        ng = len(genes)
        ngenes_hist[min(ng, 1000)] += 1
        if ng > T:
            cnv.write(line)
            for g in genes:
                cnvidx.write(f"{g}\t{rec['v']}\n")
            stats["multi_gene_records"] += 1
            stats["multi_gene_submissions"] += len(subs)
        elif ng == 0:
            bf[0].write(line.replace('"g":[]', '"g":["-"]'))
            stats["no_gene_records"] += 1
        else:
            for b in {bucket(g) for g in genes}:  # once per bucket, even when two genes share one
                bf[b].write(line)
        el.clear()
        while el.getprevious() is not None:
            del el.getparent()[0]
        if stats["records"] % 200000 == 0:
            print(f"{stats['records']:,} records, {stats['submissions']:,} submissions, {time.time()-t0:.0f}s", file=sys.stderr, flush=True)
except etree.XMLSyntaxError as e:
    stats["xml_error"] = 1
    print("XML error (expected on a truncated sample):", str(e)[:200], file=sys.stderr)

for f in bf + [cnv, cnvidx]:
    f.close()
json.dump(org_names, open(f"{out}/xml_org_names.json", "w"), ensure_ascii=False)
json.dump({"release": release, "labs": len(HUB_LABS), "months": dict(sorted(england.items()))}, open(f"{out}/england.json", "w"), separators=(",", ":"))
json.dump({"release": release, "threshold": T, "seconds": round(time.time() - t0), "stats": stats,
           "ngenes_hist": {str(k): v for k, v in sorted(ngenes_hist.items())}, "unknown_cls_tags": cls_tags},
          open(f"{out}/stage_a_stats.json", "w"), indent=1)
print(json.dumps({"release": release, "seconds": round(time.time() - t0), **stats}), file=sys.stderr)
