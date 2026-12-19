# Pull every submission (SCV) by a UK organisation out of ClinVar's full XML release.
# Usage: zcat ClinVarVCVRelease_*.xml.gz | LC_ALL=C mawk -v idfile=uk_org_ids.txt -f scan_clinvar.awk > uk_scv.tsv
# idfile: one ClinVar organisation ID per line.
BEGIN {
  while ((getline l < idfile) > 0) uk[l] = 1
  OFS = "\t"
  print "vcv", "variation_id", "scv", "version", "org_id", "submitter", "scv_date_created", "submission_date", "date_last_updated", "germline", "somatic", "origins", "classification", "gene"
}
function attr(s, name,   r) { r = name "=\""; if (match(s, r "[^\"]*\"")) return substr(s, RSTART + length(r), RLENGTH - length(r) - 1); return "" }
/<VariationArchive / { vcv = attr($0, "Accession"); vid = attr($0, "VariationID") }
/<ClinicalAssertion / { inA = 1; keep = 0; sd = attr($0, "SubmissionDate"); dlu = attr($0, "DateLastUpdated"); germ = 0; som = 0; ori = ""; cls = ""; gene = ""; scv = ""; next }
inA && /<ClinVarAccession / {
  org = attr($0, "OrgID")
  if (org in uk) { keep = 1; scv = attr($0, "Accession"); ver = attr($0, "Version"); dc = attr($0, "DateCreated"); subm = attr($0, "SubmitterName") } else { inA = 0 }
  next
}
inA && keep && /<GermlineClassification>/ { germ = 1; c = $0; sub(/.*<GermlineClassification>/, "", c); sub(/<\/GermlineClassification>.*/, "", c); cls = c }
inA && keep && /<SomaticClinicalImpact|<OncogenicityClassification/ { som = 1 }
inA && keep && /<Origin>/ { o = $0; sub(/.*<Origin>/, "", o); sub(/<\/Origin>.*/, "", o); if (index(";" ori ";", ";" o ";") == 0) ori = (ori == "" ? o : ori ";" o) }
inA && keep && gene == "" && /<Gene Symbol=/ { gene = attr($0, "Symbol") }
/<\/ClinicalAssertion>/ { if (inA && keep) print vcv, vid, scv, ver, org, subm, dc, sd, dlu, germ, som, ori, cls, gene; inA = 0; keep = 0 }
