# Brikshya OS — Architecture & Design

## Product and implementation

Brikshya OS is a static, client-side sustainability information and community engagement experience focused on Nepal. It uses plain HTML pages, one shared stylesheet, and ES modules with no build step, account, server, or database. User reports, feedback, interface preferences, and participation counts live in browser `localStorage`; uploaded report photos are stored as small browser-local data URLs. Leaflet with OpenStreetMap tiles powers maps, and Chart.js powers the dashboard visuals. The site must never imply that an illustrative sample is a live sensor feed or official alert.

### Files and routes

- `index.html`: public landing page and overview.
- `dashboard.html`: overview cards, air-data availability panel/chart, energy and waste example charts, map, and latest locally saved reports.
- `modules/earth-monitor.html`, `agriculture-hub.html`, `waste-management.html`, `energy-hub.html`, `climate-disaster.html`, and `community-hub.html`: six focused working modules.
- `reports.html`: submit and review reports.
- `about.html`: project background, objectives, and local feedback form.
- `css/style.css`: responsive design system, layout, dark/light themes, and accessible interaction states.
- `js/core.mjs`: pure rules/calculation functions that can be run in Node tests.
- `js/app.js`: shared page initialization, translations, local persistence, charts, maps, and UI behavior.
- `tests/core.test.mjs`: focused behavior tests (`node --test`).
- `manus-routes.json`: source route manifest for all site pages.
- `assets/nepal-terraced-hills.jpeg`: landing-page landscape image.

### Data and reliability boundaries

Weather examples and the agriculture rules engine are explicitly marked as demonstration scenarios. The weather adapter will be isolated so a future Open-Meteo client can replace the sample provider without changing the page contract. Air and water panels show no numeric reading unless a verified source is configured; their charts remain empty with a clear “no verified source connected” explanation. Energy and waste chart values are clearly identified as illustrative examples. Reports and feedback stay in the current browser and are not sent to an operator or shared with other devices. Disaster guidance is general preparedness information; live alerts are not connected, and users are directed to Nepal’s official DHM and BIPAD channels for current notices.

## Design direction

Three low-probability concepts were considered to force a distinct choice within the requested green / earth-tone direction:

1. **Himalayan Field Journal (0.08):** editorial field-note pages with annotated landscape photography and conservation stories.
2. **Civic Green Utility (0.06) — selected:** a trustworthy public-interest control room with a clear app shell, practical data cards, and restrained botanical cues.
3. **Terrace Commons (0.04):** community-first pages built around terraced contours, local activity, and warm hand-drawn motifs.

### Design Movement

Civic Green Utility blends contemporary civic-service design with an environmental monitoring console. The landing page is editorial and spacious; the dashboard is operational, scannable, and calm rather than resembling a generic analytics template.

### Core Principles

- Make trustworthy status and data provenance more prominent than visual flourish.
- Turn complex environmental systems into clear, actionable tasks.
- Keep community reporting welcoming, local, and easy to understand.
- Preserve usable contrast, predictable navigation, and touch-friendly controls across devices.

### Color Philosophy

Deep forest green signals stewardship and anchors navigation. Leaf green is a restrained action color; warm paper, clay, and river-stone neutrals keep the interface human and grounded. Status colors are reserved for status, not decoration. A dark theme uses deep charcoal-green surfaces rather than pure black.

### Layout Paradigm

A two-part experience: a full-width, asymmetric editorial landing page with a photo and overlapping information chips; then a compact, fixed-width navigation rail paired with a fluid workspace on application pages. Dashboard content alternates wide map/chart panels with compact metrics instead of repeating identical centered card grids. Mobile collapses the rail into an accessible menu.

### Signature Elements

- A simple SVG tree mark drawn from a trunk, branches, and a circular canopy.
- Fine contour-line borders and subtle leaf/river references in the background.
- Small provenance badges such as “Example data” and “No verified source” wherever a data status needs context.

### Interaction Philosophy

Buttons have clear labels and visible focus; maps and forms offer a direct path from observation to report. Save actions confirm locally and explain the device-only boundary. Language and theme choices persist in the browser. No interaction should imply an external submission, official notification, or user account.

### Animation

Use short, low-amplitude fades and upward entrances for page sections and hover transitions; respect `prefers-reduced-motion`. Avoid pulsing or motion on hazard indicators, and keep content usable when animations are disabled.

### Typography System

Use a clean sans-serif UI stack with system fallbacks, pairing a slightly expressive display face (prefer a system serif for large editorial headlines) with a highly legible sans-serif for labels, forms, and data. Nepali script uses Noto Sans Devanagari when available, followed by local sans-serif fallbacks. Keep body text at comfortable reading sizes and use tabular numerals for metrics.

### Brand Essence

**Positioning:** Nepal’s shared digital workspace for turning environmental awareness into practical local action. **Personality:** grounded, capable, hopeful.

### Brand Voice

Headlines are direct and place-aware; microcopy is honest about what is sample, verified, or unavailable. Example lines: “One platform. One planet. A sustainable future.” and “Good local decisions start with information people can trust.”

### Wordmark & Logo

Pair the “Brikshya OS” name with a custom inline SVG tree icon. Keep the mark legible at small sizes and use the same lockup in navigation and footer.

### Signature Brand Color

Forest canopy green `#174A36` is the ownable brand anchor, supported by a vivid leaf accent `#74A95A` and warm mineral neutrals.
