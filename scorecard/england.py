"""Adds NHS England's newest test figures to public/lists/england.json, for the chart on the UK page.

NHS England publishes each quarter's figures here, and its site doesn't let scripts fetch them:
    https://www.england.nhs.uk/statistics/statistical-work-areas/genomic-testing-activity/
So either open that page in a real browser, run read_nhs_page.js there and pass on what it gives:
    python3 scorecard/england.py --months '{"2026-10": 27000, "2026-11": 26000, "2026-12": 25000}'
or download "Genomics performance data" (Excel) by hand and run:
    python3 scorecard/england.py Genomics-performance-data-Q3-26-27.xlsx
Only England's monthly totals are kept. The new ClinVar records come from the weekly data build
(clinvar-data/stage_a.py); the "records" in this file are a spare copy, used if that can't be reached.
"""
import json
import sys
from pathlib import Path

target = Path(__file__).parent.parent / "public" / "lists" / "england.json"
data = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {"tests": {}, "records": {}}
old = data["tests"]
if sys.argv[1:2] == ["--months"]:
    given = json.loads(sys.argv[2])
    if "error" in given:
        sys.exit("read_nhs_page.js couldn't read the figures: " + given["error"])
    new = given.get("months", given)      # read_nhs_page.js's whole answer will do too
else:
    from build_data import read_tests
    new = {m.isoformat()[:7]: n for (hub, m), n in read_tests(sys.argv[1:])[0].items() if hub == "National"}
assert new, "no figures given"
months = dict(sorted({**old, **new}.items()))

keys = [int(m[:4]) * 12 + int(m[5:]) for m in months]
assert keys == list(range(keys[0], keys[0] + len(keys))), "a month is missing between the old figures and the new ones"
assert all(10_000 < n < 60_000 for n in months.values()), "a month's figure looks wrong"
for m in sorted(set(old) & set(new)):
    if old[m] != new[m]:
        print(f"{m} revised by NHS England: {old[m]:,} -> {new[m]:,}")
        assert abs(new[m] - old[m]) < 0.2 * old[m], f"{m} changed by more than a fifth: check the workbook"

data["tests"] = months
target.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
print(f"tests to {max(months)}; added {sorted(set(new) - set(old)) or 'nothing new'}")
