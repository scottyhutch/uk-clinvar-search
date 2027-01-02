# ClinVar by Country: weekly data build

Builds the data behind ClinVar by Country (clinvar.raredisease.tools/world) from ClinVar's weekly release and publishes it as static files on the `clinvar-data` Worker, at https://clinvar-data.raredisease.tools. The weekly run is `.github/workflows/clinvar-data.yml`; the steps below are what it does, for running by hand.

## The pipeline at a glance

1. **Download** ClinVar's weekly VCV XML (6.1 GB) to disk, resuming if cut off, and check its MD5; download `organization_summary.txt`.
2. **Stage A** (`stage_a.py`): stream the XML into 64 gene buckets on disk. A record with 10 genes or fewer is copied into the bucket of each of its genes; a record with more goes once to `cnv.jsonl`.
3. **Stage B** (`stage_b.py`): write the release folder: gene packs, CNV packs, the 64-file gene index, `submitters.json`, `countries.json` and `manifest.json`, applying the overrides and the international list. It also copies stage A's `england.json`: new germline submissions by month from the NHS labs in England (`scorecard/hub_labs.csv`), England's total only, for the chart on the UK page.
4. **History** (`history.py`): compare each submission's class with the last one seen for it, add any change to the list, and write `history/NN.json` and `history/cnv.json`, for "Has it been reclassified?" on both pages (below).
5. **Conditions** (`make_conditions.py`): from ClinVar's `gene_condition_source_id` and MedGen's `MGCONSO.RRF.gz`, write `conditions.json` and `conditions/NN.json` (below).
6. **Check** (`sanity.py`), **assemble** (`make_site.py`), **deploy** (`wrangler deploy`), then keep the release as a GitHub Release for next week.

## Rules a rebuild must keep

- **Counting:** a submission is counted once per record; tumour-only submissions (every origin "somatic") are left out of all four classification groups and kept in their own slot. The groups are fixed in `stage_b.py` (`GROUP`), and `make_conditions.py` and the page use the same table, so rows always add up to the summaries.
- **Countries:** `config/country_overrides.json` (42 entries) wins over ClinVar's country; `config/international_ids.json` (82 entries) puts a body on the "International organisations, such as databases and registries" row, with its `host` country shown on that country's muted second line (`""` for none). Both are listed in full below.
- **Conditions with several genes:** count each VariationID once across the genes' own lists (records with 2 to 10 genes) and their CNV references (records with more than 10 genes).
- **Cache-busting:** dated folders are cached for 7 days (`immutable`) and `latest.json` for 5 minutes. The page adds `?v=<built>` from `latest.json` to every file it fetches from a dated folder, so a forced rebuild of the same release shows within 5 minutes.
- **Headers:** `make_site.py` writes `_headers`: `Access-Control-Allow-Origin: *` (the data is public, and branch previews of the page can read it) and `X-Content-Type-Options: nosniff` everywhere, plus the caching above.
- **Worker settings:** `wrangler.jsonc` holds only `name`, `compatibility_date`, `assets.directory`, `"workers_dev": false` and `"preview_urls": false`. No `main`, routes or custom domains: the custom domain lives in the Cloudflare dashboard, so the deploy key needs only the `clinvar-data` Worker's Editor role.
- **Asset hashes:** an upload through the API (not Wrangler) must use 32-character hashes. 16-character hashes upload without error, but every file then returns HTTP 500 (found 21 December 2026).
- **Retention:** two weeks are published (this week's folder and last week's, so a page opened before the switch still finds its files). The GitHub Releases that carry last week's folder into the next run keep the newest four weeks.

## Publishing

