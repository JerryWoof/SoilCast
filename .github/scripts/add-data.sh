#!/usr/bin/env bash
# Puts the latest published data into $1 (dist/data). The engine keeps them in the rolling release "site-data", either as
# parts named by the index site-data.json, or as one archive site-data.tar.gz (used when there is no index).
# Without the data this fails, so the site that is live stays as it is.
set -uo pipefail
out=$1
tmp=$(mktemp -d)
get() { gh release download site-data --repo "$GITHUB_REPOSITORY" --dir "$tmp" --clobber "$@"; }

fetch() {
  rm -rf "$tmp" "$out"; mkdir -p "$tmp" "$out"
  local names
  names=$(gh release view site-data --repo "$GITHUB_REPOSITORY" --json assets --jq '.assets[].name') || return 1
  if grep -qx site-data.json <<<"$names"; then
    get --pattern site-data.json || return 1
    get --pattern 'part-*.tar.gz' || return 1
    (cd "$tmp" && jq -r '.parts[] | "\(.sha256)  \(.name)"' site-data.json > sums && [ -s sums ] && sha256sum --quiet -c sums) || return 1
    # only the parts of this version: older ones may still be in the release
    while read -r _ part; do tar -xzf "$tmp/$part" -C "$out" || return 1; done < "$tmp/sums"
    jq -c '{build}' "$tmp/site-data.json" > "$out/build.json" || return 1
  else
    get --pattern site-data.tar.gz && tar -xzf "$tmp/site-data.tar.gz" -C "$out" || return 1
  fi
  [ -s "$out/manifest.json" ]
}

for i in 1 2 3 4 5; do
  if fetch; then
    echo "Data added: $(du -sh "$out" | cut -f1), $(find "$out" -type f | wc -l) files"
    rm -rf "$tmp"
    exit 0
  fi
  echo "Download failed (try $i)"
  [ "$i" -lt 5 ] && sleep $((i * ${DATA_RETRY_S:-15}))
done
echo "::error::the site-data release could not be downloaded; not deploying a site without data"
exit 1
