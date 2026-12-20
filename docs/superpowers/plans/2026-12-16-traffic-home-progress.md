# Progress — traffic home clarity

- [x] Task 1: truthful traffic readout and meaningful regression coverage.
- [x] Task 2: spacious active server, visible rates, purposeful motion, English/Persian layout.
- [x] Verify real upload/download, idle, disconnect/reconnect and renderer checks; review changes.

Ruling: work in the existing restore/v0.1.5 checkout, preserving its uncommitted changes — this is the requested baseline. Do not commit or move user changes.

Pre-flight: both tasks share existing home markup; keep IDs used by preload and UI tests. Traffic availability must describe the running core, not a saved engine preference (Xray selected without TUN still uses sing-box).

Evidence: the new traffic UI checks failed before implementation (missing feed states and only 53 px server height), then passed after the change. All 18 node tests pass. The real isolated sing-box app transferred 6 MiB in each direction with visible rates around 1.3 MB/s and passed idle/disconnect/reconnect checks.

Dial timing investigation: native hidden-window rAF timestamps occurred about 1000 ms apart despite backgroundThrottling=false; showing a non-focusable native window produced no rAF frames in this desktop session. This invalidates an 850 ms wall-clock assertion in that setup. Use an Electron offscreen compositor at 60 fps so animation tests measure actual rendered frames. Production ramp timing has not been stretched to satisfy the test.

Generic design kit overflow/reduced-motion gates: blocked because system Chrome and bundled Chromium are absent. Targeted real Electron layout checks pass at 544, 784 and 1008 CSS px; explicit Electron OS/app reduced-motion assertions are included instead. No general WCAG compliance claim.

Final review: fresh code reviewer found the default animation setting forced motion despite OS reduced motion. Reproduced with the real renderSettings startup path (RED), then changed enabled animation mode to auto so OS preference applies. No explicit override setting is introduced. Existing off/force CSS conventions remain usable by test fixtures.

Offscreen dial verification passed: measured start212deg/end571.64deg at99.9% of cycle, connecting rate4, connected rate0.8 within850ms, unchanged phase. The cause of the old slow-test failure was occluded-window compositor throttling, not a longer application ramp.

Final verification: syntax checks, 18 Node tests, traffic UI checks, dial UI checks, real sing-box traffic E2E and scoped `git diff --check` passed. Portable packaging completed at `C:\Users\arad\AppData\Local\Temp\opencode\ktg-ui-review-016\KTG-Portable-0.1.6.exe` (144,789,082 bytes; SHA-256 `2B11BF6C81BBC16ADE6EFC969B00ACB1A4F28CFDD66D9EA4B04B852FCD0F0D1B`). All 10 checked packaged application files match the working sources. Elevated selected-app TUN routing remains unverified; friend-specific titlebar overlap remains unreproduced. No commit or push performed.
