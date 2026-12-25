# HANDOVER — FIX 03 Facebook Extension & Native Planner
> Current state as of 2026-12-24 15:59 Asia/Ho_Chi_Minh (+07:00): BLOCKED for live Facebook handoff. The local MV3 POC and Edge smoke are complete; see the latest verified checkpoint at the end. Earlier sections are retained as history.

## Initial checkpoint (history; superseded by latest checkpoint below)

- FIX: `FIX 03 — FACEBOOK EXTENSION & NATIVE PLANNER`.
- Updated: 2026-12-24 14:18 Asia/Ho_Chi_Minh (+07:00).
- Active agent: Codex, current session. No other coding agent has been started by this session.
- Status: `IN_PROGRESS`.
- Project baseline: AI Marketing Office 3.1.6. Phase B has one completed Scheduler campaign, documented in `docs/TEST-REPORT.md` and `docs/V4-IMPLEMENTATION-STATUS.md`.

## Scope and user decisions

- Build a local Chrome/Edge Manifest V3 proof of concept that communicates only with the app’s loopback Backend and supports user-controlled handoff to Facebook Planner/Meta Business Suite.
- Do not require Meta Developers registration for the local Extension trial.
- Do not read Facebook cookies, session tokens, passwords, private account data, or call private Facebook APIs. Do not claim a Page is connected without evidence.
- In Kho Content, support choosing an approved post, Page profile, caption, image, and proposed time; open the official Facebook planning UI for the user to complete the action.
- A post is “scheduled on Facebook” only after a real confirmation is visible. An internal schedule is not Facebook confirmation.
- Prefer one image post for the live Planner check. Do not submit/schedule a real Facebook post until the user confirms the exact post, Page, and time.
- Keep official Meta API integration for a later authorized/eligible setup. Do not work on CRM or Messenger. Do not build another EXE unless a concrete app-code change requires it. Do not commit, push, publish source, delete user data, or deploy to the Internet.
- Preserve completed AI provider, Agent orchestration, Scheduler, Content, and Media functionality.

## Repository and runtime state at checkpoint

- Repository: `D:\Dự Án\AI-Marketing-Office`.
- Git branch: `main`.
- Working tree: already contains many modified/untracked files from FIX 01, FIX 01.1, and FIX 02, including the 3.1.6 implementation and reports. These predate FIX 03; no commit or push has been made. Do not reset or clean the tree.
- `browser-extension/` does not exist yet.
- `AGENTS.md` exists and contains the current product/security rules. `GEMINI.md` and `HANDOVER.md` did not exist at the start of FIX 03.
- Installed app baseline is 3.1.6. Backend listens on `127.0.0.1:39831` (process PID 30488 at the first FIX 03 inspection); verify again before any extension test.
- Previous 3.1.6 validation: 80/80 automated tests, lint, TypeScript, production build, installed desktop smoke, and Chrome UI smoke passed. One approved campaign completed via Scheduler; no Facebook post was made.

## Initial inspection checkpoint (history)

- Initial repo/working-tree inspection completed.
- Confirmed there is no `browser-extension/` directory, so no existing Extension implementation was found.
- Read `AGENTS.md`; confirmed `GEMINI.md` and `HANDOVER.md` were absent.
- No FIX 03 source implementation or browser install has been performed yet.

## Initial plan (history; superseded by latest checkpoint)

1. Inspect local app authentication, Content/Media APIs, CORS/Origin checks, approved-post states, and existing Facebook/Planner routes. Inspect Chrome/Edge extension packaging requirements already used by the repository.
2. Choose a loopback bridge that does not expose an app credential or Facebook credential. Keep extension host permissions narrow and avoid Facebook content scripts/DOM automation unless a reviewed official-use requirement justifies them.
3. Add/update this handover and the concise handover rules in `AGENTS.md` and `GEMINI.md` before the implementation checkpoint.
4. Implement a minimal MV3 POC for discovery/pairing and user-initiated Content → caption/poster handoff → official Planner navigation. Separate local schedule metadata from Facebook-confirmed state.
5. Run focused automated checks and a local Windows Chrome/Edge Extension test. Do not perform a live Facebook submission before explicit user confirmation of the exact post/Page/time.
6. Update `docs/FIX-03-FACEBOOK-EXTENSION.md` and the V4/master status with verified results and remaining blockers.

## Initial decisions and open questions (history)

- Must determine whether the app can securely allow an unpacked extension origin to make credentialed loopback requests. Do not weaken current Origin/session protections as a shortcut.
- Prefer no Facebook page scripts or permissions. The POC should stage material and open the official UI; the user remains in control of Facebook entry and scheduling.
- The currently configured `fpt-football` Page is a sample, not a verified real Facebook Page. The two 3.1.6 posts marked `ready_for_review` are not necessarily approved for publication, and their poster rights were marked `needs_check`; do not use them for live scheduling without those checks and user approval.
- Native Planner visual confirmation and a resulting Facebook schedule cannot be claimed without the user’s authenticated Page access and explicit confirmation.

