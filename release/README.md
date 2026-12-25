# AI Marketing Office releases

## Windows 3.1.6 x64 — FIX 02 corrective release (installed)

- Installer: [AI-Marketing-Office-3.1.6-win-x64.exe](AI-Marketing-Office-3.1.6-win-x64.exe)
- Size: 23,694,460 bytes
- SHA-256: `9f1d0e0560d47b250e5e65825450333e2b6862b7edb3aaf5cf56b5d46a536b7d`
- Backup before install: `backup-20261224T060801Z-f72da0`, 15 files, manifest/hashes verified.
- Verification: 80/80 automated tests, lint, TypeScript, Vite build, NSIS x64/checksums; installed desktop and Chrome UI checks pass.
- The UI retained the current ChatGPT account and saved `gpt-6.3-astra`. One approved three-post campaign ran through Scheduler; two posts await review and one is blocked pending verified FPT Play details. Three template-rendered PNGs are in Media.
- Facebook remains BLOCKED by Meta. No post/message was sent, no paid API used, no Internet deployment or repository publication.
- Signature: unsigned; local artifact only.

## Windows 3.1.5 x64 — corrective build superseded

- Installer: [AI-Marketing-Office-3.1.5-win-x64.exe](AI-Marketing-Office-3.1.5-win-x64.exe), 23,697,008 bytes, SHA-256 `4a6512bc1fcad15939a3dc93d238ac8f5abb2915f63e4d324761b2d7fc6c3ca5`.
- Installation revealed that the payload omitted `desktop/codex-provider.mjs`, preventing Backend startup. Fixed in 3.1.6.
- Signature: unsigned; local artifact only.

## Windows 3.1.4 x64 — FIX 02 corrective build (superseded)

- Installer: [AI-Marketing-Office-3.1.4-win-x64.exe](AI-Marketing-Office-3.1.4-win-x64.exe)
- Size: 23,690,921 bytes
- SHA-256: `c01951b2a75eac02626b88cc62b897a941a114878c92d4bde1c09169353f3a4e`
- Verification: 79/79 automated tests, lint, TypeScript, Vite production build and Windows x64 PE/checksum validation pass. Vite reports a 516.76 kB minified chunk warning.
- Fix: initialize the visible fallback model into UI state and save it when no default existed. Backup before next upgrade: `backup-20261224T044913Z-f582ef` (15 files, hashes verified).
- This artifact was superseded by 3.1.5/3.1.6 after installed UI tests found production model persistence and packaging issues. The user-approved campaign was later run on 3.1.6.
- Facebook live remains BLOCKED by Meta. No repository publication or Internet deployment.
- Signature: unsigned; local artifact only.

## Windows 3.1.3 x64 — FIX 02 (historical install)

- Installer: [AI-Marketing-Office-3.1.3-win-x64.exe](AI-Marketing-Office-3.1.3-win-x64.exe), 23,693,564 bytes, SHA-256 `d4f4e64d978892c81f34a587bb0b5e5e8a45f3973c26ac530086880f8b750ba7`.
- Installed after user approval and backup verification. `npm run test:desktop` PASS: Backend v3.1.3, Codex CLI 0.172.0 authenticated, 9 model and 2 usage windows, startup/publishing/scheduler configured false.
- Chrome headless rendered ChatGPT/model/quota UI. Interaction found a model-save fallback bug when no model had been persisted; fixed in 3.1.4.
- Did not start OAuth, log out, switch accounts, run campaign or call Facebook.
- Signature: unsigned; local artifact only.

## Windows 3.1.2 x64 — V4 Phase A/B

