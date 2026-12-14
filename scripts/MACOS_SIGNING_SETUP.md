# Removing the macOS "unidentified developer" warning

The warning appears because the current builds are only **ad-hoc signed** (no Apple identity) and are
**not notarized**. When buyers download them from Gumroad, macOS Gatekeeper blocks them.

The CI now signs every plug-in with your **Developer ID**, packages it in a signed **.pkg installer**,
sends it to Apple for **notarization**, and **staples** the ticket. Buyers can then install with
no warning. It just needs your Apple certificates, stored as GitHub secrets.

> Until the secrets are added, CI still passes but logs the warning "macOS signing skipped", and the builds stay unsigned.

---

## Step 1: Create the two Developer ID certificates (one time, ~10 min)
You must be the **Account Holder** of the Apple Developer team to create Developer ID certificates.

1. On your Mac open **Keychain Access** → menu **Keychain Access → Certificate Assistant →
   Request a Certificate From a Certificate Authority…** → enter your e-mail, choose **Saved to disk** → save the `.certSigningRequest`.
2. Go to <https://developer.apple.com/account/resources/certificates/add>.
3. Choose **Developer ID Application** → *Continue* → upload the CSR → *Download* → double-click the `.cer` to install it.
4. Repeat with **Developer ID Installer** (same CSR is fine) → download → double-click.

## Step 2: Export both certificates into ONE .p12 file
1. Keychain Access → **login** keychain → **My Certificates**.
2. Select **both** `Developer ID Application: <Your Name> (TEAMID)` and
   `Developer ID Installer: <Your Name> (TEAMID)` (⌘-click).
3. Right-click → **Export 2 items…** → format **Personal Information Exchange (.p12)** → set a password.

## Step 3: Create an app-specific password and find your Team ID
- App-specific password: <https://account.apple.com> → **Sign-In and Security → App-Specific Passwords** → *+* → name it "Notarization".
- Team ID: <https://developer.apple.com/account> → **Membership details** → *Team ID* (10 characters).

## Step 4: Add the secrets to GitHub
**Fast way (all 8 repos at once):** on your Mac:
```bash
brew install gh && gh auth login
bash set-signing-secrets.sh ~/Desktop/DeveloperID.p12
```
The script checks that the .p12 has both identities, then stores the secrets.

**Manual way:** in each repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Name | Value |
|---|---|
| `MACOS_CERTS_P12_BASE64` | output of `base64 -i DeveloperID.p12 \| pbcopy` (pastes from clipboard) |
| `MACOS_CERTS_PASSWORD` | the .p12 password |
| `APPLE_ID` | your developer Apple ID e-mail |
| `APPLE_APP_SPECIFIC_PASSWORD` | the app-specific password |
| `APPLE_TEAM_ID` | your Team ID |

## Step 5: Build and download the signed installer
1. Repo → **Actions** → the build workflow → **Run workflow** (or push a commit).
2. When it finishes, download the artifact **`<Plugin>-macOS-Signed-Installer`**. It contains:
   - `<Plugin>-macOS-Installer.pkg`: **upload this to Gumroad**. It installs the VST3 to
     `/Library/Audio/Plug-Ins/VST3`, the AU to `/Library/Audio/Plug-Ins/Components` and the app to `/Applications`.
   - `<Plugin>-macOS-Manual-Install.zip`: the signed, notarized bundles for drag-and-drop installs.

## Step 6: Verify on a Mac before selling
Download the .pkg through a browser (so macOS marks it as downloaded), then:
```bash
spctl --assess --type install -vv ~/Downloads/<Plugin>-macOS-Installer.pkg
# expected: accepted   source=Notarized Developer ID
```
Double-clicking it should open the installer with no warning.

## Notes
- Re-upload the new files to Gumroad. Copies buyers already downloaded will keep showing the warning.
- The Developer ID certificate lasts 5 years. Notarized builds keep working after it expires.
- **Windows** shows a different warning (SmartScreen, "Windows protected your PC"). Removing it needs a
  Windows code-signing certificate, e.g. Azure Trusted Signing (~$10/month). The Apple account doesn't cover Windows.
- Linux has no equivalent warning.