- **Schedule:** Thursdays and Fridays at 03:23, 07:23, 11:23, 15:23 and 19:23 UTC. GitHub often starts scheduled runs hours late and sometimes skips one, so there are several. A run first compares ClinVar's `.md5` file with `source_md5` in the live `latest.json` and stops within seconds if they match, so the first start does the work and the rest do nothing. If a run fails before publishing, a later start tries again. If it published but couldn't keep the copy next week's run needs, run it by hand with `force`. Failures share one open issue.
- **Checks:** `sanity.py` stops the run before anything is published if the XML ended early, the totals don't reconcile, the file count or a file size passes Cloudflare's limits, CHAMP1, TSC1 or BRCA1 look wrong, tumour-only submissions, review statuses or kinds of classification look as if ClinVar has moved them in its XML, `conditions.json` is missing or short (fewer than 7,000 conditions, or tuberous sclerosis without TSC1, TSC2 and its totals), the history is missing or short, more than 60,000 classifications changed in the week, submissions fell more than 2% since last week, or the NHS labs in England have fewer than 8,000 submissions or fell more than 10%.
- **Two weeks live:** `make_site.py` publishes this week's folder and last week's, which the run fetches from the previous GitHub Release (`clinvar-data-<release>`, newest four kept), plus `latest.json` and `_headers` (open CORS, and caching).
- **Deploy:** `wrangler deploy` with `wrangler.jsonc`, which names only the Worker, its compatibility date and the assets folder, and turns off the `workers.dev` address and preview URLs. The custom domain is set in the Cloudflare dashboard, so the deploy key needs only the `clinvar-data` Worker's Editor role. The run needs two repository secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **On failure:** the run, if it fails, is cancelled or times out, opens a GitHub issue assigned to the repository's owner, so GitHub emails him. Last week's data stays live. The Tuesday organisation check also says so if the live data is ever more than 12 days old.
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

# 3b. History: carry on from last week's two files (in that week's GitHub Release, clinvar-history-<release>.tar.zst),
#     or, with none, make the starting point from every monthly copy since August 2016 (20 GB read, half an hour or so)
bash clinvar-data/history_seed.sh history_in      # only with nothing to carry on from
python3 clinvar-data/history.py out history_in pub/2026-12-15 history_out      # needs numpy

# 4. Conditions: ClinVar's condition-to-gene file and MedGen's names (about 1 min)
curl -sS -o gene_condition_source_id https://ftp.ncbi.nlm.nih.gov/pub/clinvar/gene_condition_source_id
curl -sS -o MGCONSO.RRF.gz https://ftp.ncbi.nlm.nih.gov/pub/medgen/MGCONSO.RRF.gz
python3 clinvar-data/make_conditions.py pub/2026-12-15 gene_condition_source_id MGCONSO.RRF.gz

# 5. Check, and assemble the folder Wrangler publishes
python3 clinvar-data/sanity.py out pub/2026-12-15 -
python3 clinvar-data/make_site.py pub/2026-12-15 - clinvar-data/site

