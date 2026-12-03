#!/usr/bin/env bash
# Puts the installers built by the "Build installers" workflow on release v<version> (package.json) of
# this repository, where installed copies of Contacts look for updates.
#
#   bash scripts/ci/release.sh linux     upload the AppImage (+ latest-linux.yml) and .deb; a new
#                                        release starts as a DRAFT (installed copies ignore drafts)
#   bash scripts/ci/release.sh windows   upload the installer + latest.yml + .blockmap, then PUBLISH:
#                                        from then on installed copies update to it
#
# If the Windows job fails, this never runs for Windows and the release stays a draft, so no copy
# updates to an untested version. A release that is already published is never changed: raise the
# version in package.json for a new one.
# Needs GH_TOKEN (the workflow passes its own token, which may write releases to this repository).
set -euo pipefail
RELEASES=jeffls62/ContactsDB
VERSION=$(node -p 'require("./package.json").version')
TAG="v$VERSION"

if [ -z "${GH_TOKEN:-}" ]; then
  echo "::error::GH_TOKEN is not set."; exit 1
fi

STATE=$(gh release view "$TAG" -R "$RELEASES" --json isDraft --jq 'if .isDraft then "draft" else "published" end' 2>/dev/null || echo missing)
if [ "$STATE" = published ]; then
  echo "::notice::Release $TAG is already published on $RELEASES; this build does not change it. Raise the version in package.json to make a new release."
  exit 0
fi

shopt -s nullglob
case "${1:-}" in
  linux) FILES=(release/*.AppImage release/latest-linux.yml release/*.deb) ;;
  windows) FILES=("release/Contacts-Setup-$VERSION.exe" "release/Contacts-Setup-$VERSION.exe.blockmap" release/latest.yml) ;;
  *) echo "usage: release.sh linux|windows"; exit 2 ;;
esac
for f in "${FILES[@]}"; do [ -f "$f" ] || { echo "::error::Missing $f"; exit 1; }; done

if [ "$STATE" = missing ]; then
  cat > "${RUNNER_TEMP:-/tmp}/notes.md" <<NOTES
Contacts $VERSION.

- **Windows:** run \`Contacts-Setup-$VERSION.exe\` (no administrator rights needed). Installed copies update themselves.
- **Linux:** the AppImage (updates itself) or the \`.deb\`.
- Installing never touches the data.
NOTES
  echo "== Creating draft release $TAG on $RELEASES"
  gh release create "$TAG" -R "$RELEASES" --draft --title "Contacts $VERSION" --notes-file "${RUNNER_TEMP:-/tmp}/notes.md" "${FILES[@]}"
else
  echo "== Adding to draft release $TAG on $RELEASES"
  gh release upload "$TAG" -R "$RELEASES" "${FILES[@]}" --clobber
fi

if [ "$1" = windows ]; then
  gh release edit "$TAG" -R "$RELEASES" --draft=false --latest
  echo "::notice::Published release $TAG: $(gh release view "$TAG" -R "$RELEASES" --json url --jq .url)"
fi
