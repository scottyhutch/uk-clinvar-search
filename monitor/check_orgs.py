#!/usr/bin/env python3
"""Weekly check of the ClinVar page's organisation list against ClinVar's own list of submitters.

It never changes the page. When something needs a person to look at it, it opens a GitHub issue
and assigns it to the repository's owner, so GitHub emails him. What it looks for:

  1. An organisation on the page's list that ClinVar no longer has, or that has a new name or country.
  2. A name on the page's list that no longer finds anything in ClinVar's search. The page asks ClinVar
     for records by organisation name (ClinVar's search has no organisation-ID field), so a rename
     would make that organisation's records drop out of the page quietly.
  3. A big jump in submissions from a UK university, company, database or research programme on the
     list: how a new international database registered under a UK address would show up.
  4. A new organisation that ClinVar lists under the UK or with no country.
  5. A new organisation listed under another country that looks like a UK one (as Genomics England was).
  6. An organisation already reviewed as not UK (monitor/ignored_ids.json) whose country changes.

For ClinVar by Country (clinvar.raredisease.tools/world), from organization_summary.txt alone (no searches:
only the UK page searches ClinVar by organisation name):
  7. A consortium, LSDB, registry, database or other resource, not on the international list, that passes
     250 submissions: it may need to move to "International organisations, such as databases and registries".
  8. An organisation with no country in ClinVar, not covered by an override, that passes 100 submissions.
  9. A change in ClinVar to any organisation in clinvar-data/config/country_overrides.json or
     international_ids.json: a new name, a new country (an override may no longer be needed), or gone.
  Its own state is kept in monitor/world_state.json.

And for both pages:
  10. The weekly data (clinvar-data.raredisease.tools) being more than 12 days old: the weekly build has stopped.

State from the last run is kept in monitor/state.json; the workflow commits it back each week, which
also stops GitHub switching the scheduled job off after 60 days without repository activity.

Local test: ORG_FILE=path/to/organization_summary.txt NO_SEARCH=1 DRY_RUN=1 python3 monitor/check_orgs.py
"""
import csv, datetime, io, json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PAGE = os.path.join(ROOT, "public", "index.html")
STATE = os.path.join(HERE, "state.json")
WORLD_STATE = os.path.join(HERE, "world_state.json")
CONFIG = os.path.join(ROOT, "clinvar-data", "config")
IGNORED = os.path.join(HERE, "ignored_ids.json")
DATA_URL = "https://clinvar-data.raredisease.tools/latest.json"
ORG_URL = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/organization_summary.txt"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
TOOL, EMAIL = "uk-clinvar-live-search", "info@raredisease.tools"
UA = {"User-Agent": "raredisease.tools organisation check (info@raredisease.tools)"}

HUB_OR_NHS = ("NHS Genomic Laboratory Hub", "Other NHS lab")
INTL_CAT = "International database or consortium listed under the UK"
JUMP_MIN = 250          # a week's rise in submissions worth a look, for non-NHS UK organisations
SEARCH_DROP = 0.5       # flag a name whose search now finds less than half of last week's records
INTL_MIN = 250          # ClinVar by Country: a consortium or resource passing this many submissions
BLANK_MIN = 100         # ClinVar by Country: an organisation with no country passing this many
INTL_TYPES = {"consortium", "LSDB", "resource", "patient registry"}
INTL_NAME = re.compile(r"consortium|database|\bLSDB\b|\bLOVD\b|registry|resource|network|initiative|alliance|expert panel|\bClinGen\b", re.I)

POSTCODE = re.compile(r"\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b")
UK_MARKERS = re.compile(
    r"\bNHS\b|Genomic Laboratory Hub|Genomics England|Wellcome (Trust )?Sanger|Great Ormond|United Kingdom|"
    r"\bEngland\b|\bScotland\b|\bWales\b|Northern Ireland|King's College London|Imperial College London|"
    r"University College London|Queen Mary University of London|\bUniversity of (Oxford|Cambridge|Edinburgh|Glasgow|"
    r"Manchester|Birmingham|Leeds|Sheffield|Bristol|Exeter|Southampton|Nottingham|Leicester|Liverpool|Aberdeen|Dundee|"
    r"Cardiff|Belfast|York|Warwick|Sussex|Bath|Surrey|Newcastle)\b|\bNewcastle University\b|\b(London|Oxford|Cambridge|"
    r"Manchester|Birmingham|Leeds|Sheffield|Bristol|Exeter|Southampton|Nottingham|Leicester|Liverpool|Newcastle|Glasgow|"
    r"Edinburgh|Cardiff|Belfast|Salisbury|Hinxton)\b")