# 6. Check against the live UK page and live ClinVar counts
python3 clinvar-data/check.py pub/2026-12-15 clinvar-data/uk_orgs.json
```

Needs Python 3 with lxml. Before downloading, compare ClinVar's `.md5` file with `source_md5` in last week's `manifest.json`: if they match, nothing new is out and the job can stop. Peak disk is about 8.6 GB while parsing; delete v.xml.gz after step 2 to free 6.1 GB.

## Files

- `stage_a.py`: streams the VCV XML. Records with 10 genes or fewer go to the bucket of each gene; records with more go once to `cnv.jsonl`, with `cnv_index.tsv` listing their genes. Reads germline, somatic clinical impact, oncogenicity and no-classification submissions.
- `stage_b.py`: writes `manifest.json`, `submitters.json`, `countries.json`, `index/00.json` to `index/63.json`, `genes/pack-NNNN.json` and `cnv/pack-NNNN.json`.
- `make_conditions.py`: writes `conditions.json` and `conditions/NN.json`.
- `history.py`: finds submissions whose class has changed, keeps the list, and writes the files the pages read.
- `history_seed.sh`, `history_month.awk`, `history_months.c`: make the starting list from ClinVar's monthly copies (`submission_summary_YYYY-MM.txt.gz`).
- `sanity.py`: the checks a build must pass before it is published.
- `make_site.py`: assembles this week's and last week's folders, `latest.json` and `_headers`.
- `check.py`: Phase 1 checks for CHAMP1, TSC1, BRCA1, CFTR and TTN.
- `config/country_overrides.json`: 42 organisations ClinVar files wrongly, with no country, or not at all (8 UK, 16 decided in Phase 2, and 18 filed under the United States but plainly elsewhere by their address, found on 22 December 2026), keyed by OrgID. An optional `name` gives the name to show for an organisation missing from `organization_summary.txt`.
- `config/international_ids.json`: 82 international databases and consortia, keyed by OrgID: the UK's 10 plus 72 decided in Phase 2. `host` is the country whose muted second line shows them; `""` means none (ENIGMA).
- `uk_orgs.json`: the live UK page's 103-organisation list, read from the page on 21 December 2026.

## Data format

Gene index: the page finds a gene's packs in `index/NN.json`, where
`NN = h % 64` and `h` is computed as `let h = 0; for (const c of gene) h = (h * 31 + c.charCodeAt(0)) % 1000003;`

Each gene in a pack:
- `summary`: OrgID -> [PLP, VUS, BLB, other, of which multi-gene, tumour-only]. Tumour-only submissions are not in the first four, as on the UK page.
- `conds`: condition names used in this gene
- `vars`: [VariationID, ClinVar name, type, date created, submissions, overall]. `overall` is a code for ClinVar's own germline classification of the variant, listed in `manifest.json` as `"Description|panel"`, `"Description|guideline"` or `"Description|"` (0: none). Variants in a CNV pack have the number of genes before the submissions, and `overall` last
- `cnv`: [VariationID, CNV pack] for multi-gene variants covering the gene
- genes over 3 MB are split: `part`, `of`; part 0 holds `summary` and `cnv`

Each submission: [SCV number, version, OrgID, date added, date updated, date last evaluated (all YYYYMMDD), classification code, review status code, origins, condition indexes]. Codes are listed in `manifest.json`.

`submitters.json`: OrgID -> [name, type, country used, tier (n or i), country as ClinVar files it, submissions in this release without tumour-only, tumour-only submissions]. International bodies keep their host country, for the muted second line.

An organisation found in the XML but not in `organization_summary.txt` (the list can be a day older) is listed under its name from the overrides, else the `SubmitterName` stage A saves in `xml_org_names.json`, with its country from the overrides or "Country not given".

History, for "Has it been reclassified?":
- `history/NN.json` (64 files, `NN` as for the gene index): `{"from", "release", "labs": {OrgID: name}, "genes": {gene: {VariationID: [[OrgID, steps, first, submissions], ...]}}}`; `history/cnv.json` has `"vars"` in place of `"genes"`, for variants covering more than 10 genes. `first` is the month of the lab's review before the first of these changes (0 if there's none), and `submissions` the numbers of the lab's submissions that changed this way, the one whose steps are given first. `steps` is `[[month of the lab's review, from, to, month ClinVar first showed it], ...]`, oldest first, with classes B, LB, VUS, LP and P. The fourth is left out when the lab gave no new review date, and the first is then the month ClinVar first showed it. `[times, now]` in place of steps marks an entry that has gone back and forth.
- What counts: germline submissions still on ClinVar, tumour-only ones left out. VUS-low, VUS-mid and VUS-high count as VUS, and low penetrance with its class. Other wordings neither count as a change nor replace the last class seen. A change that is undone with no new review date is a slip and is dropped. Three or more moves between benign, uncertain and pathogenic, or five moves of any kind, is "back and forth". A lab with several submissions of one variant is listed once for the same move.
- What it can't see: changes a lab never sent, changes before August 2016, a lab that withdrew a submission and sent a new one, and (up to December 2026) a change made and undone within a month.
- The state between weeks is `last.bin` and `changes.tsv`, kept with each week's GitHub Release. If it is lost, the next run makes it again from the monthly copies.

Conditions, for searching by condition name:
- `conditions.json` (about 1.9 MB; the page loads it only when someone switches to searching by condition): `{"release", "built", "conds": [[name, "other|names", [genes], "OMIM numbers", file], ...]}`. Conditions are grouped by ClinVar's condition name; genes are the associated and related genes that have ClinVar records this week; other names are MedGen's, up to 10, shortest first. `file` is 0 for a one-gene condition, which the page shows from that gene's own summary.
- `conditions/NN.json` (32 files, `NN = file - 1`): for a condition with several genes, `{name: {"s": {OrgID: [PLP, VUS, BLB, other, 0, tumour-only]}, "r": records, "v": {country: variants}, "mb": MB to fetch every record, "packs": files}}`, with each VariationID counted once.

## The 42 country overrides

`config/country_overrides.json`. The 8 UK entries match the live UK page's list.

| OrgID | Organisation | Counted under | Why |
| --- | --- | --- | --- |
| 500163 | Cardiovascular Biomedical Research Unit; NHS South East Genomic Laboratory Hub | United Kingdom | Cardiovascular Biomedical Research Unit, NHS South East Genomic Laboratory Hub, no country |
| 505068 | Medical Molecular Genetics; University of Birmingham | United Kingdom | Medical Molecular Genetics, University of Birmingham, no country |
| 505453 | Leeds Vision Research Group; University of Leeds | United Kingdom | Leeds Vision Research Group, University of Leeds, no country |
| 505637 | UCL Genetics Institute; UCL | United Kingdom | UCL Genetics Institute, UCL, no country |
| 505685 | Molecular and Medical Genetics Group; King's College London | United Kingdom | Molecular and Medical Genetics Group, King's College London, no country |
| 506020 | Human Development and Health; University of Southampton | United Kingdom | Human Development and Health, University of Southampton, no country |
| 506958 | Dept. of Evolution and Genomic Sciences; University of Manchester | United Kingdom | Dept. of Evolution and Genomic Sciences, University of Manchester, filed as Oxford Road, Manchester, United States |
| 508170 | Genomics England Pilot Project; Genomics England | United Kingdom | Genomics England, filed as London, United States |
| 505304 | Center for Medical Genetics Ghent; Ghent University, Ghent University Hospital | Belgium | Center for Medical Genetics Ghent; Ghent University, Ghent University Hospital, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505486 | Centre of Medical Genetics; University of Antwerp | Belgium | Centre of Medical Genetics; University of Antwerp, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505973 | Shenzhen Key Laboratory of Neurogenomics, BGI-Shenzhen | China | In the weekly XML but not in organization_summary.txt; Shenzhen 518083, China. Decided 21 Dec 2026 |
| 505702 | Department of Biotechnology; Institute of Molecular and Cell Biology, University of Tartu | Estonia | Department of Biotechnology; Institute of Molecular and Cell Biology, University of Tartu, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505483 | Génétique et pathophysiologie de maladies neurodéveloppementales et épileptogènes; Institut de génétique et de biologie moléculaire et cellulaire (IGBMC) | France | Génétique et pathophysiologie de maladies neurodéveloppementales et épileptogènes; Institut de génétique et de biologie moléculaire et cellulaire (IGBMC), no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505336 | Center for Human Genetics and Genomic Medicine; Uniklinik Rwth Aachen | Germany | Center for Human Genetics and Genomic Medicine; Uniklinik Rwth Aachen, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505832 | Institute of Human Genetics, Univ. Regensburg; Univ. Regensburg | Germany | Institute of Human Genetics, Univ. Regensburg; Univ. Regensburg, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505765 | Soonchunhyang University Bucheon Hospital; Soonchunhyang University Hospital | South Korea | Soonchunhyang University Bucheon Hospital; Soonchunhyang University Hospital, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505382 | University Children's Hospital; University of Zurich | Switzerland | University Children's Hospital; University of Zurich, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 25969 | ARUP Laboratories, Molecular Genetics and Genomics; ARUP Laboratories | United States | ARUP Laboratories, Molecular Genetics and Genomics; ARUP Laboratories, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 242449 | Elsea Laboratory; Baylor College Of Medicine | United States | Elsea Laboratory; Baylor College Of Medicine, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 319864 | ARUP Laboratories, Cytogenetics and Genomic Microarray; ARUP Laboratories | United States | ARUP Laboratories, Cytogenetics and Genomic Microarray; ARUP Laboratories, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505219 | Clinical Genomics Laboratory; Washington University in St. Louis | United States | Clinical Genomics Laboratory; Washington University in St. Louis, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505696 | Next Generation Diagnostics; Novartis Institutes for BioMedical Research, Inc. | United States | Next Generation Diagnostics; Novartis Institutes for BioMedical Research, Inc., no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 505698 | Center for Pediatric Genomic Medicine; Children's Mercy Hospital and Clinics | United States | Center for Pediatric Genomic Medicine; Children's Mercy Hospital and Clinics, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 509054 | Cohesion Phenomics | United States | Cohesion Phenomics, no country in ClinVar; Phase 2 sign-off, 21 Dec 2026 |
| 319965 | Clinical Genetics; Academic Medical Center | Netherlands | Clinical Genetics; Academic Medical Center, filed as Amsterdam, United States. Decided 22 Dec 2026 |
| 506395 | Laboratory of Diagnostic Genome Analysis; Leiden University Medical Center (LUMC) | Netherlands | Laboratory of Diagnostic Genome Analysis; Leiden University Medical Center (LUMC), filed as Leiden, United States. Decided 22 Dec 2026 |
| 507063 | Genetics Department; Polish Mother's Memorial Hospital Research Institute | Poland | Genetics Department; Polish Mother's Memorial Hospital Research Institute, filed as Lodz, United States. Decided 22 Dec 2026 |
| 505550 | Laboratory of Genomics; National Research Institute of Animal Production | Poland | Laboratory of Genomics; National Research Institute of Animal Production, filed as Balice, United States. Decided 22 Dec 2026 |
| 507610 | Diagnostic Genetics; Severance Hospital, Yonsei University College of Medicine | South Korea | Diagnostic Genetics; Severance Hospital, Yonsei University College of Medicine, filed as Seoul, United States. Decided 22 Dec 2026 |
| 320294 | Department of Clinical Genetics; Aarhus University Hospital | Denmark | Department of Clinical Genetics; Aarhus University Hospital, filed as Aarhus, United States. Decided 22 Dec 2026 |
| 504814 | Laboratory for Molecular Psychiatry; RIKEN | Japan | Laboratory for Molecular Psychiatry; RIKEN, filed as Wako, United States. Decided 22 Dec 2026 |
| 506032 | Bruce Lefroy Centre; Murdoch Childrens Research Institute | Australia | Bruce Lefroy Centre; Murdoch Childrens Research Institute, filed as Parkville, United States. Decided 22 Dec 2026 |
| 505249 | Simons Lab; The University of Queensland | Australia | Simons Lab; The University of Queensland, filed as Brisbane, United States. Decided 22 Dec 2026 |
| 506971 | Hematology laboratory; Robert Debré Hospital | France | Hematology laboratory; Robert Debré Hospital, filed as Paris, United States. Decided 22 Dec 2026 |
| 505749 | Neurogenetics Laboratory; Gh Pitie Salpetriere Aphp | France | Neurogenetics Laboratory; Gh Pitie Salpetriere Aphp, filed as Paris, United States. Decided 22 Dec 2026 |
| 506967 | Medical Genetics Department; Assistance Publique Hopitaux de Marseille | France | Medical Genetics Department; Assistance Publique Hopitaux de Marseille, filed as Marseille, United States. Decided 22 Dec 2026 |
| 506330 | Pediatrie Multidisciplinaire; Assitance Publique des Hopitaux de Marseille | France | Pediatrie Multidisciplinaire; Assitance Publique des Hopitaux de Marseille, filed as Marseille, United States. Decided 22 Dec 2026 |
| 510668 | Laboratory of Clinical Immunology, Infection and Allergy, Faculty of Medicine and Pharmacy of Casablanca; University of Hassan II Casablanca | Morocco | Laboratory of Clinical Immunology, Infection and Allergy, Faculty of Medicine and Pharmacy of Casablanca; University of Hassan II Casablanca, filed as Casablanca, United States. Decided 22 Dec 2026 |
| 505357 | Hyderabad Eye Research Foundation; L V Prasad Eye Institute | India | Hyderabad Eye Research Foundation; L V Prasad Eye Institute, filed as Hyderabad, United States. Decided 22 Dec 2026 |
| 506235 | Obstetrics and Gynaecology Department; Chinese University of Hong Kong | Hong Kong | Obstetrics and Gynaecology Department; Chinese University of Hong Kong, filed as Hong Kong, United States. Decided 22 Dec 2026 |
| 505774 | Human Genetics and Genome Research Institute; National Research Centre | Egypt | Human Genetics and Genome Research Institute; National Research Centre, filed as Giza, United States. Decided 22 Dec 2026 |
| 506962 | Jianshe Wang Lab, Department of Pediatrics; Jinshan Hospital of Fudan University | China | Jianshe Wang Lab, Department of Pediatrics; Jinshan Hospital of Fudan University, filed as Shanghai, United States. Decided 22 Dec 2026 |

## The 82 international databases and consortia

`config/international_ids.json`. They count on the "International organisations, such as databases and registries" row, not under any country; a host country also shows them on its muted second line.

| OrgID | Database or consortium | Kind | Host country (muted line) |
| --- | --- | --- | --- |
| 504290 | RettBASE | LSDB | Australia |
| 510069 | PDHA1 Study Group; University Children’s Hospital, Paracelsus Medical University | consortium | Austria |
| 507739 | ISTH-SSC Genomics in Thrombosis and Hemostasis; KU Leuven, Center for Molecular and Vascular Biology | other | Belgium |
| 507248 | The ITHANET community portal; The Cyprus Institute of Neurology and Genetics  | LSDB | Cyprus |
| 508776 | PROSPAX: an integrated multimodal progression  chart in spastic ataxias; Center for Neurology; Hertie-Institute for Clinical Brain Research | consortium | Germany |
| 500304 | Retina International | LSDB | Germany |
| 509108 | Solve-RD Consortium | consortium | Germany |
| 506264 | Leiden Open Variation Database | other | Netherlands |
| 500155 | RYR1 database | LSDB | Netherlands |
| 509096 | European Reference Network on Genetic Tumour Risk Syndromes (ERN-GENTURIS); i3s - Instituto de Investigação e Inovação em Saúde, University of Porto | consortium | Portugal |
| 506146 | SIB Swiss Institute of Bioinformatics | other | Switzerland |
| 500133 | UniProtKB/Swiss-Prot | resource | Switzerland |
| 505954 | Consortium of Investigators of Modifiers of BRCA1/2 (CIMBA), c/o University of Cambridge | consortium | United Kingdom |
| 508123 | DECIPHER, Wellcome Sanger Institute | database | United Kingdom |
| 505264 | EVA, EMBL-EBI | database | United Kingdom |
| 500189 | International Society for Gastrointestinal Hereditary Tumours (InSiGHT) | consortium | United Kingdom |
| 500536 | LDLR-LOVD, British Heart Foundation | database | United Kingdom |
| 500020 | Osteogenesis Imperfecta Variant Database (PPIB) | database | United Kingdom |
| 500021 | Osteogenesis Imperfecta Variant Database (SERPINF1) | database | United Kingdom |
| 500022 | Osteogenesis Imperfecta Variant Database (SP7) | database | United Kingdom |
| 500075 | Tuberous sclerosis database (TSC1) | database | United Kingdom |
| 500074 | Tuberous sclerosis database (TSC2) | database | United Kingdom |
| 504197 | Breast Cancer Information Core (BIC) | LSDB | United States |
| 504196 | Breast Cancer Information Core (BIC); National Institutes of Health | LSDB | United States |
| 500092 | CFTR2 | LSDB | United States |
| 507249 | Channelopathy-Associated Epilepsy Research Center | consortium | United States |
| 510325 | ClinGen ABCA4 Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508473 | ClinGen ACADVL Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508252 | ClinGen Brain Malformations Variant Curation Expert Panel; ClinGen | consortium | United States |
| 506161 | ClinGen Cardiomyopathy Variant Curation Expert Panel | consortium | United States |
| 508816 | ClinGen Cerebral Creatine Deficiency Syndromes Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509383 | ClinGen Coagulation Factor Deficiency Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509715 | ClinGen Congenital Myopathies Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508628 | ClinGen DICER1 and miRNA-Processing Gene Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509268 | ClinGen ENIGMA BRCA1 and BRCA2 Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509487 | ClinGen Epilepsy Sodium Channel Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508055 | ClinGen Familial Hypercholesterolemia Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508638 | ClinGen FBN1 Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510695 | Clingen Galactosemia Variant Curation Expert Panel; ClinGen | consortium | United States |
| 506817 | Clingen Gastric Cancer Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508310 | ClinGen Glaucoma Variant Curation Expert Panel; ClinGen | consortium | United States |
| 506744 | ClinGen Hearing Loss Variant Curation Expert Panel | consortium | United States |
| 510550 | ClinGen Hemoglobinopathy Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508493 | ClinGen Hereditary Breast, Ovarian and Pancreatic Cancer Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509488 | ClinGen Hereditary Hemorrhagic Telangiectasia Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508966 | ClinGen InSiGHT Hereditary Colorectal Cancer/Polyposis Variant Curation Expert Panel | consortium | United States |
| 509356 | ClinGen Leber Congenital Amaurosis/early Onset Retinal Dystrophy Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510892 | ClinGen Leukodystrophy and Leukoencephalopathy Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509833 | ClinGen Limb Girdle Muscular Dystrophy Variant Curation Expert Panel; ClinGen | consortium | United States |
| 507522 | ClinGen Lysosomal Storage Disorder Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508072 | ClinGen Malignant Hyperthermia Susceptibility Variant Curation Expert Panel; ClinGen | consortium | United States |
| 507881 | ClinGen Mitochondrial Disease Nuclear and Mitochondrial  Variant Curation Expert Panel; ClinGen | consortium | United States |
| 508240 | ClinGen Monogenic Diabetes Variant Curation Expert Panel; ClinGen | consortium | United States |
| 507107 | ClinGen Myeloid Malignancy Variant Curation Expert Panel | consortium | United States |
| 506558 | ClinGen PAH Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510819 | ClinGen Peroxisomal Disorders Variant Curation Expert Panel; ClinGen | consortium | United States |
| 507662 | ClinGen Platelet Disorders Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510045 | ClinGen Potassium Channel Arrhythmia Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510302 | ClinGen Primary Immune Regulatory Disorders Variant Curation Expert Panel; ClinGen | consortium | United States |
| 506694 | Clingen PTEN Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509552 | Clingen Pulmonary Hypertension Variant Curation Expert Panel; ClinGen | consortium | United States |
| 506439 | ClinGen RASopathy Variant Curation Expert Panel | consortium | United States |
| 508065 | ClinGen Rett and Angelman-like Disorders Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509310 | ClinGen Severe Combined Immunodeficiency Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509282 | Clingen Thrombosis Variant Curation Expert Panel; ClinGen | consortium | United States |
| 507142 | ClinGen TP53 Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510541 | Clingen Urea Cycle Disorders Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509654 | ClinGen VHL Variant Curation Expert Panel; ClinGen | consortium | United States |
| 509729 | ClinGen von Willebrand Disease Variant Curation Expert Panel; ClinGen | consortium | United States |
| 510006 | ClinGen X-linked Inherited Retinal Disease Variant Curation Expert Panel; ClinGen | consortium | United States |
| 505961 | Clinical Pharmacogenetics Implementation Consortium; St. Jude Children's Research Hospital and Stanford University | consortium | United States |
| 500139 | ClinVar | resource | United States |
| 500062 | GeneReviews; GeneReviews | resource | United States |
| 506185 | GenomeConnect; Clinical Genome Resource | other | United States |
| 508671 | Genomenon, Inc; Genomenon, Inc | LSDB | United States |
| 506440 | Inherited Neuropathy Consortium | LSDB | United States |
| 508951 | Inherited Neuropathy Consortium Ii; University Of Miami | consortium | United States |
| 506814 | MutSpliceDB: a database of splice sites variants effects on splicing; National Institutes of Health | resource | United States |
| 3 | OMIM; Johns Hopkins University | resource | United States |
| 500295 | Pharmacogenomics Knowledge Base; Stanford University | resource | United States |
| 500195 | PXE International | consortium | United States |
| 504863 | Evidence-based Network for the Interpretation of Germline Mutant Alleles (ENIGMA); c/o QIMR Berghofer Medical Research Institute | consortium | none |
