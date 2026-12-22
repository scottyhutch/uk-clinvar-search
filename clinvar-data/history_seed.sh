#!/bin/bash
# Reads every monthly copy ClinVar keeps, from August 2016, and writes the starting history: events.tsv and last.bin.
# Only needed when there is no history from last week to carry on from. About 20 GB is read, three months at a time;
# only a small extract of each is kept while it runs (about 3 GB in all).
# Usage: history_seed.sh OUT_DIR
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1/months"; cd "$1"
B=https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/archive
month() {
  m=$1; y=${m%-*}; u=$B/submission_summary_$m.txt.gz; [ "$y" -ge 2025 ] || u=$B/$y/submission_summary_$m.txt.gz
  # earlier years are moved into a folder of their own after a while: try both places
  for t in 1 2 3 4; do
    for a in "$u" "$B/$y/submission_summary_$m.txt.gz" "$B/submission_summary_$m.txt.gz"; do
      if curl -sS --fail --retry 3 "$a" | gzip -dc 2>/dev/null | mawk -f "$HERE/history_month.awk" | gzip -1 > "months/$m.tmp" && [ "$(stat -c %s "months/$m.tmp")" -gt 1000 ]; then mv "months/$m.tmp" "months/$m.tsv.gz"; return 0; fi
    done; sleep 10
  done
  echo "couldn't read ClinVar's copy for $m" >&2; return 1
}
export -f month; export B HERE="$here"
# this month's copy may not be out yet: stop at the newest one there is
end=$(date -u +%Y-%m); curl -sS --fail -I "$B/submission_summary_$end.txt.gz" >/dev/null 2>&1 || end=$(date -u -d "$(date -u +%Y-%m-15) -1 month" +%Y-%m)
m=2016-08; list=(); while [[ ! "$m" > "$end" ]]; do list+=("$m"); m=$(date -u -d "$m-15 +1 month" +%Y-%m); done
printf '%s\n' "${list[@]}" | xargs -P 3 -I{} bash -euo pipefail -c 'month {}'
gcc -O2 -o months/run "$here/history_months.c"
months/run $(printf 'months/%s.tsv.gz ' "${list[@]}") | tail -3
rm -r months