## Files changed at initial checkpoint (history)

- None yet at this checkpoint. Record every subsequent create/edit/delete here as work proceeds.

## Build and test evidence at initial checkpoint (history)

- No FIX 03 build or test has run yet.
- The 3.1.6 baseline evidence above belongs to FIX 02 and must not be presented as Extension validation.

## Initial continuation instructions (history; latest steps are below)

1. Read this file, `AGENTS.md`, `GEMINI.md`, `docs/FIX-02-CHATGPT-AGENTS.md`, `docs/V4-IMPLEMENTATION-STATUS.md`, and the current `git status`.
2. Re-check that the 3.1.6 Backend is stable and no other agent is editing the same files before continuing.
3. Inspect Extension/browser APIs and the current app’s loopback auth before coding. Keep the 3.1.6 AI paths unchanged.
4. Update this file after analysis, each implementation milestone, each test stage, any blocker, and completion. Never add secrets, credentials, cookies, tokens, or `.env` content here.
5. If a real Facebook Planner submission is ready, present the post, Page, image, and exact time and wait for the user’s confirmation before clicking any action that schedules/posts it.


## Checkpoint — phân tích xong, trước khi triển khai (2026-12-24 14:23 +07:00)

- Đã đối chiếu Chrome Native Messaging và Microsoft Edge Native Messaging: host phải đăng ký manifest tại HKCU/HKLM, khai báo đúng Extension ID được phép; extension cần quyền `nativeMessaging`. Dùng bridge này để giữ nguyên kiểm tra Origin/session của Backend, không thêm CORS cho extension.
- Meta hướng dẫn Planner dùng để tạo, lên lịch và xem lịch bài. POC chỉ mở Meta Business Suite cho người dùng thao tác; không tự điền DOM hoặc tự bấm đăng/hẹn giờ. URL Planner cụ thể có thể thay đổi nên nút mở Business Suite dùng domain chính thức và hướng dẫn người dùng chọn Planner.
- Dữ liệu thật đang cài 3.1.6: 4 bài (3 `ready_for_review`, 1 `blocked`), 0 bài `approved`; 3 poster đều `needs_check`. `fpt-football` là hồ sơ local chưa xác minh Page thật. Vì vậy không thể chạy kiểm tra đăng/hẹn lịch Facebook thật trong trạng thái hiện tại.
- Thiết kế POC: extension chỉ có `nativeMessaging`, `clipboardWrite`, `downloads`, `storage`; không host permission Facebook, content script, cookie permission hay API Facebook. Native host dùng `desktop/protocol.mjs` để nhận session cục bộ và chỉ trả nội dung bài `approved`, metadata tối thiểu, cùng poster cỡ giới hạn. Không có lệnh ghi/schedule/publish.
- Hạng mục đang triển khai: tạo bridge, Extension popup và bộ đăng ký/unregister HKCU cho Chrome/Edge. Chưa cài hoặc chạy kiểm thử extension ở checkpoint này.
- Files thay đổi sau checkpoint trước: chỉ tài liệu này (đã bổ sung checkpoint); chưa có mã nguồn FIX 03.
- Nguồn đã rà soát: Chrome Native Messaging, Microsoft Edge Native Messaging và Meta Business Suite Planner. Chi tiết citation sẽ nằm ở báo cáo FIX 03.

## Latest checkpoint — implementation and verification (2026-12-24 14:55 +07:00)

