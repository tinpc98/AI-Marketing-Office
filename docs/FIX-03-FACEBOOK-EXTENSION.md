# FIX 03 — Facebook Extension & Native Planner

Updated: 2026-12-24 (Asia/Ho_Chi_Minh, +07:00)

## Overall status: PARTIAL / BLOCKED for Facebook live handoff

The Manifest V3 proof of concept and its local read-only bridge are implemented. The Edge 159 disposable-profile UI test and the registered Chrome/Edge Native Messaging host test passed. No post was sent to Facebook.

A live Planner handoff is blocked because the installed 3.1.6 content store has no approved post, all three campaign posters still have rights_status = needs_check, and fpt-football is only an unverified local Fanpage profile.

## Implementation

- Added browser-extension as a Chrome/Edge Manifest V3 unpacked extension.
- Added a narrow Native Messaging host instead of adding chrome-extension origins to Backend CORS or changing the existing Origin/session gate.
- The installer registers the host for the current Windows user in both Chrome and Edge HKCU locations. A small C# shim is compiled locally from source because the host must be a Windows executable; it validates the extension origin and forwards one bounded binary frame to the Node helper.
- The Node helper uses the app's existing one-use HMAC ticket to obtain a short-lived local app session. The cookie stays inside the Node process and is never returned to the extension.
- The only host commands are ping, catalog, and prepare. They are read-only. The helper exposes only approved posts, local Fanpage profiles, captions, and verified small images. It has no publish, schedule, account, or Meta API command.
- The popup provides local Page-profile selection, an explicitly unverified browser-profile label, approved-post selection, caption copy, proposed time in +07:00, poster download, and Meta Business Suite navigation. It does not inspect or automate Facebook pages.
- Poster eligibility is limited to PNG/JPEG/WebP with rights_status = verified and size <= 512 KiB. Native Messaging output stays under the browser's 1 MiB host-message limit.
- Chrome/Edge browser profiles keep their own local label/selection through extension storage. This does not identify a signed-in Facebook account or verify Page access.
- The app's internal scheduled_at remains internal. The POC never writes Facebook scheduling status to Backend.

## Windows test results

| Test | Result | Evidence |
|---|---|---|
| Unit validation | PASS, 5/5 | Approved state, local Page match, poster rights/type/size, and fixed +07:00 conversion. |
| JavaScript syntax and Manifest JSON | PASS | node --check for host/popup/smoke scripts; manifest JSON parsed. |
| PowerShell syntax | PASS | Windows PowerShell parser accepted install/remove scripts. |
| Installed native host | PASS | host-smoke checked both HKCU registry entries, the stable Extension ID and the compiled shim; one framed catalog request reached the live Backend and returned 1 local profile and 0 approved posts. |
| Edge 159 popup | PASS | Isolated disposable profile loaded the popup, connected through Native Messaging to the installed 3.1.6 Backend, displayed fpt-football as unverified, and showed that there are no approved posts. |
| Chrome 159 popup | BLOCKED in the automated disposable-profile run | Official Chrome returned ERR_BLOCKED_BY_CLIENT for command-line sideload. Chrome 137 and later official builds removed --load-extension; manual Load unpacked through chrome://extensions remains the documented route. The user's regular Chrome profile was not modified and no manual Chrome UI install was performed. |
| Caption and poster handoff | BLOCKED by content readiness | The live catalog returned 0 approved posts; extension correctly disabled the handoff. Fixture tests exercised the validation rules only and are not a real content transfer. |
| Facebook Planner confirmation | BLOCKED | No real Page was verified and no eligible post was available. No Facebook tab, login, Page, post, or schedule was opened or changed. |

## Actual app and data state

- Installed app: AI Marketing Office 3.1.6.
- Backend: loopback 127.0.0.1:39831, PID 30488 at verification.
- Local content: 3 ready_for_review, 1 blocked, 0 approved.
- Campaign poster assets: 3, each rights_status = needs_check.
- Local Fanpage profile: fpt-football. It is not proof of a real Page or its permissions.
- The Edge smoke used a temporary browser profile, not the user's logged-in Facebook profile. The HKCU native host registration for Chrome and Edge remains installed for the current Windows user.

## Automatic scope and remaining limits

Meta's official Business Suite material describes Planner as a place to create, schedule, and review content. The POC only stages local materials and opens the official Business Suite home. The user must manually choose a real Page, upload the downloaded poster, paste caption, choose time, and inspect Planner for confirmation. There is no DOM automation, private Facebook API, session credential access, or automatic schedule confirmation.

The next live test requires:
1. User review/approval of one exact post in Kho Content.
2. Poster rights changed to verified after the owner confirms the asset is usable.
3. User confirmation of the exact real Page and time.
4. Chrome manual Load unpacked or Edge extension load in the user's intended profile.
5. User completes scheduling in Meta Business Suite and checks the result. Until then the app must continue to show Facebook scheduling as unconfirmed.

## Build, Git and services

- No app source, React UI, Backend, database, or campaign output was changed by FIX 03.
- No 3.1.7 EXE or app installer was built. The only local executable compiled is the separate C# Native Messaging shim under the app LocalAppData bridge folder.
- No full application test/lint/TypeScript/build run was performed because the change is Extension-only. The focused checks above passed.
- Branch is main. No commit or push was made. Existing FIX 01/02 working-tree changes remain alongside FIX 03 additions.
- Backend 3.1.6 remains running on 127.0.0.1:39831. Native host processes are one-shot and exited after requests. The smoke browser used and closed a temporary Edge process; no Facebook process or session was launched.

## Official references

- [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
- [Microsoft Edge Native Messaging](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging)
- [Meta Business Suite Planner learning material](https://business-auth.facebook.com/business/learn/lessons/introduction-meta-business-suite?locale=en_GB)
- [Chrome 137 release notes: removal of the official Chrome --load-extension switch](https://storage.googleapis.com/support-kms-prod/t9aUsJ9mJCKw4lhFDVob5hVZ8GrgnC1ZLqkq#page=7)