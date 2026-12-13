# Brikshya OS — Product Requirements

## Purpose

Create a responsive, accessible website for a Nepal-focused integrated digital ecosystem for environmental sustainability. Use the product name **Brikshya OS** everywhere. The subtitle is “An Integrated Digital Ecosystem for Sustainable Development”; the tagline is “One Platform. One Planet. A Sustainable Future.” Categories: Environmental Sustainability, Artificial Intelligence, Smart Technology, and Digital Innovation.

The product connects environmental information, resource management, community participation, and sustainable-development guidance. Nepal has rich forests, rivers, fertile land, biodiversity, and renewable-energy potential, while facing climate change, environmental degradation, resource inefficiency, waste challenges, agricultural difficulties, and natural disasters.

## Required pages

1. Landing page: hero with name/tagline, introduction, six problem cards, six solution links, objectives, and dashboard call to action.
2. Dashboard: overview cards, air-quality / energy / waste charts, interactive Nepal map with report markers, and recent community reports.
3. Six modules, each as a separate page: Earth Monitor, Agriculture Hub, Waste Management, Energy Hub, Climate & Disaster, and Community Hub.
4. Community reports: type, location, description, optional photo, map pin, and list of locally saved submissions.
5. About page: background, objectives, and feedback/contact form.

## Module behaviors

- **Earth Monitor:** air/water quality only when verified data is available; otherwise show a clear data-unavailable notice. Include forest/biodiversity context, environmental issue reporting, a map, and pollution awareness.
- **Agriculture Hub:** weather-based recommendations, crop information, soil/water guidance, irrigation rules, and agricultural risk awareness. Use clearly labelled sample weather data and keep an adapter point for a real service such as Open-Meteo. Rain should prompt irrigation delay where appropriate.
- **Waste Management:** waste issue reporting, searchable organic/recyclable/hazardous segregation guide, recycling information, collection-issue reporting, and cleanliness participation.
- **Energy Hub:** clearly labelled example consumption information, saving recommendations, renewable-energy awareness, efficiency tips, and an editable simple savings calculator.
- **Climate & Disaster:** general preparedness guidance and an interactive checklist; explain that live warnings are not connected and point users to official Nepal warning channels.
- **Community Hub:** report creation, local problem identification, awareness campaigns, participation tracking, feedback, and suggestions.

## User experience and visual design

Use a clean, modern green / earth-tone palette, rounded cards, subtle motion, and dark/light modes. The site must be mobile-first and responsive, use semantic HTML and ARIA labels, provide visible keyboard focus and strong contrast, and respect reduced-motion preferences. Include a simple SVG tree logo and the tagline in the footer. Add an English / नेपाली toggle for main navigation and headings.

## Technology and data boundaries

Use plain HTML, CSS, JavaScript, and the existing Node.js HTTP backend with no build step. Include separate login and registration pages. Shared accounts, reports, feedback, worker applications, and verified contribution points persist in the server database; use browser storage only for interface preferences and sample campaign joins. Enforce role permissions in server APIs and encrypt citizenship details and uploaded documents at rest. Demo credentials and demo seeding are development-only. Label modeled/example data and do not show invented air or water measurements; when no verified source is configured, present a clear absence notice.

## Acceptance checks

- Every required page and six module routes load directly, are linked in the sidebar, and appear in `manus-routes.json`.
- Approved citizens can submit reports to the shared server, add a Nepal map pin and optional photo, and track status changes.
- Workers can view the shared queue and update only assigned reports; administrators can assign reports, set priorities, manage users/applications/feedback, and view system statistics.
- Verified report points and the leaderboard are calculated from server-side records; repeated resolution updates do not duplicate points.
- Waste search/filter, agriculture rules, energy calculator, theme toggle, and English/Nepali navigation/headings operate.
- Air/water show no measurements without a verified source; the unavailable status is visible. Sample weather and energy/waste charts have explicit demo labels.
- Dashboard maps are centered on Nepal and show saved report markers; map-pin selection can populate a report location.
- Layout remains usable at mobile widths; controls have labels/focus styles; reduced motion is respected.
- Pure rules/calculation functions have focused persistent automated tests.
