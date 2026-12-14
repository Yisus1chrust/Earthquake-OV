#!/usr/bin/env bash
# Run this ON YOUR MAC once. It stores the 5 signing secrets in all 8 plugin repos on GitHub.
# Requires the GitHub CLI:  brew install gh && gh auth login
#
# Usage:  bash set-signing-secrets.sh ~/Desktop/DeveloperID.p12
set -euo pipefail

P12="${1:?Usage: bash set-signing-secrets.sh /path/to/DeveloperID.p12}"
OWNER="Yisus1chrust"
REPOS="Earthquake-OV Modular-EQ Decay-Delay Reminesynth Photo-Synth-Plugin OmniGrid-Synth EVERSYNTH CloneMix-Plugin"

command -v gh >/dev/null || { echo "GitHub CLI not found. Run: brew install gh && gh auth login"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Not logged in. Run: gh auth login"; exit 1; }
[ -f "$P12" ] || { echo "File not found: $P12"; exit 1; }

read -rsp ".p12 export password: " P12PASS; echo
read -rp  "Apple ID e-mail (developer account): " APPLEID
read -rsp "App-specific password (xxxx-xxxx-xxxx-xxxx): " APPPW; echo
read -rp  "Team ID (10 characters): " TEAM

# Sanity check: the .p12 must contain both identities
TMPKC="$(mktemp -d)/check.keychain-db"
security create-keychain -p tmp "$TMPKC" >/dev/null
security import "$P12" -k "$TMPKC" -P "$P12PASS" -f pkcs12 >/dev/null || { echo "Wrong .p12 password?"; security delete-keychain "$TMPKC"; exit 1; }
IDS="$(security find-identity "$TMPKC")"
security delete-keychain "$TMPKC"
echo "$IDS" | grep -q "Developer ID Application" || { echo "The .p12 has no 'Developer ID Application' identity."; exit 1; }
echo "$IDS" | grep -q "Developer ID Installer"   || { echo "The .p12 has no 'Developer ID Installer' identity. Export BOTH certificates together."; exit 1; }
echo "Both Developer ID identities found in the .p12."

B64="$(base64 -i "$P12" | tr -d '\n')"
for repo in $REPOS; do
  R="$OWNER/$repo"
  echo "Setting secrets on $R ..."
  printf '%s' "$B64"      | gh secret set MACOS_CERTS_P12_BASE64      -R "$R"
  printf '%s' "$P12PASS"  | gh secret set MACOS_CERTS_PASSWORD        -R "$R"
  printf '%s' "$APPLEID"  | gh secret set APPLE_ID                    -R "$R"
  printf '%s' "$APPPW"    | gh secret set APPLE_APP_SPECIFIC_PASSWORD -R "$R"
  printf '%s' "$TEAM"     | gh secret set APPLE_TEAM_ID               -R "$R"
done
echo "Done. Re-run the macOS CI job in each repo to get the signed, notarized installer."