- FIX: FIX 03 — Facebook Extension & Native Planner.
- Active AI Agent: Codex, current session. No parallel coding agent was started.
- State: BLOCKED for live Facebook handoff. Local POC implementation is complete; no eligible approved content/Page is available for live Planner validation.
- Goal/scope: local Windows MV3 extension for approved Content → caption/poster → manual Meta Business Suite/Planner handoff. No Meta Developer registration, Facebook publishing API, CRM, Messenger, Internet deployment, app EXE rebuild, commit or push.
- Completed: MV3 popup; local profile/Page selectors with explicit unverified labels; read-only Node Native Messaging helper using existing one-use ticket; small C# native host shim; installer/uninstaller for HKCU Chrome/Edge; approved-post/verified-image/time checks; test guide and FIX report. Extension cannot mark posts as Facebook-scheduled.
- Live local findings: installed AI Marketing Office is 3.1.6. Backend process 30488 remains reachable only on 127.0.0.1:39831. Host catalog returned 1 local Fanpage profile and 0 approved posts. Data store has 3 ready_for_review and 1 blocked; 3 posters have rights_status needs_check; fpt-football is not a verified real Facebook Page.
- Browser results: Edge 159.0.4402.78 disposable-profile popup smoke PASS, connected to Backend and correctly showed no approved content. Chrome 159.0.8154.113 automated sideload returned ERR_BLOCKED_BY_CLIENT because official Chrome 137+ removed command-line --load-extension; the user's regular Chrome profile was untouched. Manual Load unpacked in chrome://extensions remains the Chrome path.
- Facebook result: no Page/login/post/schedule was opened, no Graph/Meta request was made, and nothing was submitted. Caption/poster live handoff and Planner schedule confirmation remain BLOCKED until an approved post with verified poster rights and a real Page/time are available and the user confirms the exact action.
- Files created: browser-extension/manifest.json, native-host.mjs, native-host-launcher.cs, popup.html, popup.css, popup.js, install-native-host.ps1, remove-native-host.ps1, native-host.test.mjs, host-smoke.mjs, README.md; scripts/windows-extension-smoke.mjs; docs/FIX-03-FACEBOOK-EXTENSION.md; GEMINI.md.
- Files updated: AGENTS.md, HANDOVER.md, docs/V4-IMPLEMENTATION-STATUS.md.
- Decisions: use Native Messaging because the existing Backend rejects extension origins and its security checks should remain unchanged. The C# shim is required as the browser host executable; it reads Node/helper paths from a local sidecar config, verifies the Extension origin, forwards one bounded frame, and works without PowerShell/CMD at runtime. Only read APIs are used.
- Tests: unit 5/5 PASS; JavaScript syntax PASS; Manifest JSON PASS; PowerShell parser PASS; registered host integration PASS for both HKCU entries and one actual Backend catalog read; Edge UI PASS. Chrome automated popup not PASS as described above. No full npm test/lint/TypeScript/Vite build was run because no app/React/Backend code changed. No 3.1.7 installer build occurred.
- Git: branch main. Working tree remains dirty from earlier FIX 01/FIX 02 and 3.1.6 work; FIX 03 files are also uncommitted. No commit/push/reset/clean was performed.
- Runtime: Backend remains running as PID 30488 on loopback 39831. Native host registration and compiled shim remain in the Windows user's LocalAppData bridge folder. One-shot host processes exited. Isolated test profiles created by this session were removed after verifying their temp-root paths.
- User constraints to preserve: private repo; no secrets, cookies, passwords or session tokens; no private Facebook API; no fake connected Page; do not publish/schedule without exact user confirmation; keep internal schedule distinct from Facebook-confirmed state; never delete user data; no commit/push; preserve AI/Scheduler work; no app EXE rebuild unless necessary.
- Next AI Agent instructions:
  1. Read this latest checkpoint, AGENTS.md, GEMINI.md, docs/FIX-03-FACEBOOK-EXTENSION.md and docs/V4-IMPLEMENTATION-STATUS.md. Re-check source, Git status and runtime before edits.
  2. Do not repeat Edge host/Backend tests unless source or runtime changes.
  3. For Chrome 159, manually load browser-extension using chrome://extensions → Developer mode → Load unpacked in the intended profile. Do not use --load-extension in official Chrome; it is removed by design from Chrome 137 onward.
  4. Wait for the user to approve one exact post, verify its poster rights, identify a real Page and confirm its schedule time before any Facebook action. Until then leave the handoff blocked and do not update Facebook schedule status.
  5. Preserve the installed native host and Backend 3.1.6. Do not build an app EXE, commit, or push without a new user request.
 
## Final test checkpoint (2026-12-24 15:59 +07:00)

- Re-ran final focused checks: Extension unit suite 5/5 PASS; JavaScript syntax PASS; manifest JSON PASS; Windows PowerShell parser PASS.
- Re-ran registered Native Messaging smoke under the actual Windows user context: Chrome/Edge HKCU entries PASS; origin allowlist PASS; permissions constrained to nativeMessaging, clipboardWrite, downloads, storage; no host permissions or content scripts; Backend read returned 1 local Page profile and 0 approved posts; no Facebook requests or Backend writes.
- Re-ran Edge 159 temporary-profile UI smoke: PASS. Chrome 159 remains BLOCKED only for automated command-line sideload due Chrome 137+ behavior; no Chrome user profile changes occurred.
- Confirmed after testing: installed app 3.1.6; Backend PID 30488 reachable at 127.0.0.1:39831; registered shim/config remain in the user's LocalAppData; test profiles generated by this session were removed after path validation.
- No Facebook handoff, post or schedule was performed. No app EXE build, commit or push.
