#!/bin/bash
# One-time setup for signing PolyKit's Mac builds with one stable, free, self-signed certificate.
#
# Why: macOS remembers which app may read PolyKit's "Chromium Safe Storage" Keychain item by the app's
# code signature. An ad-hoc signature changes with every build, so every update asks for your Keychain
# password again. Signing every build with the same certificate keeps that permission across updates.
# It does not remove Gatekeeper's "Apple could not verify" warning; only a paid Apple certificate does.
#
# Usage, once, on the Mac you build on, from the repo folder:
#   bash scripts/mac-signing-setup.sh
# It creates the certificate, adds it to your login keychain, saves a password-protected .p12 copy in
# ~/PolyKit-signing for backups and for GitHub Actions release builds, and trusts it for code signing.
#
# macOS asks for your login password once, to trust the certificate for code signing.
set -euo pipefail

NAME="PolyKit Self-Signed"   # must match build/mac-identity.js
KEYCHAIN="$HOME/Library/Keychains/login.keychain-db"
OUT_DIR="$HOME/PolyKit-signing"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This script runs on macOS only." >&2
  exit 1
fi

has_identity() { security find-identity -p codesigning "$KEYCHAIN" 2>/dev/null | grep -q "\"$NAME\""; }

# Done only when both exist: GitHub's release builds need the backup, not just this keychain.
if has_identity; then
  if [ -f "$OUT_DIR/polykit-signing.p12" ]; then
    echo "The \"$NAME\" certificate is in your login keychain and backed up in $OUT_DIR."
    exit 0
  fi
  echo "\"$NAME\" is in your login keychain but there is no backup in $OUT_DIR, so release" >&2
  echo "builds cannot use it. In Keychain Access, export it from My Certificates as that .p12 and put" >&2
  echo "its password in $OUT_DIR/p12-password.txt, or delete it there and run this again." >&2
  exit 1
fi
if [ -f "$OUT_DIR/polykit-signing.p12" ]; then
  echo "Adding the backed-up certificate to your login keychain…"
  security import "$OUT_DIR/polykit-signing.p12" -k "$KEYCHAIN" -P "$(cat "$OUT_DIR/p12-password.txt")" -T /usr/bin/codesign >/dev/null
  exit 0
fi

# Apple's own /usr/bin/openssl (LibreSSL) writes a .p12 that `security import` reads; OpenSSL 3 from
# Homebrew needs the legacy algorithms named below, so they are given either way.
OPENSSL=/usr/bin/openssl
[ -x "$OPENSSL" ] || OPENSSL=openssl

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
chmod 700 "$WORK"

cat > "$WORK/cert.cnf" <<EOF
[ req ]
distinguished_name = dn
x509_extensions = ext
prompt = no
[ dn ]
CN = $NAME
[ ext ]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
EOF

echo "Creating the \"$NAME\" certificate (valid for 10 years)…"
"$OPENSSL" req -new -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 \
  -config "$WORK/cert.cnf" -keyout "$WORK/key.pem" -out "$WORK/cert.pem" 2>/dev/null

P12_PASSWORD="$("$OPENSSL" rand -hex 16)"
"$OPENSSL" pkcs12 -export -name "$NAME" \
  -inkey "$WORK/key.pem" -in "$WORK/cert.pem" \
  -certpbe PBE-SHA1-3DES -keypbe PBE-SHA1-3DES -macalg sha1 \
  -passout "pass:$P12_PASSWORD" -out "$WORK/polykit-signing.p12"

echo "Adding it to your login keychain…"
security import "$WORK/polykit-signing.p12" -k "$KEYCHAIN" -P "$P12_PASSWORD" -T /usr/bin/codesign >/dev/null

if ! has_identity; then
  echo "The certificate was imported but codesign cannot see it. Open Keychain Access and check" >&2
  echo "that \"$NAME\" is under My Certificates with its private key." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
cp "$WORK/polykit-signing.p12" "$OUT_DIR/polykit-signing.p12"
printf '%s\n' "$P12_PASSWORD" > "$OUT_DIR/p12-password.txt"
chmod 600 "$OUT_DIR/polykit-signing.p12" "$OUT_DIR/p12-password.txt"
# After the backup, so that cancelling the password prompt cannot leave a setup without one.
echo "Trusting it for code signing (macOS asks for your login password)…"
security add-trusted-cert -r trustRoot -p codeSign -k "$KEYCHAIN" "$WORK/cert.pem" ||
  echo "Not trusted. The certificate and its backup are saved; release builds do not need the trust." >&2

echo
echo "Saved a backup in $OUT_DIR (polykit-signing.p12 and p12-password.txt). Keep it private and safe:"
echo "a new certificate means every Mac user sees the Keychain prompt one more time."

echo
echo "Done. Every Mac build from now on is signed as \"$NAME\"."
echo "Check a build with: codesign -dv --verbose=2 dist/mac*/PolyKit.app 2>&1 | grep Authority"
