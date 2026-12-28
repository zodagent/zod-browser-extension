#!/bin/sh
# Publish the extension: one command, no prompts.   usage: ./release.sh [--dry-run]
# What it does: reads the version from chrome/manifest.json, builds the zip the Zod daemon installs (every file of chrome/ at the zip's root, no README),
# pushes main, and creates the GitHub release v<version> with that zip, marked latest. An installed daemon then downloads it by itself in the background
# (zod-daemon autoupdate), and an extension loaded from the daemon's folder (zod-daemon extension install) reloads itself onto it.
# Needs: git, gh (logged in), python3. Run it from a clean, committed tree.
set -eu
cd "$(dirname "$0")"
dry=""; [ "${1:-}" = "--dry-run" ] && dry=1

version="$(python3 -c "import json;print(json.load(open('chrome/manifest.json'))['version'])")"
tag="v$version"
zip="dist/zod-browser-extension-$version.zip"

[ -z "$(git status --porcelain)" ] || { echo "release: commit everything first (git status shows changes)" >&2; exit 1; }
if gh release view "$tag" >/dev/null 2>&1; then echo "release: $tag already exists: raise the version in chrome/manifest.json" >&2; exit 1; fi

mkdir -p dist && rm -f "$zip"
python3 - "$zip" <<'PY'
import os, sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk('chrome'):
        for f in sorted(files):
            if f == 'README.md' and root == 'chrome': continue
            p = os.path.join(root, f); z.write(p, os.path.relpath(p, 'chrome'))
PY
unzip -p "$zip" manifest.json | grep -q "\"version\": \"$version\"" || { echo "release: the zip's manifest is not $version" >&2; exit 1; }
echo "built $zip ($(unzip -Z1 "$zip" | wc -l) files)"

if [ -n "$dry" ]; then echo "dry run: would push main and create release $tag with $zip"; exit 0; fi
git push origin HEAD:main
gh release create "$tag" "$zip" --target main --title "Zod Browser $version" --generate-notes --latest
echo "published $tag"
command -v zod-daemon >/dev/null 2>&1 && zod-daemon extension update || true
