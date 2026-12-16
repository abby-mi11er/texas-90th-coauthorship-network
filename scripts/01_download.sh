#!/bin/bash
# Step 1: download today's 90th Legislature filings from Texas Legislature Online (TLO)
# and the Texas Legislative Council FTP site.
#
#   data/raw/<date>/lists/       TLO filed-bill lists (House, Senate) and the FTP author index
#   data/raw/<date>/tlo_pages/   one live TLO bill page per filed bill (the main source)
#   data/raw/<date>/ftp_xml/     the FTP bill-history file for each bill (cross-check only;
#                                refreshed overnight, so it lacks bills filed today)
#
# Run from the project folder:  bash scripts/01_download.sh  [label]   (label defaults to today's date)
# Raw files are never edited afterwards.
set -euo pipefail
cd "$(dirname "$0")/.."
DATE=${1:-$(date +%F)}   # optional label, e.g. 2026-12-16-pm for a second run the same day
RAW="data/raw/$DATE"
mkdir -p "$RAW/lists" "$RAW/tlo_pages" "$RAW/ftp_xml"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
FTP="ftp://ftp.legis.state.tx.us/bills/90R"

# 1. Filed lists and author index
for id in housefiled senatefiled; do
  curl -sL -A "$UA" --max-time 180 -o "$RAW/lists/tlo_$id.html" \
    "https://capitol.texas.gov/Reports/Report.aspx?LegSess=90R&ID=$id"
done
curl -s --max-time 120 -o "$RAW/lists/ftp_author_index.htm" "$FTP/reports/author/index.htm"
curl -s --max-time 120 -o "$RAW/lists/ftp_coauthor_index.htm" "$FTP/reports/coauthor/index.htm"
date "+%Y-%m-%d %H:%M %Z" > "$RAW/lists/downloaded_at.txt"
grep -ohE 'Bill=[A-Z]+[0-9]+' "$RAW/lists/tlo_housefiled.html" "$RAW/lists/tlo_senatefiled.html" \
  | sed 's/Bill=//' | awk '!seen[$0]++' > "$RAW/lists/bills.txt"
echo "bills on the filed lists: $(wc -l < "$RAW/lists/bills.txt")"

# 2. One live TLO page per bill (5 at a time; a second pass retries any that failed)
fetch_page() {
  out="$2/tlo_pages/$1.html"
  [ -s "$out" ] && grep -q 'lblAuthor' "$out" && return 0
  curl -sL --max-time 60 --retry 3 -A "$3" -o "$out" \
    "https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill=$1"
}
export -f fetch_page
for pass in 1 2; do
  xargs -P 5 -I{} bash -c 'fetch_page "$@"' _ {} "$RAW" "$UA" < "$RAW/lists/bills.txt"
done
echo "bill pages with an author field: $(grep -l lblAuthor "$RAW"/tlo_pages/*.html | wc -l)"

# 3. FTP bill-history files (cross-check)
for t in house_bills senate_bills house_joint_resolutions senate_joint_resolutions \
         house_concurrent_resolutions senate_concurrent_resolutions house_resolutions senate_resolutions; do
  for d in $(curl -s --max-time 90 "$FTP/billhistory/$t/" | awk '$3=="<DIR>"{print $4}' | tr -d '\r'); do
    curl -s --max-time 90 "$FTP/billhistory/$t/$d/" | awk '{ $1=$2=$3=""; sub(/^ +/,""); print }' \
      | tr -d '\r' | { grep '\.xml$' || true; } | sed "s|^|$FTP/billhistory/$t/$d/|; s| |%20|g"
    # (a folder with no bill files is normal; '|| true' keeps set -e from stopping the script)
  done
done > "$RAW/lists/ftp_xml_urls.txt"
( cd "$RAW/ftp_xml" && xargs -P 8 -n 1 sh -c 'f=$(basename "$1" | sed "s/%20/ /g"); curl -s --max-time 90 --retry 3 -o "$f" "$1"' _ < ../lists/ftp_xml_urls.txt )
echo "FTP files: $(ls "$RAW/ftp_xml" | wc -l)"
