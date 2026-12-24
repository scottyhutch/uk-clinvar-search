# UK ClinVar record search

A single web page that shows how many different variants UK laboratories have shared with ClinVar for a gene, and lets a family check whether their own variant is one of them. It also gives the figures by classification (pathogenic, uncertain, benign) and by who submitted them (NHS Genomic Laboratory Hubs and other sources), and lists every UK submission it found.

**Live page:** https://clinvar.raredisease.tools/ (also reached from raredisease.tools and rarecommunity.tools)

The old address, https://scottyhutch.github.io/uk-clinvar-search/, still works: GitHub Pages serves the root `index.html` and `404.html`, short pages that send visitors to the new address. `_config.yml` stops it publishing anything else in this repository.

## How it works

- You type your gene, pick it from the list and press Search. If you don't know the gene, a link switches to searching by condition name; picking a condition searches every gene ClinVar links to it.
- This week's figures appear within a couple of seconds, from the weekly ClinVar data that ClinVar by Country also uses (`clinvar-data.raredisease.tools`). The page then reads ClinVar live and replaces the UK figures with live ones; the worldwide figures, and those from the ten international databases, stay weekly (searching for them live made BRCA1 and BRCA2 take minutes). If the weekly data can't be reached, the page counts worldwide live, as it used to; if ClinVar can't be reached, it shows the weekly figures and says so. An error inside an answer, a missing count, records that don't come back, or fewer than half the UK variants in this week's data all count as "ClinVar didn't answer": they are never shown as zero.
- "Is your variant included?" takes the c. number (or p. number) from the genetic report and says whether a UK laboratory has shared it, whether it is in ClinVar only from laboratories outside the UK, or whether it is not in ClinVar at all. The check happens in your browser; the variant you type is not sent anywhere. The matching rules are in `public/shared/variant.js`, which ClinVar by Country also loads. They read older and shorter spellings (c.68_69delAG, p.R398*, F508del), offer a list to pick from when a name could be several variants (p.Arg398, p.(Glu23Valfs*17)), and say so when a result isn't a c. or p. name instead of answering "not found". Run `node monitor/variant_test.mjs` after changing them.
- The page asks ClinVar directly from your browser, through NCBI's public E-utilities service (`eutils.ncbi.nlm.nih.gov`), and reads the weekly data from `clinvar-data.raredisease.tools`. The only figures stored with the page are the England totals below.
- A final answer can be printed, saved as a PDF or copied (`public/shared/result.js`, on both pages). The sheet is built from the answer on screen, on the device, and sent nowhere. It carries the date checked, as does the message to the geneticist.
- Under a variant that's found, the page says whether any lab has reclassified it on ClinVar since August 2016, and from what to what. "See the timeline", closed to start with, gives the milestones: when each lab classified it, when ClinVar first showed that, each change since, and the gap between the two. Labs aren't named there: with more than one, each has a letter. With more than three labs, or more than six entries, it shows the changes first and the rest on request. The printed and copied result has the timeline whether or not it was opened. If a lab has moved it between benign, uncertain and pathogenic, the page asks whether the report says something different, and only then does the message ask for the result to be looked at again. "Have any been reclassified?" gives the same for the whole gene, with a list to download. Both pages use `public/shared/reclass.js` and the `history` files in the weekly data (see `clinvar-data/README.md`); without those files the pages say nothing about it.
- The list of UK submissions shows when each lab classified the variant, when ClinVar first had it, and the gap.
- Before a search, the page explains itself in order: what it does, the search box, why sharing helps, "What is ClinVar, and why does it matter to me?", then NHS figures. The last two are closed until opened.
- "How much do NHS labs in England share?" shows England's tests and new ClinVar records by quarter. The records update themselves every week: the weekly data build counts them for the 17 labs in `scorecard/hub_labs.csv` and publishes England's total by month (`england.json`). The tests are in `public/lists/england.json` and need adding by hand each quarter, because NHS England's site doesn't let scripts fetch its files: open its page in a real browser, run `scorecard/read_nhs_page.js` there, and pass the figures to `python3 scorecard/england.py --months '...'` (or download the new workbook and give it that). NHS England's statistics calendar gives the dates; the next is 11 March 2027 (October to December 2026).
- Usage is counted with GoatCounter (cookie-free): page views, which gene or condition was searched, how variant checks came out and how often the message to the geneticist was copied. The variant someone types is never sent anywhere.

