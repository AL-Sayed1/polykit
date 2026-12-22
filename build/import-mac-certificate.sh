#!/usr/bin/env bash
# GitHub Actions: puts the "PolyKit Self-Signed" certificate from the repository's secrets into a keychain of its own.
set -euo pipefail
if [ -z "${P12_BASE64:-}" ]; then
  echo "::warning::No signing certificate secret; the macOS build will be ad-hoc signed and cannot update itself."
  exit 0
fi
KEYCHAIN="$RUNNER_TEMP/signing.keychain-db"
KEYCHAIN_PASSWORD=$(openssl rand -hex 24)
echo "$P12_BASE64" | base64 --decode > "$RUNNER_TEMP/signing.p12"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security import "$RUNNER_TEMP/signing.p12" -k "$KEYCHAIN" -P "$P12_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null
security list-keychains -d user -s "$KEYCHAIN" login.keychain-db
rm "$RUNNER_TEMP/signing.p12"
