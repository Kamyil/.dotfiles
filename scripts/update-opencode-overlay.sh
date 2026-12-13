#!/usr/bin/env bash

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/update-opencode-overlay.sh <version|latest>

Examples:
  scripts/update-opencode-overlay.sh 1.2.20
  scripts/update-opencode-overlay.sh latest

The script:
  1) Detects the current host platform
  2) Prefetches the release asset hash for every supported platform
  3) Updates nix/overlays/opencode.nix version + every platform hash
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ $# -ne 1 ]]; then
  usage
  exit 1
fi

input_version="$1"

if [[ "$input_version" == 'latest' ]]; then
  version="$({ curl -fsSL 'https://api.github.com/repos/anomalyco/opencode/releases/latest'; } | python3 -c 'import json, sys; print(json.load(sys.stdin)["tag_name"].lstrip("v"))')"
  printf 'Resolved latest version: %s\n' "$version"
else
  version="${input_version#v}"
fi

prefetch() {
  nix store prefetch-file --json "$1" | python3 -c 'import json, sys; print(json.load(sys.stdin)["hash"])'
}

hash_args=()
for platform in darwin-arm64 darwin-x64 linux-arm64 linux-x64; do
  case "$platform" in
    darwin-*) ext='zip' ;;
    *) ext='tar.gz' ;;
  esac
  url="https://github.com/anomalyco/opencode/releases/download/v${version}/opencode-${platform}.${ext}"
  printf 'Prefetching %s\n' "$url"
  hash_args+=("${platform}=$(prefetch "$url")")
done

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
overlay_path="${repo_root}/nix/overlays/opencode.nix"

python3 - "$overlay_path" "$version" "${hash_args[@]}" <<'PY'
import pathlib
import re
import sys

overlay_path = pathlib.Path(sys.argv[1])
version = sys.argv[2]
hashes = dict(arg.split('=', 1) for arg in sys.argv[3:])

text = overlay_path.read_text()

new_text, version_count = re.subn(
    r'version = "[^"]+";',
    f'version = "{version}";',
    text,
    count=1,
)
if version_count != 1:
    raise SystemExit('Could not update version in overlay file.')

for platform, hash_value in hashes.items():
    platform_pattern = rf'("{re.escape(platform)}"\s*=\s*)"[^"]+";'
    new_text, hash_count = re.subn(
        platform_pattern,
        rf'\1"{hash_value}";',
        new_text,
        count=1,
    )
    if hash_count != 1:
        raise SystemExit(f'Could not update hash for platform: {platform}')

overlay_path.write_text(new_text)
PY

printf 'Updated %s\n' "$overlay_path"
printf '  version: %s\n' "$version"
for entry in "${hash_args[@]}"; do
  printf '  %s: %s\n' "${entry%%=*}" "${entry#*=}"
done
