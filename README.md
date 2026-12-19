# UK submissions to ClinVar: live search

A single web page that shows how many variant classifications UK organisations have submitted to ClinVar for any condition or gene, split by classification (pathogenic, uncertain, benign) and by who submitted them (NHS Genomic Laboratory Hubs and other sources). Under the figures it lists every UK submission it found, so families and clinicians can check whether a particular variant has been shared.

**Live page:** https://scottyhutch.github.io/uk-clinvar-search/

## How it works

- You type a condition or gene. Matching conditions appear with their genes underneath; tick a whole condition or single genes.
- The page asks ClinVar directly from your browser, through NCBI's public E-utilities service (`eutils.ncbi.nlm.nih.gov`). No figures are stored in the page, and nothing you search for is sent anywhere else or saved.
- It also explains how to ask a UK laboratory to submit a variant that is missing, with laboratory contact details and a draft email that you fill in on the page.

## Where the lists in the page come from

- **Conditions and genes:** ClinVar's gene–condition file (`gene_condition_source_id`, 15 December 2026 release) with condition synonyms from MedGen and gene names from NCBI Gene (18 December 2026).
- **UK organisations (101):** the 94 that ClinVar's organisation summary lists with a UK address on 18 December 2026, plus seven it lists with no country that are plainly UK by name. All 151 organisations with no country were checked by hand. A UK organisation that first submits after that date will not be counted until the list is updated.
- **Laboratory contacts:** each service's own web pages, read in December 2026. They change, so check the laboratory's page if an address bounces.

## Notes

- A submission is one organisation's classification of one variant, not one person.
- Searching by gene counts every ClinVar record that lists the gene, including large deletions and duplications that span it.
- This page gives general information. It is not medical advice: questions about a result belong with the clinical team looking after you.
- ClinVar does not take submissions directly from patients or families; the page explains the routes that exist in the UK.

## Updating

The page is the single file `index.html`. Replace it with a newer version and GitHub Pages republishes it within a minute or two.