## Where the lists in the page come from

- **Conditions and genes** (`public/lists/genes.json`, loaded with the page, and `public/lists/conditions.json`, loaded only when someone searches by condition; conditions refer to genes by their place in the gene list): ClinVar's gene–condition file (`gene_condition_source_id`, 15 December 2026 release) with condition synonyms from MedGen and gene names from NCBI Gene (18 December 2026).
- **UK organisations (103, of which 93 count as UK):** the 94 that ClinVar's organisation summary lists with a UK address on 18 December 2026, plus seven it lists with no country that are plainly UK by name. All 151 organisations with no country were checked by hand. On 20 December 2026 two more were added that ClinVar lists under the United States but are plainly UK: Genomics England Pilot Project (508170) and the University of Manchester's Dept. of Evolution and Genomic Sciences (506958). A UK organisation that first submits after that date will not be counted until the list is updated. Ten of the 103 are international databases and consortia that ClinVar files under the UK (CIMBA, InSiGHT, LDLR-LOVD, the TSC1 and TSC2 databases, three osteogenesis imperfecta databases, DECIPHER and EVA). The page shows their submissions on a separate line, from the weekly data, and leaves them out of the UK totals.

## Notes

- A submission is one organisation's classification of one variant, not one person.
- Searching by gene counts every ClinVar record that lists the gene, including large deletions and duplications that span it.
- This page gives general information. It is not medical advice: questions about a result belong with the clinical team looking after you.

## Updating

The page is `public/index.html`, with its gene and condition lists in `public/lists/`. The UK organisation list stays inside the page, where the weekly organisation check reads it. Cloudflare Workers Builds deploys it on every push to `main` (settings in `wrangler.jsonc`), usually within a minute. Browsers check for a new version every time the page is opened, so changes show straight away.

## Address and hosting

The page is hosted on Cloudflare (a Worker with static assets, named `uk-clinvar-search`). The domains raredisease.tools and rarecommunity.tools are registered at Cloudflare, which also holds their DNS:

- `clinvar.raredisease.tools`: the Worker's custom domain.
- `raredisease.tools` and `www.raredisease.tools`: a Cloudflare redirect rule sends visitors to clinvar.raredisease.tools (a temporary redirect, until raredisease.tools has its own home page).
- `clinvar.rarecommunity.tools`: a Cloudflare redirect rule sends visitors straight to clinvar.raredisease.tools.
- `rarecommunity.tools` and any other address under it: a Cloudflare redirect rule forwards visitors to raredisease.tools.

## Usage page

`stats/` holds a small Cloudflare Worker (`raredisease-stats`) that serves a usage page at https://stats.raredisease.tools, behind a username and password. It reads GoatCounter's API on the server, so the GoatCounter key never reaches the browser, and counts from 5pm on 19 December 2026, when the page moved to Cloudflare. It counts up to 1,000 different searches in a period. After ten wrong passwords in 15 minutes an address has to wait 15 minutes (the Durable Object `LoginGuard` in `stats/worker.js`; the scorecard's login counts towards the same limit). It is deployed through the Cloudflare API, not by the Workers Build above. The GoatCounter key (`GOATCOUNTER_KEY`) and the password (`STATS_PASSWORD`) are secrets added in the Cloudflare dashboard and are not in this repository.

## Hub scorecard

`scorecard/` builds a page at https://scorecard.raredisease.tools comparing each of England's seven NHS Genomic Laboratory Hubs' rare and inherited disease tests with the new germline records their labs add to ClinVar, quarter by quarter from April 2023. It uses the usage page's login (it asks the `raredisease-stats` Worker whether the login opens that page) until the `PUBLIC` variable is set to `true`.

