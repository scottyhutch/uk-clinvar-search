# ClinVar by Country: weekly data build

Builds the data behind ClinVar by Country (clinvar.raredisease.tools/world) from ClinVar's weekly release and publishes it as static files on the `clinvar-data` Worker, at https://clinvar-data.raredisease.tools. The weekly run is `.github/workflows/clinvar-data.yml`; the steps below are what it does, for running by hand.

## Publishing

- **Schedule:** Thursdays 06:41 UTC, and again on Fridays in case a holiday delays ClinVar's release. A run first compares ClinVar's `.md5` file with `source_md5` in the live `latest.json` and stops if they match.
- **Checks:** `sanity.py` stops the run before anything is published if the XML ended early, the totals don't reconcile, the file count or a file size passes Cloudflare's limits, CHAMP1, TSC1 or BRCA1 look wrong, or submissions fell more than 2% since last week.
- **Two weeks live:** `make_site.py` publishes this week's folder and last week's, which the run fetches from the previous GitHub Release (`clinvar-data-<release>`, newest four kept), plus `latest.json` and `_headers` (CORS for clinvar.raredisease.tools, and caching).
- **Deploy:** `wrangler deploy` with `wrangler.jsonc`, which names only the Worker, its compatibility date and the assets folder, and turns off the `workers.dev` address and preview URLs. The custom domain is set in the Cloudflare dashboard, so the deploy key needs only the `clinvar-data` Worker's Editor role. The run needs two repository secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **On failure:** the run opens a GitHub issue. Last week's data stays live.
- **Asset hashes:** if you ever upload through the API instead of Wrangler, use 32-character hashes. Shorter ones upload without error but every file then fails with HTTP 500 (found 21 December 2026).

## Run

```
# 1. Download the dated weekly file to disk, resuming if cut off, and check it
U=https://ftp.ncbi.nlm.nih.gov/pub/clinvar/xml/weekly_release/ClinVarVCVRelease_2026-1215.xml.gz
curl -sS -C - -o v.xml.gz $U          # repeat until it exits 0
curl -sS $U.md5 && md5sum v.xml.gz    # the two must match
curl -sS -o organization_summary.txt https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/organization_summary.txt

# 2. Stream into 64 on-disk buckets (about 19 min on 2 cores, 2.5 GB)
zcat v.xml.gz | python3 clinvar-data/stage_a.py out 10

# 3. Build the published folder pub/<release>/ (about 3 min, 722 files, 1.1 GB)
CLINVAR_MD5=<the .md5 value> python3 clinvar-data/stage_b.py out organization_summary.txt clinvar-data/config pub

# 4. Check against the live UK page and live ClinVar counts
python3 clinvar-data/check.py pub/2026-12-15 clinvar-data/uk_orgs.json
```

Needs Python 3 with lxml. Before downloading, compare ClinVar's `.md5` file with `source_md5` in last week's `manifest.json`: if they match, nothing new is out and the job can stop. Peak disk is about 8.6 GB while parsing; delete v.xml.gz after step 2 to free 6.1 GB.

## Files

- `stage_a.py`: streams the VCV XML. Records with 10 genes or fewer go to the bucket of each gene; records with more go once to `cnv.jsonl`, with `cnv_index.tsv` listing their genes. Reads germline, somatic clinical impact, oncogenicity and no-classification submissions.
- `stage_b.py`: writes `manifest.json`, `submitters.json`, `countries.json`, `index/00.json` to `index/63.json`, `genes/pack-NNNN.json` and `cnv/pack-NNNN.json`.
- `check.py`: Phase 1 checks for CHAMP1, TSC1, BRCA1, CFTR and TTN.
- `config/country_overrides.json`: 24 organisations ClinVar files wrongly, with no country, or not at all (8 UK, 16 decided in Phase 2), keyed by OrgID. An optional `name` gives the name to show for an organisation missing from `organization_summary.txt`.
- `config/international_ids.json`: 82 international databases and consortia, keyed by OrgID: the UK's 10 plus 72 decided in Phase 2. `host` is the country whose muted second line shows them; `""` means none (ENIGMA).
- `uk_orgs.json`: the live UK page's 103-organisation list, read from the page on 21 December 2026.

## Data format

Gene index: the page finds a gene's packs in `index/NN.json`, where
`NN = h % 64` and `h` is computed as `let h = 0; for (const c of gene) h = (h * 31 + c.charCodeAt(0)) % 1000003;`

Each gene in a pack:
- `summary`: OrgID -> [PLP, VUS, BLB, other, of which multi-gene, tumour-only]. Tumour-only submissions are not in the first four, as on the UK page.
- `conds`: condition names used in this gene
- `vars`: [VariationID, ClinVar name, type, date created, submissions]
- `cnv`: [VariationID, CNV pack] for multi-gene variants covering the gene
- genes over 3 MB are split: `part`, `of`; part 0 holds `summary` and `cnv`

Each submission: [SCV number, version, OrgID, date added, date updated, date last evaluated (all YYYYMMDD), classification code, review status code, origins, condition indexes]. Codes are listed in `manifest.json`.

`submitters.json`: OrgID -> [name, type, country used, tier (n or i), country as ClinVar files it, submissions in this release without tumour-only, tumour-only submissions]. International bodies keep their host country, for the muted second line.

An organisation found in the XML but not in `organization_summary.txt` (the list can be a day older) is listed under its name from the overrides, else the `SubmitterName` stage A saves in `xml_org_names.json`, with its country from the overrides or "Country not given".
