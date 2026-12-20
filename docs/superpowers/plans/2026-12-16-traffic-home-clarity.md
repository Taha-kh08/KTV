# Traffic and Home Clarity Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the active server and live upload/download rates easy to notice and understand.

**Architecture:** Preserve Electron IPC and the sing-box rate stream. Add renderer-side feed state and bounded sample history, then reshape the existing home screen using the existing CSS token layer. Identify engines without a rate source honestly.

**Tech Stack:** Electron, vanilla JavaScript, HTML, CSS custom properties.

**Spec:** `docs/superpowers/specs/2026-12-16-traffic-and-home-clarity-design.md`

## Global Constraints

- Preserve current sing-box `/traffic` bytes-per-second values and display them without differencing.
- Do not estimate or invent traffic values.
- Keep copy localized in English and Persian.
- Preserve connection flows, themes, keyboard access, and reduced-motion behavior.
- Xray currently has no traffic stats source; label that condition clearly instead of showing a misleading live zero.

## Review Focus

- No sample received yet: show a waiting state rather than implying a live zero.
- Real zero-valued samples: show zero rate while still indicating that the feed is live.
- Xray selected: explain that rate reporting is unavailable for this engine.
- RTL and long server names: keep the name and endpoint readable without clipping the entire active server block.
- Reduced motion: keep rate values and status understandable without animated traces.

---

### Task 1: Truthful traffic readout

**Files:** `renderer/app.js`, `renderer/index.html`, `renderer/console.css`.

- Add localized feed states for disconnected, connecting, waiting, live, and unavailable.
- Track sample receipt separately from rate value and retain a bounded recent history for upload/download traces.
- Drive visible trace bars only from received samples; suppress their animation when reduced motion is requested.
- Reserve the Xray unavailable state rather than rendering it as live zero.

**Review:** Ensure status labels do not claim live readings before a sample, and a received zero is distinct from no sample.

### Task 2: Active server and home composition

**Files:** `renderer/app.js`, `renderer/index.html`, `renderer/console.css`.

- Render the active server name and endpoint as a spacious, readable block rather than a narrow pill.
- Give upload and download readouts primary visual weight and keep latency secondary.
- Improve spacing, focus/hover/disabled/loading feedback, and restrained connecting/connected state transitions using existing tokens.
- Preserve responsive English and Persian layout behavior.

**Review:** Check a long name, disconnected/connecting/connected states, both directions, narrow width, RTL, and reduced motion.
