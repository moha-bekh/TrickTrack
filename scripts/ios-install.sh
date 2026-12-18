#!/usr/bin/env bash
# Construit l'app web, la synchronise dans le projet iOS, compile en Release signé
# et l'installe sur l'iPhone branché (déverrouillé). Usage : npm run ios
set -euo pipefail
cd "$(dirname "$0")/.."
DD="${TMPDIR:-/tmp}/tricktrack-ios-build"

npm test
npm run build
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$DD" -allowProvisioningUpdates -quiet build
APP="$DD/Build/Products/Release-iphoneos/App.app"

DEVICE="${DEVICE:-$(xcrun devicectl list devices 2>/dev/null | grep physical | grep available | grep -oE '[0-9A-F]{8}-[0-9A-F]{16}' | head -1 || true)}"
if [ -z "$DEVICE" ]; then echo "Aucun iPhone branché et appairé." >&2; exit 1; fi
xcrun devicectl device install app --device "$DEVICE" "$APP"
xcrun devicectl device process launch --terminate-existing --device "$DEVICE" com.moha.tricktrack