- `hub_labs.csv`: the ClinVar labs counted for each hub.
- `scan_clinvar.awk`: pulls those labs' submissions out of ClinVar's full weekly XML release.
- `build_data.py`: reads NHS England's Genomic Testing activity workbooks (Tab 5) and the scan, and writes `data.json` and `scorecard.csv`.
- `england.py`: adds a new NHS England workbook's England totals to `public/lists/england.json`, for the UK page's chart.
- `index.html` and `worker.js`: the page, with the figures built into the Worker.
- **The figures are private.** `data.json` and `scorecard.csv` aren't kept here, because this repository is public, and `scorecard/.gitignore` stops them being added by accident. The copy in use is inside the live `raredisease-scorecard` Worker: Cloudflare's API returns it (`/workers/scripts/raredisease-scorecard/content/v2`), and a code change is uploaded with those two files put back as they were.

## Weekly organisation check

Every Tuesday at 18:43 UTC a GitHub job (`.github/workflows/org-check.yml`, script `monitor/check_orgs.py`) compares the page's organisation list with ClinVar's own list of submitters. It never changes the page. When something needs a person to look at it, it opens a GitHub issue and assigns it to the repository's owner, so GitHub emails him. The same goes for a run that fails. It flags:

- an organisation on the list that ClinVar no longer has, or that has a new name or country;
- a name on the list that no longer finds anything in ClinVar's search (the page searches ClinVar by organisation name, because ClinVar's search has no organisation-ID field, so a rename would make that organisation's records drop out quietly);
- a jump of 250 or more submissions in a week from a UK university, company, database or research programme on the list;
- a new organisation that ClinVar lists under the UK, with no country, or under another country but with UK markers (as Genomics England was listed under the United States).

A search that ClinVar throttles, errors on or answers with something unusable is retried and, failing that, skipped for the week; it is never read as zero. A zero or sharp drop is asked again after a pause before it is flagged, and if many names fail at once (a problem at NCBI rather than renames) none of them is flagged. Each finding is raised once. Organisations already checked and found not to be UK are in `monitor/ignored_ids.json`; add an ID there to stop it being flagged again. Last week's state is in `monitor/state.json`, which the job commits back each week.

The same job also checks ClinVar by Country's lists, from `organization_summary.txt` alone (its searches of ClinVar by name stay limited to the UK page's 103 organisations, since only the UK page searches by name). It flags:

- a consortium, LSDB, registry, database or other resource that isn't on the international list and passes 250 submissions;
- an organisation with no country in ClinVar, and no override, that passes 100 submissions (it counts under "Country not given");
- a new name, a new country, a new institution type or a disappearance in ClinVar for any of the 42 organisations in `clinvar-data/config/country_overrides.json` or the 82 in `international_ids.json`, including when ClinVar starts to agree with an override, so it can be removed.

Its state is in `monitor/world_state.json`.

## ClinVar by Country data

## ClinVar by Country

**Page:** https://clinvar.raredisease.tools/world/ (the file `public/world/index.html`, with the gene list in `public/world/genes.json`), deployed with the UK page. It shows, for any country and a gene or condition, how many submissions that country's labs have shared, which labs, how that compares with every other country, and whether a family's variant is among them. It reads the weekly data below from the browser; the variant someone types stays in the browser and never goes into the address or the usage counts. Links of the form `/world/?country=Germany&gene=BRCA1` or `&condition=...` open a search directly. Its usage events go to the same GoatCounter site under `world/`, and the usage page shows them in a section of their own.

### Data

`clinvar-data/` builds the data for ClinVar by Country from ClinVar's weekly release: every submission for every gene, with each submitter's country, as static files on the `clinvar-data` Worker at https://clinvar-data.raredisease.tools. It runs weekly from `.github/workflows/clinvar-data.yml` and never touches the UK page. `clinvar-data/README.md` explains the build and the data format.
