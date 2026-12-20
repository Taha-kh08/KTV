# Traffic and home screen clarity

## Intent

Make the connection screen understandable at a glance for a first-time VPN user. Make the active server name readable, show whether live traffic readings are arriving, and give upload and download rates enough visual weight to be noticed.

## Goals

- Present the active server as a roomy, readable information block with its name and endpoint.
- Make upload and download rates the leading metrics, with readable values and clear labels.
- Distinguish disconnected, connecting, waiting for traffic, live zero traffic, and an engine without traffic reporting.
- Add restrained activity traces and state transitions that communicate actual changes.
- Preserve English and Persian layouts, keyboard access, reduced motion, existing connection flows, and all themes.

## Non-goals

- Do not estimate or invent traffic values.
- Do not change routing, protocol selection, or connection semantics.
- Do not add a traffic history service or external dependency.
- Do not claim Xray traffic is live until the app has a real Xray counter source.

## Approaches

1. **Enlarge the existing labels only.** Smallest change, but it leaves zero traffic ambiguous and provides no useful feedback when a counter is unavailable.
2. **Make connection state and current rates a clear live readout.** Give the active server block more room, lead with upload/download, add truthful feed states, and use small rate traces that reflect received samples. This is the chosen approach because it improves visibility and comprehension without changing network behavior.
3. **Replace the home view with a full network dashboard.** Could add history charts and more controls, but expands scope and adds data interpretation the current app does not support.

## Visual direction

- Domain: consumer VPN desktop application.
- Audience and tone: everyday users; direct, calm, and legible.
- Mood: dependable.
- Motion depth: purposeful state and traffic feedback, with reduced-motion support.
- Layout family: asymmetric connection hero with a spacious server identity block; prominent upload/download readouts; quieter latency and server controls below.
- Reference anchor: restrained dark-tech instrument panel, using the app's existing shared theme tokens.

## Constraints and implementation calls

- Keep the existing Electron, vanilla JavaScript, and token-driven CSS architecture.
- Preserve current sing-box `/traffic` bytes-per-second values and display them without differencing.
- Xray currently has no traffic stats source; label that condition clearly instead of showing a misleading live zero.
- Treat connection state and received traffic events as separate facts. Show waiting until a real sample arrives.
- Keep all copy localized in English and Persian.

## Verification

Inspect the rendered English and Persian home views, confirm each traffic status is truthful, and check narrow layouts and reduced-motion behavior. Report any automated design gates that cannot run separately.
