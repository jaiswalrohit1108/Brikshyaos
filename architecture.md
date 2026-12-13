# Brikshya OS — Architecture & Design

## Product and implementation

Brikshya OS is a Nepal-focused sustainability workspace with a plain HTML/CSS/ES-module frontend and a small Node.js HTTP backend. The backend persists shared accounts, reports, feedback, social-worker applications, notifications, and contributions in `.data/brikshya-db.json`, with serialized atomic writes. Theme, language, preparedness checklist, and sample campaign-join preferences may use browser `localStorage`; it is not the report or account database. Leaflet with OpenStreetMap tiles powers maps, and Chart.js powers dashboard visuals. Never imply modeled or illustrative information is a live sensor feed or official alert.

### Files and routes

- `index.html`: public landing page and overview.
- `login.html`, `register.html`: role-aware sign-in and separate citizen/social-worker registration.
- `dashboard.html`: account workspace with citizen, worker, and admin dashboards plus environmental context and shared report map.
- `modules/earth-monitor.html`, `agriculture-hub.html`, `waste-management.html`, `energy-hub.html`, `climate-disaster.html`, and `community-hub.html`: six focused working modules.
- `reports.html`: citizen report submission and authorized report tracking.
- `about.html`: project background, objectives, and authenticated feedback form.
- `css/style.css`: responsive design system, layout, dark/light themes, and accessible interaction states.
- `js/core.mjs`: pure rules/calculation functions that can be run in Node tests.
- `js/app.js`: shared page initialization, account forms, role workspaces, charts, maps, and UI behavior.
- `server.mjs`: secure session/API routes, role checks, encrypted uploads, development account seeds, and shared JSON persistence.
- `tests/core.test.mjs`, `tests/server.integration.test.mjs`: calculation and API integration tests (`npm test`).
- `manus-routes.json`: source route manifest for all site pages.
- `assets/nepal-terraced-hills.jpeg`: landing-page landscape image.

### Data and reliability boundaries

Open-Meteo supplies modeled air and forecast context; these are not station measurements or official alerts. Water-quality measurements, verified DHM/BIPAD alert feeds, municipal waste schedules, and a live NEA tariff API are unavailable. The Energy Hub uses configurable assumptions based on the linked 2022 NEA consumer tariff and requires user verification. Do not invent missing data.

Password hashes use `scrypt`; identity IDs, identity documents, and report photos are encrypted at rest with AES-256-GCM. API routes enforce roles server-side. The development JSON store is for a single Node process; use a managed database and private object storage before multi-instance production. Production requires an operator-managed encryption key and HTTPS reverse proxy.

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
