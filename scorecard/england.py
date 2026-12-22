"""Writes public/lists/england.json, the England totals behind the chart on the UK page, from data.json.

Run after build_data.py, when NHS England has published another month or quarter:
    python3 scorecard/england.py
Only the England totals go in the file. data.json and scorecard.csv, which hold each hub's figures, stay out of the repo.
"""
import json
from pathlib import Path

here = Path(__file__).parent
d = json.loads((here / "data.json").read_text(encoding="utf-8"))
nat = next(h for h in d["hubs"] if h["hub"] == "National")
out = {
    "clinvar": d["clinvar"]["release"],
    "last_month": d["nhs"]["last_month"],
    "since": {k: nat["since"][k] for k in ("from", "to", "tests", "new_records")},
    "quarters": [[q["q"], q["label"], q["tests"], q["new_records"]] for q in nat["quarters"]],
}
inside = [q for q in out["quarters"] if out["since"]["from"] <= q[0] < out["since"]["to"]]
if all(q[2] is not None for q in inside):      # a quarter with a month still to be published has no test figure yet
    assert sum(q[2] for q in inside) == out["since"]["tests"] and sum(q[3] for q in inside) == out["since"]["new_records"], "the quarters don't add up to the totals"
target = here.parent / "public" / "lists" / "england.json"
target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(target, out["since"])
