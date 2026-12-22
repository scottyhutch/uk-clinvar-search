"""Build the hub scorecard's data: NHS rare-disease tests against new ClinVar records, per hub, by quarter.

Sources
  * NHS England, Genomic Testing activity: monthly "Rare and Inherited Disease Activity" (Tab 5) per
    Genomic Laboratory Hub, from April 2023. NHS England rounds hub figures to the nearest 5.
  * ClinVar's weekly full XML release, cut down by scan_clinvar.awk to the submissions (SCVs) of the labs
    in hub_labs.csv, with the date each was first created. Germline submissions only.

The weekly GitHub workflow (.github/workflows/scorecard-refresh.yml) makes uk_scv.tsv and runs:
    python3 scorecard/build_data.py --scv uk_scv.tsv --release 2026-12-15 [--nhs-dir folder]
Without --nhs-dir it downloads every workbook listed on NHS England's page.
"""
import argparse, csv, datetime as dt, json, os, re, tempfile, urllib.request
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
NHS_PAGE = "https://www.england.nhs.uk/statistics/statistical-work-areas/genomic-testing-activity/"
CLINVAR = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/xml/weekly_release/"
GUIDELINE = {"date": "2024-02-20",
             "name": "ACGS Best Practice Guidelines for Variant Classification in Rare Disease 2024",
             "url": "https://www.genomicseducation.hee.nhs.uk/wp-content/uploads/2024/08/ACGS-2024_UK-practice-guidelines-for-variant-classification.pdf"}
START = dt.date(2023, 4, 1)   # first month of NHS England's published test data
AFTER = dt.date(2024, 4, 1)   # first full quarter after the ACGS requirement
HUBS = ["Central and South", "East", "North East and Yorkshire", "North Thames", "North West", "South East", "South West"]
HUB_NAMES = {"central and south": "Central and South", "central & south": "Central and South", "east": "East",
             "north east & yorkshire": "North East and Yorkshire", "north east and yorkshire": "North East and Yorkshire",
             "north thames": "North Thames", "north west": "North West", "south east": "South East",
             "south west": "South West", "national": "National"}


