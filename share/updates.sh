#!/bin/sh
# updates.sh <version> [mac]: tells the apps that people have about a version. Run it when GitHub has made the installers.
# With "mac" only the Macs are told, for a version that changes nothing on Windows.
# Each file is signed on this computer with a key that is not in the repository. The app takes nothing without that signature.
set -e
ONLY=$2 V=$1 R=https://github.com/geo-hy/Scholia/releases/download/v$1 KEY=${SCHOLIA_KEY:-$HOME/.scholia-release/update.key}
cd "$(dirname "$0")/.."
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
for f in mac.app.tar.gz windows-setup.exe; do
  curl -fsSL -o "$D/$f" "$R/Scholia-$V-$f"
  npx --yes @tauri-apps/cli@2 signer sign -f "$KEY" -p "" "$D/$f" >/dev/null
done
# What the newest versions brought, a line for each. The app shows those that came after the version it runs.
WHAT=$(sed -n "s/^## [0-9-]*, version \([0-9.]*\): *\(.*\)/\1 \2/p" CHANGELOG.md | head -40)
V=$V R=$R WHAT=$WHAT D=$D python3 - > "$D/latest.json" <<'PY'
import json, os, datetime
g = os.environ.get
sig = lambda f: open(f"{g('D')}/{f}.sig").read().strip()
mac = {"signature": sig("mac.app.tar.gz"), "url": f"{g('R')}/Scholia-{g('V')}-mac.app.tar.gz"}
win = {"signature": sig("windows-setup.exe"), "url": f"{g('R')}/Scholia-{g('V')}-windows-setup.exe"}
print(json.dumps({"version": g("V"), "notes": g("WHAT"), "pub_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "platforms": {"darwin-aarch64": mac, "darwin-x86_64": mac, "windows-x86_64": win}}, indent=1))
PY
# The branch "updates" holds a list for each system. Versions before 0.31.3 read latest.json, on both systems.
B=$(git hash-object -w "$D/latest.json") ALL=$B WIN=$B
if [ "$ONLY" = mac ]; then
  git fetch -q origin updates
  ALL=$(git rev-parse FETCH_HEAD:latest.json) WIN=$(git rev-parse FETCH_HEAD:latest-windows.json)
fi
T=$(printf '100644 blob %s\tlatest-darwin.json\n100644 blob %s\tlatest-windows.json\n100644 blob %s\tlatest.json\n' "$B" "$WIN" "$ALL" | git mktree)
C=$(git -c user.name="Yuan He" -c user.email="67816939+geo-hy@users.noreply.github.com" commit-tree "$T" -m "Version $V")
git push -qf origin "$C:refs/heads/updates"
echo "updates: $V${ONLY:+ ($ONLY only)}"