# places and names that look British but aren't (London, Ontario; Cambridge, Massachusetts; and so on)
NOT_UK = re.compile(
    r"New South Wales|New England|New Scotland|Ontario|Hong Kong|Massachusetts|Texas Scottish Rite|"
    r"Imperial College of Business|Universit(ä|ae)tsklinikum|\bUKL\b|ukmuenster|uk-erlangen|\.de\b|"
    r"\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|ON|QC|BC|AB)\s*[-,]?\s*\d{5}\b")


def fetch_orgs():
    path = os.environ.get("ORG_FILE")
    if path:
        text, release = open(path, encoding="utf-8", errors="replace").read(), "local file " + os.path.basename(path)
    else:
        req = urllib.request.Request(ORG_URL, headers=UA)
        with urllib.request.urlopen(req, timeout=120) as r:
            text, release = r.read().decode("utf-8", errors="replace"), r.headers.get("Last-Modified", "unknown")
    orgs = {}
    for row in csv.reader(io.StringIO(text), delimiter="\t"):
        if not row or row[0].startswith("#") or len(row) < 7:
            continue
        try:
            n = int(row[6] or 0)
        except ValueError:
            n = 0
        orgs[row[1].strip()] = {"name": row[0].strip(), "type": row[2].strip(), "address": row[3].strip(), "city": row[4].strip(),
                                "country": row[5].strip(), "n": n}
    if len(orgs) < 1000:
        sys.exit("ClinVar's organisation file looks incomplete (%d rows); stopping without changing anything." % len(orgs))
    return orgs, release


def page_list():
    html = open(PAGE, encoding="utf-8").read()
    m = re.search(r"const UK_ORGS = (\[.*?\]);\n", html, re.S)
    if not m:
        sys.exit("Could not find the organisation list (UK_ORGS) in public/index.html.")
    return {o["id"]: o for o in json.loads(m.group(1))}