- Installer: [AI-Marketing-Office-3.1.2-win-x64.exe](AI-Marketing-Office-3.1.2-win-x64.exe)
- Size: 23,681,530 bytes
- SHA-256: `ca9631f24bafa1fc02551918806bf165fe05ca63feda5d816e7c9192e5d1e04d`
- Verification: Windows x64 PE check, sidecar and `SHA256SUMS` pass. `npm test` 72/72, lint, TypeScript/Vite build, installed desktop smoke and Chrome headless UI smoke pass.
- Installed after user authorization and backup verification. Codex CLI 0.172.0 ready; live probe returned 9 models and 2 usage windows. Publishing and Scheduler remain off.
- Facebook live remains BLOCKED by Meta. No Internet deployment or repository publication.
- Signature: unsigned; local artifact only.

## Windows 3.1.1 x64 — FIX 01.1

- Installer: [AI-Marketing-Office-3.1.1-win-x64.exe](AI-Marketing-Office-3.1.1-win-x64.exe)
- Size: 23,680,761 bytes
- SHA-256: `205278ee155791cb6b80f4b8cbdcc4f4115819bc023f0a2d95543b66d57d19f9`
- Checksums: [SHA256SUMS](SHA256SUMS) and [sidecar](AI-Marketing-Office-3.1.1-win-x64.exe.sha256) verified.
- Verification: `npm test` 71/71, lint, TypeScript, Vite production build and NSIS release build passed.
- Windows browser render: Chrome 159 headless/CDP under Admin showed the wizard from the installed 3.1.1 service and authenticated local API. No account/Page connection was present.
- Install/upgrade smoke: PASS after user approval. 3.1.1 installed, shortcuts point to the launcher, Backend/Codex CLI checked, startup off; synthetic DPAPI credential recovered after service restart and removed. Pre-upgrade backup: `backup-20261224T012909Z-be0722`.
- Data preservation: all 15 backed-up files remain present; 14 hashes unchanged. The only changed file was the expected Meta connection schema 1 → 2 migration with zero accounts/Pages.
- Facebook Live: BLOCKED because Meta App/callback/developer role are not available. No real connection or post was attempted.
- Signature: unsigned; local artifact only, not published.

## Windows 3.1.0 x64

- Installer: [AI-Marketing-Office-3.1.0-win-x64.exe](AI-Marketing-Office-3.1.0-win-x64.exe)
- Size: 23,679,472 bytes
- SHA-256: `301fa00d798b81ba8af3568af2088308614c3831e7d0bb7b5faddf4e7ec1fe99`
- Checksum files: [SHA256SUMS](SHA256SUMS) and [sidecar](AI-Marketing-Office-3.1.0-win-x64.exe.sha256)
- Verification: Windows x64 PE and checksum checks passed. `npm test` 68/68, lint, TypeScript and Vite production build passed.
- Install smoke: not run; current 3.0.3 installation was left intact.
- Signature: unsigned; no Authenticode claim.

The installer was built locally and is ignored by Git. It has not been installed or published to the Internet.
## Windows 3.0.3 x64

- Installer: [AI-Marketing-Office-3.0.3-win-x64.exe](AI-Marketing-Office-3.0.3-win-x64.exe)
- Size: 23,631,534 bytes
- SHA-256: `74c71aee54a1297716d7f2bc81588f5bc0e818d2fa6c03f45bb6b3520b30b5ce`
- Checksum: [3.0.3 sidecar](AI-Marketing-Office-3.0.3-win-x64.exe.sha256). `SHA256SUMS` tracks the current 3.1.0 build.
- Build: NSIS 3.13, per-user install under `%LOCALAPPDATA%\Programs\AI Marketing Office`. The NSIS bootstrap is x86; its Node.js and dependency payload is win-x64.
- Verification: PE/architecture check, checksum check, install test, Desktop and Start Menu shortcuts, loopback service, official Codex CLI health, startup preference toggle and actual Chrome app-window launch.
- Signature: unsigned; no Authenticode claim.

The EXE is ignored by Git and is kept locally for install verification. Do not interpret the local artifact as an Internet release. Older Ubuntu packages and their test reports are historical and are not part of the 3.0.3 release.

See [Windows install guide](../docs/INSTALL-WINDOWS.md), [test report](../docs/TEST-REPORT.md), and [user guide](../docs/USER-GUIDE.md).
