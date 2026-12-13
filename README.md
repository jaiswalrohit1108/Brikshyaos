# Brikshya OS

A plain HTML/CSS/JavaScript sustainability information and community-engagement prototype for Nepal.

## Run locally

From the project directory, run:

```bash
python3 -m http.server 3000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:3000/` in a browser. Serve over HTTP rather than opening `index.html` directly because the shared JavaScript uses browser ES modules.

Start the local application and account API:

```bash
npm start
```

Optional secure administrator bootstrap (environment variables):

```text
BRIKSHYA_ADMIN_EMAIL=admin@example.org
BRIKSHYA_ADMIN_PASSWORD=replace-with-a-long-secret
```

Run the logic tests with:

```bash
node --test tests/core.test.mjs
```

## Prototype boundaries

- A local Node server and JSON persistence provide citizen, social-worker, and administrator account workflows. This is suitable for local demonstration, not production-grade identity or document security.
- Reports, photos, feedback, checklist progress, participation, language, theme, and account data are sensitive local prototype data. Citizenship documents must be moved to private object storage and protected by server policies for production.
- Earth Monitor uses Open-Meteo's modeled air-quality data and is explicitly not a verified ground-station feed. Water-quality measurements remain unavailable until a verified source is configured.
- Agriculture uses Open-Meteo forecasts plus rule-based guidance; soil measurements and official crop advisories are not fabricated.
- Disaster warnings remain explicit readiness guidance until an official DHM/BIPAD feed is integrated.
- The NEA tariff calculator is configurable and must be verified against the latest official NEA tariff and the customer's actual bill. It excludes taxes and service adjustments.
- Leaflet map tiles require internet access and are provided by OpenStreetMap.
