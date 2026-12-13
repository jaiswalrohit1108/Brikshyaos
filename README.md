# Brikshya OS

Nepal-focused sustainability workspace for six modules: Agriculture, Waste Management, Earth Monitor, Energy, Climate & Disaster, and Community.

## Requirements and startup

- Node.js 20 or newer. No package installation or build step is required.
- Copy `.env.example` to `.env` and run `npm start` from the project directory.
- The server listens on `127.0.0.1:3000` by default. Open `http://127.0.0.1:3000`.
- In development, the server creates `.data/brikshya-db.json` and a private encryption key automatically. Keep `.data` and `.env` private; neither belongs in a project ZIP or public repository.
- To share on a trusted local network, set `HOST=0.0.0.0`, permit the selected port on the private firewall profile, and share the computer's LAN address. This local HTTP setup is not suitable for public internet hosting.

## Development demo accounts

These fictional accounts are seeded automatically when `NODE_ENV` is unset or `development`. The login page retrieves and displays credentials only when the server reports development mode. Never use these accounts in production.

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@brikshya.demo` | `Admin@12345` |
| Citizen | `citizen@brikshya.demo` | `Citizen@12345` |
| Social worker | `worker@brikshya.demo` | `Worker@12345` |
| Government representative (demo referrals only) | `government@brikshya.demo` | `Government@12345` |

Social worker applications created through registration remain pending until an administrator reviews them.
The government representative account and its referral workflow are demonstrations only; they do not contact or represent any government agency.

## Configuration and security

- `.env.example` lists supported settings. The server loads `.env` without overriding environment variables already set by the host.
- `BRIKSHYA_DATA_KEY` must be a 32-byte key encoded as 64 hexadecimal characters in production. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Development creates `.data/private.key` if no key is configured; back it up securely because encrypted identity documents and photos require it.
- Production requires `NODE_ENV=production`, `BRIKSHYA_DATA_KEY`, and `BRIKSHYA_COOKIE_SECURE=true` behind an HTTPS reverse proxy. The built-in Node server does not terminate TLS.
- Set a unique `BRIKSHYA_ADMIN_EMAIL` and strong `BRIKSHYA_ADMIN_PASSWORD` in the production environment to create the first administrator; these values are never returned by the API.
- Passwords use Node's `scrypt`; sessions are random, HttpOnly, SameSite cookies; API role checks run on the server. Login attempts are rate-limited.
- Citizenship IDs, identity documents, and uploaded report photos are encrypted with AES-256-GCM at rest. Identity documents are returned only by administrator-authorized application-review APIs. Never submit genuine citizenship information to a demo deployment.
- The shared JSON database uses serialized writes and atomic replacement. It supports a single Node server instance; use a managed database and private object storage before multi-instance or public production deployment.
- Keep backups and encryption keys access-controlled. Define and follow a retention/deletion policy for identity documents before accepting real applicant data.

## Testing

```powershell
npm test
```

The test suite includes unit tests and HTTP integration tests for development account seeding, role-protected dashboard routes, shared report updates, encrypted uploads, government-demo referrals, DHM station and measurement handling, contribution verification/adjustments, leaderboard totals, production demo-account isolation, Agriculture API input validation, and conservative crop guidance across Terai, hill, and high-hill locations. It also checks the OSM tile URL/referrer policy. Integration tests use temporary databases and remove them after completion.

## Shared reports and contributions

- Approved citizens submit categorized reports with an optional Nepal map pin and a JPEG, PNG, or WebP photo. The server validates fields, category, location, and file signature.
- Citizens see their reports and status history. Approved social workers can view the shared queue and update only reports assigned to them. Administrators can assign work, change priority/status, review users, manage feedback, and approve worker applications.
- A report creates one pending contribution record and earns the configurable `Verified environmental report` award when an authorized worker or administrator resolves it. Reopening a report withdraws the award until it is resolved again; duplicate resolutions do not award points twice.
- Citizens can submit recycling, cleanup, and tree-planting contributions with optional photo evidence. Submissions earn no points until an administrator verifies them. Administrators can configure activity awards and make audited adjustments; same-day duplicate submissions are rejected.
- The leaderboard, point totals, contribution history, and point ledger come from server records. Browser storage is used for appearance, language, preparedness checklist, and sample campaign-join preferences—not as the report or account database.
- Dashboard aliases route users to their role-specific workspace and require an approved signed-in session. Government referral pages are available only to administrator and government-demo roles.

## Live data and limitations

- Open-Meteo Geocoding resolves Nepal locations; Open-Meteo Air Quality and Forecast APIs return modeled estimates, not monitoring-station measurements or official warnings.
- The Agriculture Hub uses `/api/agriculture/locations` for cached Nepal-only location search and `/api/agriculture/weather` for cached daily weather data. The weather route requests the previous seven days and next seven days from Open-Meteo, validates coordinates against the Nepal boundary, and reports modeled historical estimates separately from forecasts. Geocoding is cached for 24 hours, Open-Meteo for 45 minutes, DHM feeds for 15–30 minutes, and successful cache data is marked stale if refresh fails (maximum stale fallback is three cache periods). Public agriculture lookups are limited to 40 requests per IP per five minutes. A provider outage or rate limit is shown as unavailable; values are not synthesized.
- Open-Meteo is the primary location search; OpenStreetMap Nominatim is a fallback only when it fails or has no matching Nepal place. The fallback runs only after a user submits a search, identifies the application, serializes requests at no more than one per second, caches results, and displays OpenStreetMap contributor attribution in accordance with the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- The Agriculture Hub reads DHM's national bulletin and location-specific forecast. It shows a DHM location forecast only when its forecast cycle is within 36 hours and covers today or a later date; stale cycles are explicitly withheld from current guidance. The national bulletin is not a municipality-specific daily forecast, and neither feed is a historical station-observation record. DHM historical station data may require an authorized request or data access; see the [DHM data page](https://dhm.gov.np/pages/data).
- NARC's public crop suitability map supplies the Agriculture Hub's Maize and Wheat map overlays. The interface links to NARC's rice, wheat, maize, and tomato Best Management Practice pages, but does not infer a localized calendar or suitability for crops without verified district/elevation evidence. Rice's cited Baisakh/Jestha guidance is nursery preparation, not a local transplanting order. The hub reports **Insufficient information** and withholds a best planting day when crop-specific thresholds, local calendar, soil, or moisture evidence is missing. See the [NARC crop map](https://soil.narc.gov.np/crop/cropmap/) and [NARC Agro-met Advisory Bulletins](https://narc.gov.np/index.php/publication/agromet-bulletin).
- OpenStreetMap provides map tiles from its exact standard tile URL, `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, with visible attribution and a cross-origin referrer policy. The map uses normal interactive tile requests only; it does not bulk-download or prefetch tiles. The geoBoundaries/Open Data Nepal CC BY 4.0 boundary layer validates Nepal map pins.
- The Earth Monitor includes the Department of Hydrology and Meteorology's published water-station directory (44 locations), not a live readings feed. No measured value is inferred from a station location. Administrators can enter a sourced measurement and optional supporting document through the dashboard; entries are not independently verified, and supporting documents/correction history are admin-only.
- The Climate & Disaster module uses the public USGS earthquake catalog when available. It is not a Nepal NEMRC feed, earthquake early-warning service, or prediction system. DHM/BIPAD alert feeds, municipal waste schedules, and smart-meter data are not connected; the interfaces label these limits rather than inventing alerts or measurements.
- Government referrals are clearly labeled demonstration records and are never transmitted to official agencies.
- The Energy Hub fetches NEA's official scheduled-maintenance page and nine distribution-office contact pages through server routes (`/api/energy/nea/maintenance` and `/api/energy/nea/offices`). Schedules are cached for two minutes and contacts for 30 minutes; the page displays the last successful fetch and uses the cached result with a warning if a later request fails. An empty schedule is not evidence that power is available. These notices do not provide a verified live fault feed or confirmed restoration times.
- NEA's public contact directory supplies office names, phone numbers, and email addresses, but no verified street addresses, district fields, or building coordinates. The Energy Hub does not invent these values: district search is a text match over published names/notice details, and map pins are explicitly approximate town-level Open-Meteo geocoding results, not NEA facility coordinates or outage boundaries. NEA no-light contact numbers are linked directly for unplanned faults.
- Citizens may submit electricity outage, damaged-infrastructure, and other electricity reports. These are stored in the shared Brikshya report database and visible through existing role-based report endpoints; they are not sent to NEA. Electricity reports do not earn environmental contribution points.
- Appliance estimates use user-entered wattage, quantity, and daily hours to calculate daily, seven-day, and 30-day usage. They are estimates, not meter readings. The monthly estimate can be applied to the existing NEA bill calculator.
- The Energy Hub links to AEPC solar information and NEA sources for further research. Solar support, tariff status, hydropower availability, outages, and restoration information are not inferred where official current data is unavailable.
- The Energy Hub reads configurable domestic energy slabs and monthly service charges from `assets/nea-domestic-tariff.json`. It applies the 5A lifeline rule and compares the total estimated bills before and after a hypothetical reduction. NEA's currently linked PDF has a PDF creation date of 2022-01-24 and a server `Last-Modified` date of 2025-11-03; its effective date is not stated. The app discloses this uncertainty and excludes taxes/other charges, so confirm the current tariff and category against your latest bill.
- No external API keys are currently required. Map tiles and modeled weather/air feeds require internet access.
