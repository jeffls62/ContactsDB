#!/usr/bin/env bash
# Builds Contacts from this repository on this computer and installs it — no GitHub Actions needed.
#
#   bash scripts/install/install-linux.sh              get the latest code, build, install
#   bash scripts/install/install-linux.sh --no-pull    build what is in the folder now
#   bash scripts/install/install-linux.sh --build-only build, but do not install
#   bash scripts/install/install-linux.sh --publish    also put the package on the GitHub release v<version>
#   bash scripts/install/install-linux.sh --publish-only  upload the package already built (no build, no install)
#
# Arch / CachyOS: builds and installs the Arch package (pacman). Fedora: the .rpm (dnf).
# Debian / Ubuntu: the .deb.
# Anything else: the AppImage, copied to ~/Applications. The built files stay in release/.
# Installing never touches the data (in its data folder); Contacts makes a backup each time it starts.
set -euo pipefail
cd "$(dirname "$0")/../.."

PULL=1
INSTALL=1
PUBLISH=0
BUILD=1
for a in "$@"; do
  case "$a" in
    --no-pull) PULL=0 ;;
    --build-only) INSTALL=0 ;;
    --publish) PUBLISH=1 ;;
    --publish-only) PUBLISH=1; BUILD=0; INSTALL=0; PULL=0 ;;
    *) echo "Unknown option: $a. If it is a new option, this copy of the script is older: run  git pull  first, then try again."; exit 2 ;;
  esac
done

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing: $1 — $2"; exit 1; }; }
need git "CachyOS/Arch: sudo pacman -S git   Fedora: sudo dnf install git   Debian/Ubuntu: sudo apt install git"
need node "Node.js 22. CachyOS/Arch: sudo pacman -S nodejs-lts-jod npm   Fedora: sudo dnf install nodejs22 nodejs22-npm   Debian/Ubuntu: see nodejs.org"
need npm "comes with Node.js (CachyOS/Arch: sudo pacman -S npm)"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
# The database module (better-sqlite3) has ready-made builds for Node 20-24; Contacts is built and tested on 22.
if [ "$NODE_MAJOR" -lt 20 ] || [ "$NODE_MAJOR" -gt 24 ]; then
  echo "This is Node.js $NODE_MAJOR. Contacts needs Node.js 22 (20 to 24 work)."
  echo "CachyOS/Arch: sudo pacman -S nodejs-lts-jod   (it replaces the newer 'nodejs' package)"
  echo "Fedora: sudo dnf install nodejs22 nodejs22-npm   (if 'node' is still newer, use 'node-22' or remove the newer nodejs)"
  echo "Then run this again."
  exit 1
fi

if command -v pacman >/dev/null 2>&1; then
  TARGET=pacman
  need bsdtar "needed for the Arch package: sudo pacman -S libarchive"
elif command -v dnf >/dev/null 2>&1; then
  TARGET=rpm
  need rpmbuild "needed for the Fedora package: sudo dnf install rpm-build"
elif command -v dpkg >/dev/null 2>&1; then
  TARGET=deb
else
  TARGET=AppImage
fi
TARGET=${CONTACTS_TARGET:-$TARGET}

if [ "$PULL" = 1 ] && [ -d .git ]; then
  echo "== Getting the latest version"
  git pull --ff-only
fi
VERSION=$(node -p 'require("./package.json").version')

if [ "$BUILD" = 1 ]; then
  echo "== Installing build tools (first time takes a few minutes)"
  npm ci
  echo "== Building Contacts $VERSION ($TARGET)"
  npm run build
  npx electron-builder --linux "$TARGET" --publish never
fi

case "$TARGET" in
  pacman) FILE=$(ls -t release/*"$VERSION"*.pkg.tar.* 2>/dev/null | head -1) ;;
  rpm) FILE=$(ls -t release/*"$VERSION"*.rpm 2>/dev/null | head -1) ;;
  deb) FILE=$(ls -t release/*"$VERSION"*.deb 2>/dev/null | head -1) ;;
  AppImage) FILE=$(ls -t release/*"$VERSION"*.AppImage 2>/dev/null | head -1) ;;
esac
if [ -z "${FILE:-}" ]; then echo "No $TARGET package for Contacts $VERSION in release/: build it first."; exit 1; fi
echo "Built: $FILE"

# Put the package on release v<version> of the PUBLIC releases repository, where installed copies look for
# updates (this repository). An AppImage also gets latest-linux.yml,
# which lets AppImage installs update themselves; .deb/Arch/.rpm installs are told about new versions.
RELEASES=jeffls62/ContactsDB
if [ "$PUBLISH" = 1 ]; then
  need gh "GitHub's command-line tool. CachyOS/Arch: sudo pacman -S github-cli   Fedora: sudo dnf install gh   then: gh auth login"
  TAG="v$VERSION"
  FILES=("$FILE")
  [ "$TARGET" = AppImage ] && [ -f release/latest-linux.yml ] && FILES+=(release/latest-linux.yml)
  if ! gh release view "$TAG" -R "$RELEASES" >/dev/null 2>&1; then
    echo "== Publishing Contacts $VERSION on $RELEASES"
    gh release create "$TAG" -R "$RELEASES" --title "Contacts $VERSION" \
      --notes "Contacts $VERSION. Windows: run Contacts-Setup-$VERSION.exe (installed copies update themselves). Linux: the Arch package (CachyOS), the .rpm (Fedora), the .deb or the AppImage. Installing never touches the data." \
      "${FILES[@]}"
  elif gh release view "$TAG" -R "$RELEASES" --json assets --jq '.assets[].name' | grep -qxF "$(basename "$FILE")"; then
    echo "The release $TAG already has $(basename "$FILE"). A released version is never changed:" >&2
    echo "set a new version in package.json (e.g. the next 0.x.y), commit, push, and build again." >&2
    exit 1
  else
    echo "== Adding $(basename "$FILE") to $TAG on $RELEASES"
    gh release upload "$TAG" -R "$RELEASES" "${FILES[@]}"
  fi
  echo "Release: $(gh release view "$TAG" -R "$RELEASES" --json url --jq .url)"
fi
[ "$INSTALL" = 1 ] || exit 0

if pgrep -x contacts >/dev/null 2>&1 || pgrep -f '/Contacts/contacts' >/dev/null 2>&1; then
  echo "Please close Contacts first, then press Enter."; read -r _
fi
echo "== Installing (your password may be asked for)"
case "$TARGET" in
  pacman) sudo pacman -U --noconfirm "$FILE" ;;
  rpm) sudo dnf install -y "./$FILE" ;;
  deb) sudo apt-get install -y "./$FILE" ;;
  AppImage)
    mkdir -p "$HOME/Applications"
    cp "$FILE" "$HOME/Applications/Contacts.AppImage"
    chmod +x "$HOME/Applications/Contacts.AppImage"
    FILE="$HOME/Applications/Contacts.AppImage" ;;
esac
echo "Contacts $VERSION is installed. Start it from the applications menu${TARGET:+}."
[ "$TARGET" = AppImage ] && echo "(or run $FILE)"
exit 0
