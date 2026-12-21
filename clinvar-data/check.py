"""Phase 1 checks: compare the built data folder with the live UK page and live ClinVar searches.

Usage: python3 check.py PUB_DIR/<release> uk_orgs.json
"""
import json, sys, os, glob
from collections import Counter

pub, ukfile = sys.argv[1:3]
subm = json.load(open(f"{pub}/submitters.json"))
uk_page = {o["id"]: o for o in json.load(open(ukfile))}
man = json.load(open(f"{pub}/manifest.json"))


def bucket(g):
    h = 0
    for ch in g:
        h = (h * 31 + ord(ch)) % 1000003
    return h % 64


def load_gene(g):
    idx = json.load(open(f"{pub}/index/{bucket(g):02d}.json"))
    docs = [json.load(open(f"{pub}/genes/pack-{p:04d}.json"))["genes"][g] for p in idx[g]]
    head = docs[0]
    variants = [v for d in docs for v in d["vars"]]
    return head, variants, idx[g]


live = {"CHAMP1": 510, "TSC1": 5957, "BRCA1": 16170, "CFTR": 6602, "TTN": 41747}  # esearch [gene], 21 Dec 2026
expect_uk = {"CHAMP1": (3, 0), "TSC1": (42, 603)}  # live UK page: UK headline, international second line

rows = []
for g in ["CHAMP1", "TSC1", "BRCA1", "CFTR", "TTN"]:
    head, variants, packs = load_gene(g)
    summ = head["summary"]
    uk_nat = uk_int = world = 0
    uk_page_nat = uk_page_int = 0
    by_country = Counter()
    for org, c in summ.items():
        n = sum(c[:4])
        world += n
        s = subm.get(org)
        country, tier = (s[2], s[3]) if s else ("unknown", "n")
        by_country["International" if tier == "i" else country] += n
        if country == "United Kingdom" or (tier == "i" and org in uk_page):
            if tier == "i":
                uk_int += n
            else:
                uk_nat += n
        if org in uk_page:  # exactly the live page's 103-organisation list
            if uk_page[org]["cat"].startswith("International"):
                uk_page_int += n
            else:
                uk_page_nat += n
    tumour_only = sum(c[5] for c in summ.values())
    records = len(variants) + len(head["cnv"])
    multi = sum(c[4] for c in summ.values())
    rows.append({"gene": g, "records": records, "live_esearch": live[g], "single_gene_records": len(variants),
                 "cnv_records": len(head["cnv"]), "submissions": world, "of_which_cnv": multi, "tumour_only_left_out": tumour_only,
                 "UK_national": uk_nat, "UK_international_line": uk_int,
                 "UK_by_page_list": [uk_page_nat, uk_page_int], "expected_UK": expect_uk.get(g),
                 "packs": packs, "parts": head.get("of", 1), "top_countries": by_country.most_common(4)})
for r in rows:
    print(json.dumps(r))
