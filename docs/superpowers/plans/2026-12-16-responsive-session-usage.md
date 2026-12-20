# Responsive window and session usage

Scope: continue in this checkout and preserve all existing edits. No commit or push.

The window is resizable with a 480 × 600 minimum. At narrow widths navigation becomes a compact rail, panels stack, and content scrolls vertically. Keep window controls accessible in English and Persian. Use inline SVG icons and the existing theme tokens.

Place uploaded/downloaded session bytes below their matching live rates. The main process reads sing-box's cumulative uploadTotal/downloadTotal from /connections; never integrate rates against renderer timers. Reset on Connect, retain the last measured totals on disconnect, and restore them on renderer hydration. Unsupported cores show unavailable totals. Do not change routing or Discord privacy settings.

- [x] Add and run failing tests for cumulative counters and renderer layout.
- [x] Enable window resizing and make shell, home, and other views reflow.
- [x] Wire cumulative core counters through IPC to localized session rows with SVGs.
- [x] Run unit, renderer and isolated local-transfer checks; inspect screenshots and review changes.
- [x] Build a separate portable artifact and verify its contents without changing the running app.

Verification: 24 Node tests pass. The isolated real Electron main window resizes to 480×600, 800×640 and 1024×720 and enforces its minimum. The renderer passes 50 combinations (five pages, two languages, five viewport sizes), checking nested horizontal overflow, drawable SVGs, cumulative usage placement, vertical traffic fit and card overlap. Dial tests confirm continuous phase and speed transitions. The isolated sing-box E2E transfers 6 MiB in each direction and verifies authoritative byte counters, idle values, reload hydration, disconnect retention and reconnect reset.

Visual verification caught a defect missed by horizontal overflow checks: the Home grid compressed its traffic row, first clipping session text, then allowing Servers/WARP to overlap after the traffic card's minimum height was restored. Both cases were reproduced as failing tests. Content-sized grid rows and non-shrinking Home containers now let short windows scroll. The latest screenshot shows usage, graphs and hint inside the traffic card followed by a separate section gap.

Code review found an unsized Import button SVG; corrected with explicit token-based dimensions. Generic design contrast gate was attempted but skipped because its Playwright browser is missing; no general WCAG compliance claim. User store, system routing, app selection and RPC preferences were not changed by verification.

Self-evaluation: accuracy 4/5 (real counters and transfer evidence; general contrast gate unavailable); completeness 4/5 (all requested features covered, full theme matrix not visually inspected); clarity 4/5 (explicit session labels and separate rate/usage units; narrow labels can wrap); actionability 4/5 (separate portable artifact, requires exiting an older running instance); conciseness 4/5 (existing renderer and IPC conventions reused; large legacy renderer remains). Overall 4.0/5. Highest-value improvements are package/source identity verification and a final visual re-review of the overlap fix. The requested scope is satisfied by measured checks, with the contrast limitation stated explicitly.

## Round 3: launch and re-entrancy fixes

The portable artifact "does not launch". Reproduced with a real launch: the NSIS portable stub is an `asInvoker` process, but `KTG.exe` requests `requireAdministrator`. The stub runs the app with `ExecWait` (a raw CreateProcess); starting an admin-required exe from a non-elevated process is refused, the app never appears, and the stub exits 1. Fixed by setting the portable target's `requestExecutionLevel` to `admin` in package.json so the stub itself prompts via UAC before extracting and launching the app. Verified by re-reading both embedded manifests (KTG.exe: requireAdministrator, KTG-Portable: requireAdministrator) and by a real launch: the window appears and the stub stays alive.

Second bug: connect/disconnect were not serialized. The async `connect()` is long-running (variant probing, multi-second), and the tray/boot paths could call `connect()`/`disconnect()` while one was in flight, racing two cores on the same proxy port and corrupting the traffic session counter. Added a `lifecycle` promise queue (failure-proof via `.catch(() => {})`) and routed the public entry points (IPC handlers and tray menu) through `runConnect`/`runDisconnect`. `connect()` also gained a guard so a second call while `connecting`/`connected` is a no-op. Internal sequential chains (`disconnect(); connect();` after refresh/warp changes) already awaited and are unchanged.

Round 3 verification: 24 Node unit tests pass; the 50-combination renderer matrix, native-resize test, dial test and the real 6 MiB local-transfer E2E all pass; `node --check` is clean on main/preload/core/renderer. The rebuilt portable retains both manifest levels, and the asar's sources match the working tree.

## Round 4: empty UI after portable launch

User report: "the ui is not working like its empty". A clean launch of the packaged portable was inspected through the real main process with CDP: DOM and screenshot render correctly (Persian and English, including the real saved profile). Reproduced the actual defect by launching the portable a second time while an instance was running:

- electron-builder's portable stub extracts into a fixed build-time temp folder (`%TEMP%\<ksuid>`) and starts with `RMDir /r $INSTDIR`. A second launch (double-click while extracting, or relaunch while the first instance is in the tray) wipes/re-extracts that same folder underneath the running app.
- After the second stub exits, its `RMDir /r $INSTDIR` leaves the running instance's folder gutted: `icudtl.dat`, `*.pak`, `locales`, `snapshot_blob.bin`, `vulkan-1.dll` and `resources/app.asar.unpacked` (sing-box/xray/warp-plus/tun2proxy) are gone. The second `KTG.exe` logged `Invalid file descriptor to ICU data received` and exited; the running window can go blank and connecting fails because its binaries disappeared.

Fix: `build.portable.unpackDirName: true`. In electron-builder 26.18.0 the documented `false` value is mishandled by `NsisTarget` (`typeof unpackDirName === "string" || !unpackDirName` treats `false` as "generate a ksuid"); a truthy non-string skips `UNPACK_DIR_NAME`, so `portable.nsi` uses `$PLUGINSDIR\app`, which NSIS makes unique for every launch. Each launch therefore extracts into its own temp folder; a second launch hits the single-instance lock, raises the existing window via `second-instance`, and cleans up only its own folder.

Round 4 verification: rebuilt portable to a fresh output directory (`ktg-fix-016\KTG-Portable-0.1.6.exe`, 144,795,027 bytes, SHA-256 `83875e7bd23e2a4643cb2a15085f6c90e374fc0e2e05d813a596a6c92e5e2732`); inspected the running launch path (`%TEMP%\nshB06A.tmp\app\KTG.exe`, NSIS per-launch `$PLUGINSDIR`) and confirmed a second overlapping launch extracted elsewhere, exited via the single-instance lock and cleaned up only its own folder; the first instance kept all 86 files including `icudtl.dat` and `resources\app.asar.unpacked\bin\sing-box.exe`, and its UI still rendered (DOM 561 nodes, 39 icons, bridge present) after the second launch; closing it removed its temp folder. Both manifests still report `requireAdministrator`, every asar source matched the working tree, and the 24 Node unit tests plus `node --check` passed. Only `package.json` build config changed in this round, so the renderer/window/dial/E2E suites were not re-run against new application code.