def next_month(m):
    return dt.date(m.year + m.month // 12, m.month % 12 + 1, 1)


def months(lo, hi):
    while lo < hi:
        yield lo
        lo = next_month(lo)


def quarter(d):
    return dt.date(d.year, (d.month - 1) // 3 * 3 + 1, 1)


def qlabel(q):
    return q.strftime("%b") + "–" + dt.date(q.year, q.month + 2, 1).strftime("%b %Y")


def nhs_files(nhs_dir):
    if nhs_dir:
        return [os.path.join(nhs_dir, f) for f in sorted(os.listdir(nhs_dir)) if f.endswith(".xlsx")]
    get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=120).read()
    html = get(NHS_PAGE).decode("utf-8", "replace")
    links = sorted(set(re.findall(r'href="(https://www\.england\.nhs\.uk/[^"]*Genomics-performance-data[^"]*\.xlsx)"', html)))
    tmp, out = tempfile.mkdtemp(), []
    for u in links:
        data = get(u)
        if data[:2] != b"PK":
            raise SystemExit("Not a spreadsheet: " + u)
        p = os.path.join(tmp, u.rsplit("/", 1)[1])
        open(p, "wb").write(data)
        out.append(p)
    if not out:
        raise SystemExit("No spreadsheets found on " + NHS_PAGE)
    return out


def read_tests(paths):
    """Monthly rare and inherited disease reports per hub; a newer workbook replaces an older one's months."""
    import openpyxl
    found = []
    for p in paths:
        rows = list(openpyxl.load_workbook(p, read_only=True, data_only=True)["Tab 5"].iter_rows(values_only=True))
        if not any("Rare and Inherited Disease" in str(c) for r in rows[:25] for c in r if c):
            raise SystemExit("Tab 5 is not rare and inherited disease activity in " + p)
        published = next((str(r[2]) for r in rows[:20] if r and len(r) > 2 and r[1] == "Published:"), "")
        hdr = next(i for i, r in enumerate(rows) if any(isinstance(c, dt.datetime) for c in r))
        first = next(c for c in rows[hdr] if isinstance(c, dt.datetime)).date().replace(day=1)
        vals = {}
        for r in rows[hdr + 1:]:
            v = [c for c in r if c is not None]
            hub = HUB_NAMES.get(v[0].strip().lower()) if v and isinstance(v[0], str) else None
            if hub:
                m = first
                for x in (x for x in v[1:] if isinstance(x, (int, float))):
                    vals[(hub, m)] = int(x)
                    m = next_month(m)
        found.append((max(m for _, m in vals), published, vals))
    tests, published = {}, ""
    for _, pub, vals in sorted(found, key=lambda t: t[0]):
        tests.update(vals)
        published = pub
    return tests, published


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scv", required=True, help="uk_scv.tsv made by scan_clinvar.awk")
    ap.add_argument("--release", required=True, help="date of the ClinVar release scanned")
    ap.add_argument("--nhs-dir", help="folder of NHS England workbooks already downloaded")
    ap.add_argument("--out", default=HERE)
    a = ap.parse_args()

    labs = list(csv.DictReader(open(os.path.join(HERE, "hub_labs.csv"), encoding="utf-8")))
    lab_hub = {l["id"]: l["hub"] for l in labs}
    tests, nhs_published = read_tests(nhs_files(a.nhs_dir))
    last_test = max(m for (_, m) in tests)
    end = next_month(last_test)                       # months before this have published test figures
    release = dt.date.fromisoformat(a.release)
    quarters = list(dict.fromkeys(quarter(m) for m in months(START, next_month(release))))

    new, upd, total, before, tumour = (defaultdict(int) for _ in range(5))
    latest = ""
    last_by_hub = defaultdict(str)
    for r in csv.DictReader(open(a.scv, encoding="utf-8"), delimiter="\t"):
        hub = lab_hub.get(r["org_id"])
        if not hub:
            continue
        if r["germline"] != "1":
            tumour[hub] += 1
            continue
        created = dt.date.fromisoformat(r["scv_date_created"])
        updated = dt.date.fromisoformat(r["date_last_updated"]) if r["date_last_updated"] else created
        latest = max(latest, r["scv_date_created"])
        last_by_hub[hub] = max(last_by_hub[hub], r["scv_date_created"])
        total[hub] += 1
        if created < START:
            before[hub] += 1
        else:
            new[(hub, quarter(created))] += 1
        if updated >= START and quarter(updated) > quarter(created):
            upd[(hub, quarter(updated))] += 1

    def q_tests(key, q):
        ms = list(months(q, dt.date(q.year + (q.month + 2) // 12, (q.month + 2) % 12 + 1, 1)))
        return sum(tests[(key, m)] for m in ms) if all((key, m) in tests for m in ms) else None

    def span(key, hubs, lo, hi):
        t = sum(tests.get((key, m), 0) for m in months(lo, hi))
        n = sum(new[(h, q)] for h in hubs for q in quarters if lo <= q < hi)
        return {"from": lo.isoformat(), "to": hi.isoformat(), "tests": t, "new_records": n,
                "per_1000": round(n / t * 1000, 1) if t else None}

    out, rows = [], []
    for key in HUBS + ["National"]:
        hubs = HUBS if key == "National" else [key]
        qs = []
        for q in quarters:
            t = q_tests(key, q)
            n = sum(new[(h, q)] for h in hubs)
            u = sum(upd[(h, q)] for h in hubs)
            rate = round(n / t * 1000, 1) if t else None
            qs.append({"q": q.isoformat(), "label": qlabel(q), "tests": t, "new_records": n, "updated_records": u, "per_1000": rate})
            rows.append([key, q.isoformat(), qlabel(q), "" if t is None else t, n, u, "" if rate is None else rate])
        out.append({"hub": key,
                    "labs": [{"id": l["id"], "name": l["name"]} for l in labs if key == "National" or l["hub"] == key],
                    "quarters": qs, "year_before": span(key, hubs, START, AFTER), "since": span(key, hubs, AFTER, end),
                    "last_new_record": max(last_by_hub[h] for h in hubs) or None,
                    "records_all_time": sum(total[h] for h in hubs),
                    "records_before_april_2023": sum(before[h] for h in hubs),
                    "tumour_only_left_out": sum(tumour[h] for h in hubs)})

    data = {"generated": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
            "clinvar": {"release": a.release, "latest_record": latest, "source": CLINVAR},
            "nhs": {"published": nhs_published, "first_month": START.isoformat(), "last_month": last_test.isoformat(), "source": NHS_PAGE},
            "guideline": GUIDELINE, "hubs": out}
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "data.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    with open(os.path.join(a.out, "scorecard.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["hub", "quarter_start", "quarter", "rare_disease_tests", "new_clinvar_submissions",
                    "updated_clinvar_submissions", "new_submissions_per_1000_tests"])
        w.writerows(rows)
    print("quarters", len(quarters), "| tests to", last_test, "| latest record", latest)


if __name__ == "__main__":
    main()
