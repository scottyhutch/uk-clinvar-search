# UK ClinVar record search

A single web page that shows how many different variants UK laboratories have shared with ClinVar for a gene, and lets a family check whether their own variant is one of them. It also gives the figures by classification (pathogenic, uncertain, benign) and by who submitted them (NHS Genomic Laboratory Hubs and other sources), and lists every UK submission it found.

**Live page:** https://clinvar.raredisease.tools/ (also reached from raredisease.tools and rarecommunity.tools)

The old address, https://scottyhutch.github.io/uk-clinvar-search/, still works: GitHub Pages serves the root `index.html`, a short page that sends visitors to the new address.

## How it works

- You type your gene, pick it from the list and press Search. If you don't know the gene, a link switches to searching by condition name; picking a condition searches every gene ClinVar links to it.
- The UK figures appear first, then the worldwide figures fill in as ClinVar's records are counted.
- "Is your variant included?" takes the c. number (or p. number) from the genetic report and says whether a UK laboratory has shared it, whether it is in ClinVar only from laboratories outside the UK, or whether it is not in ClinVar at all. The check happens in your browser; the variant you type is not sent anywhere.
- The page asks ClinVar directly from your browser, through NCBI's public E-utilities service (`eutils.ncbi.nlm.nih.gov`). No figures are stored in the page.
- Usage is counted with GoatCounter (cookie-free): page views, which gene or condition was searched, how variant checks came out and how often the message to the geneticist was copied. The variant someone types is never sent anywhere.

## Where the lists in the page come from

- **Conditions and genes:** ClinVar's gene–condition file (`gene_condition_source_id`, 15 December 2026 release) with condition synonyms from MedGen and gene names from NCBI Gene (18 December 2026).
- **UK organisations (101):** the 94 that ClinVar's organisation summary lists with a UK address on 18 December 2026, plus seven it lists with no country that are plainly UK by name. All 151 organisations with no country were checked by hand. A UK organisation that first submits after that date will not be counted until the list is updated.

## Notes

- A submission is one organisation's classification of one variant, not one person.
- Searching by gene counts every ClinVar record that lists the gene, including large deletions and duplications that span it.
- This page gives general information. It is not medical advice: questions about a result belong with the clinical team looking after you.

## Updating

The page is the single file `public/index.html`. Cloudflare Workers Builds deploys it on every push to `main` (settings in `wrangler.jsonc`), usually within a minute. Browsers check for a new version every time the page is opened, so changes show straight away.

## Address and hosting

The page is hosted on Cloudflare (a Worker with static assets, named `uk-clinvar-search`). The domains raredisease.tools and rarecommunity.tools are registered at Cloudflare, which also holds their DNS:

- `clinvar.raredisease.tools`: the Worker's custom domain.
- `raredisease.tools` and `www.raredisease.tools`: a Cloudflare redirect rule sends visitors to clinvar.raredisease.tools (a temporary redirect, until raredisease.tools has its own home page).
- `clinvar.rarecommunity.tools`: a Cloudflare redirect rule sends visitors straight to clinvar.raredisease.tools.
- `rarecommunity.tools` and any other address under it: a Cloudflare redirect rule forwards visitors to raredisease.tools.

## Usage page

`stats/` holds a small Cloudflare Worker (`raredisease-stats`) that serves a usage page at https://stats.raredisease.tools, behind a username and password. It reads GoatCounter's API on the server, so the GoatCounter key never reaches the browser, and counts from 5pm on 19 December 2026, when the page moved to Cloudflare. It is deployed through the Cloudflare API, not by the Workers Build above. The GoatCounter key (`GOATCOUNTER_KEY`) and the password (`STATS_PASSWORD`) are secrets added in the Cloudflare dashboard and are not in this repository.