def search_count(name):
    """How many ClinVar records the page's search name finds, or None if ClinVar gave no usable answer.

    A throttled request (HTTP 429), a server error, a timeout, an answer that isn't JSON, or JSON that
    carries an error or no count is retried, and in the end returns None: it is never read as 0.
    """
    body = urllib.parse.urlencode({"db": "clinvar", "term": '"%s"[Submitter]' % name.replace('"', ""), "retmax": "0",
                                   "retmode": "json", "tool": TOOL, "email": EMAIL}).encode()
    for attempt in range(5):
        try:
            req = urllib.request.Request(EUTILS, data=body, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.load(r)
            res = data.get("esearchresult") if isinstance(data, dict) else None
            if not isinstance(res, dict) or "error" in data or "ERROR" in res or not str(res.get("count", "")).isdigit():
                raise ValueError("no usable count")
            return int(res["count"])
        except Exception:
            time.sleep(3 + attempt * 4)      # 3, 7, 11, 15, 19 seconds: rides out throttling and brief outages
    return None


def confirmed_count(name, first):
    """A zero or a sharp drop is asked again after a pause, so a one-off glitch isn't reported."""
    time.sleep(15)
    again = search_count(name)
    return None if again is None else max(first, again)


def load(path, default):
    try:
        return json.load(open(path, encoding="utf-8"))
    except FileNotFoundError:
        return default


def save_state(state):
    # one organisation per line, so each week's commit shows a readable diff
    with open(STATE, "w", encoding="utf-8") as f:
        f.write("{\n")
        keys = [k for k in state if k != "orgs"]
        for k in keys:
            f.write("  %s: %s,\n" % (json.dumps(k), json.dumps(state[k], ensure_ascii=False, sort_keys=True)))
        f.write('  "orgs": {\n')
        items = sorted(state["orgs"].items(), key=lambda kv: int(kv[0]) if kv[0].isdigit() else 0)
        for i, (k, v) in enumerate(items):
            f.write("    %s: %s%s\n" % (json.dumps(k), json.dumps(v, ensure_ascii=False), "," if i < len(items) - 1 else ""))
        f.write("  }\n}\n")


def open_issue(title, body):
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("REPO")
    if os.environ.get("DRY_RUN") or not token or not repo:
        print("(dry run: no issue opened)\n\n" + title + "\n\n" + body)
        return
    req = urllib.request.Request("https://api.github.com/repos/%s/issues" % repo, method="POST",
                                 data=json.dumps({"title": title, "body": body, "assignees": [repo.split("/")[0]]}).encode(),
                                 headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                                          "Content-Type": "application/json", **UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        print("Opened issue:", json.load(r).get("html_url"))


def world_checks(orgs):
    """ClinVar by Country's checks (7 to 9 above). Returns (findings, new world state, notes)."""
    overrides = load(os.path.join(CONFIG, "country_overrides.json"), {})
    intl = load(os.path.join(CONFIG, "international_ids.json"), {})
    ws = load(WORLD_STATE, {})
    first = "watched" not in ws
    findings, notes = [], []
    # 7 and 8: passing a threshold since last week (or new and already past it)
    prev_n = ws.get("candidates", {})
    candidates = {}
    for i, o in orgs.items():
        if i in intl or i in overrides:
            continue
        intl_like = o["type"] in INTL_TYPES or bool(INTL_NAME.search(o["name"]))
        blank = not o["country"]
        if not (intl_like or blank):
            continue
        candidates[i] = o["n"]
        was = prev_n.get(i)
        if first:
            continue
        label = "%s (%s), %s, %d submissions" % (o["name"], i, o["country"] or "no country", o["n"])
        if intl_like and o["n"] >= INTL_MIN and (was is None or was < INTL_MIN):
            findings.append(("ClinVar by Country", "%s: a %s passing %d submissions that isn't on the international list. Decide whether it counts under its country or under \"International organisations, such as databases and registries\" (clinvar-data/config/international_ids.json)." % (label, o["type"] or "organisation", INTL_MIN)))
        if blank and o["n"] >= BLANK_MIN and (was is None or was < BLANK_MIN):
            findings.append(("ClinVar by Country", "%s: no country in ClinVar and past %d submissions, so it counts under \"Country not given\". Add an override in clinvar-data/config/country_overrides.json if its country is clear." % (label, BLANK_MIN)))
    # 9: upstream changes to the organisations the overrides and international list depend on
    watched_before = ws.get("watched", {})
    watched = {}
    for i in sorted(set(overrides) | set(intl), key=lambda k: int(k) if k.isdigit() else 0):
        now = orgs.get(i)
        where = "country_overrides.json" if i in overrides else "international_ids.json"
        if i in overrides and i in intl:
            where = "country_overrides.json and international_ids.json"
        if not now:
            if watched_before.get(i, {}).get("present", True) and not first:
                findings.append(("ClinVar by Country", "Organisation %s (in %s) is no longer in ClinVar's organisation file." % (i, where)))
            watched[i] = {"present": False}
            continue
        watched[i] = {"present": True, "name": now["name"], "country": now["country"], "type": now["type"]}
        was = watched_before.get(i)
        if first or not was or not was.get("present"):
            continue
        label = "%s (%s, in %s)" % (now["name"], i, where)
        if was["name"] != now["name"]:
            findings.append(("ClinVar by Country", "%s has a new name in ClinVar (was \"%s\")." % (label, was["name"])))
        if was["country"] != now["country"]:
            extra = ""
            if i in overrides and now["country"] == overrides[i].get("country"):
                extra = " ClinVar now agrees with the override, which can be removed."
            findings.append(("ClinVar by Country", "%s is now listed under %s (was %s).%s" % (label, now["country"] or "no country", was["country"] or "no country", extra)))
        if was.get("type") != now["type"]:
            findings.append(("ClinVar by Country", "%s is now a \"%s\" in ClinVar (was \"%s\")." % (label, now["type"], was.get("type"))))
    if first:
        notes.append("ClinVar by Country checks: first run, so this week's figures are saved as the starting point.")
    notes.append("ClinVar by Country: watching %d overrides and %d international entries, and %d consortia, resources and organisations with no country." % (len(overrides), len(intl), len(candidates)))
    return findings, {"watched": watched, "candidates": candidates}, notes


def save_world_state(ws):
    with open(WORLD_STATE, "w", encoding="utf-8") as f:
        f.write("{\n")
        for j, k in enumerate(("watched", "candidates")):
            items = sorted(ws[k].items(), key=lambda kv: int(kv[0]) if kv[0].isdigit() else 0)
            f.write('  "%s": {\n' % k)
            for i, (a, b) in enumerate(items):
                f.write("    %s: %s%s\n" % (json.dumps(a), json.dumps(b, ensure_ascii=False), "," if i < len(items) - 1 else ""))
            f.write("  }%s\n" % ("," if j < 1 else ""))
        f.write("}\n")


def history_missing(folder):
    """"Has it been reclassified?" says nothing at all without its files, so a gap wouldn't be noticed on the pages."""
    url = "https://clinvar-data.raredisease.tools/%s/history/stats.json" % folder
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            json.load(r)
        return []
    except Exception as e:
        return [("Weekly data", "The files behind \"Has it been reclassified?\" couldn't be read (%s), so the pages aren't showing it. They should be in the history folder beside the week's other data." % type(e).__name__)]


def stale_data():
    """10 above. ClinVar's release is weekly, so data more than 12 days old means a build was missed."""
    try:
        with urllib.request.urlopen(urllib.request.Request(DATA_URL, headers=UA), timeout=60) as r:
            latest = json.load(r)
        release = latest["release"]
        days = (datetime.date.today() - datetime.date.fromisoformat(release)).days
        return [("Weekly data", "The weekly data is still from ClinVar's release of %s, more than 12 days ago. Look at the \"ClinVar by Country data\" job in the Actions tab." % release)] if days > 12 else history_missing(latest["folder"])
    except Exception as e:
        return [("Weekly data", "The weekly data couldn't be read (%s). Check https://clinvar-data.raredisease.tools/latest.json opens." % type(e).__name__)]


def main():
    orgs, release = fetch_orgs()
    listed = page_list()
    ignored = load(IGNORED, {}).get("reviewed_not_uk", {})
    state = load(STATE, {})
    first_run = "orgs" not in state
    before = state.get("orgs", {})
    searches_before = state.get("search_counts", {})
    tracked = set(listed) | set(ignored)
    findings = []   # (section, text)

    for i, o in sorted(listed.items(), key=lambda kv: kv[1]["name"]):
        now, was = orgs.get(i), before.get(i)
        label = "%s (%s)" % (o["name"], i)
        if not now:
            findings.append(("On the page's list", "%s is no longer in ClinVar's list of submitters." % label))
            continue
        if was and was["name"] != now["name"]:
            findings.append(("On the page's list", "%s has a new name in ClinVar: \"%s\" (was \"%s\"). Check the page's search name still finds its records." % (label, now["name"], was["name"])))
        if was and was["country"] != now["country"]:
            findings.append(("On the page's list", "%s is now listed under %s (was %s)." % (label, now["country"] or "no country", was["country"] or "no country")))
        if was and not o["cat"].startswith(HUB_OR_NHS) and o["cat"] != INTL_CAT and now["n"] - was["n"] >= JUMP_MIN:
            findings.append(("On the page's list", "%s jumped from %d to %d submissions in a week. Check it is still a UK lab or programme, not an international database." % (label, was["n"], now["n"])))

    search_counts, search_findings, unanswered = {}, [], 0
    if not os.environ.get("NO_SEARCH"):
        for i, o in listed.items():
            prev = searches_before.get(i)
            c = search_count(o["name"])
            time.sleep(0.4)          # NCBI asks for no more than 3 requests a second
            dropped = lambda n: n == 0 and (prev is None or prev > 0) or bool(prev and prev >= 10 and n < prev * SEARCH_DROP)
            if c is not None and dropped(c):
                c = confirmed_count(o["name"], c)
            if c is None:            # no usable answer: keep last week's figure, flag nothing
                search_counts[i] = prev
                unanswered += 1
                continue
            search_counts[i] = c
            if c == 0 and (prev is None or prev > 0):
                search_findings.append((i, ("Search names", "The page searches ClinVar for \"%s\" (%s), and that now finds nothing%s. Its records will be missing from the page until the name is updated." % (o["name"], i, "" if prev is None else " (it found %d last week)" % prev))))
            elif prev and prev >= 10 and c < prev * SEARCH_DROP:
                search_findings.append((i, ("Search names", "Searching ClinVar for \"%s\" (%s) now finds %d records, down from %d last week." % (o["name"], i, c, prev))))
        # many names failing at once points to a problem at NCBI, not to renames: flag none of them,
        # keep last week's figures, and look again next week
        if len(search_findings) > max(5, len(listed) // 10) or unanswered > len(listed) // 4:
            for i, _ in search_findings:
                search_counts[i] = searches_before.get(i)
            print("ClinVar's search looked unwell this week (%d names dropped, %d unanswered); search results not used." % (len(search_findings), unanswered))
            search_findings = []
        findings.extend(f for _, f in search_findings)
    else:
        search_counts = searches_before

    if not first_run:
        for i, now in sorted(orgs.items(), key=lambda kv: kv[1]["name"]):
            if i in before or i in tracked:
                continue
            label = "%s (%s), %d submissions" % (now["name"], i, now["n"])
            text = " ".join([now["name"], now["address"], now["city"]])
            if now["country"] == "United Kingdom":
                findings.append(("New in ClinVar", "%s is listed under the United Kingdom and isn't on the page's list." % label))
            elif not now["country"]:
                findings.append(("New in ClinVar", "%s has no country in ClinVar. Check whether it is UK." % label))
            elif (POSTCODE.search(now["address"]) or UK_MARKERS.search(text)) and not NOT_UK.search(text):
                findings.append(("New in ClinVar", "%s is listed under %s but looks as if it may be UK (%s, %s)." % (label, now["country"], now["address"] or "no street address", now["city"] or "no city")))
        for i, why in sorted(ignored.items()):
            now, was = orgs.get(i), before.get(i)
            if not now:
                continue
            if was and was["country"] != now["country"]:
                findings.append(("Reviewed before as not UK", "%s (%s) is now listed under %s (was %s)." % (now["name"], i, now["country"] or "no country", was["country"] or "no country")))

    wfind, world_state, world_notes = world_checks(orgs)
    findings.extend(wfind)
    findings.extend(stale_data())

    new_state = {"release": release, "last_run": datetime.date.today().isoformat(), "search_counts": search_counts,
                 "reported": state.get("reported", []),
                 # full details for the organisations being watched; just the country for the rest, which is
                 # enough to spot new ones next week and keeps the weekly commit small
                 "orgs": {i: ({"name": o["name"], "country": o["country"], "n": o["n"]} if i in tracked else {"country": o["country"]})
                          for i, o in orgs.items()}}

    summary = ["ClinVar organisation file: %s." % release, "Organisations in ClinVar: %d. On the page's list: %d." % (len(orgs), len(listed))]
    if first_run:
        summary.append("First run: this week's ClinVar list is saved as the starting point, so new organisations are flagged from next week.")
    summary.extend(world_notes)
    # report each finding once: something still unresolved from an earlier week isn't raised again
    already = set(state.get("reported", []))
    fresh = [f for f in findings if f[1] not in already]
    new_state["reported"] = sorted(t for _, t in findings)
    if fresh:
        sections = {}
        for s, t in fresh:
            sections.setdefault(s, []).append(t)
        body = "\n\n".join(summary) + "\n\n" + "\n\n".join("### %s\n\n%s" % (s, "\n".join("- " + t for t in ts)) for s, ts in sections.items())
        still = len(findings) - len(fresh)
        if still:
            body += "\n\n%d thing%s raised in an earlier issue %s still unresolved." % (still, "" if still == 1 else "s", "is" if still == 1 else "are")
        body += "\n\n---\nNothing on either page has been changed. To stop a reviewed non-UK organisation being flagged again, add its ID to `monitor/ignored_ids.json`."
        open_issue("ClinVar organisation check: %d thing%s to look at (%s)" % (len(fresh), "" if len(fresh) == 1 else "s", datetime.date.today().isoformat()), body)
    else:
        print("Nothing new to flag." + (" %d earlier finding(s) still unresolved." % len(findings) if findings else ""))
    print("\n".join(summary))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n\n".join(summary) + "\n\n" + ("%d new finding(s); see the issue." % len(fresh) if fresh else "Nothing new to flag.") + "\n")
    save_state(new_state)
    save_world_state(world_state)


if __name__ == "__main__":
    main()
