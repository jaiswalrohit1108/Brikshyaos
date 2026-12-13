import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAgricultureRecommendation } from "../js/agriculture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("crop guidance stays conservative across Terai, hill, and high-hill locations", () => {
  const locations = [
    { name: "Biratnagar, Morang", latitude: 26.4525, longitude: 87.2718, elevation: 74 },
    { name: "Kathmandu", latitude: 27.7172, longitude: 85.324, elevation: 1400 },
    { name: "Jumla", latitude: 29.2747, longitude: 82.1838, elevation: 2354 },
  ];
  for (const crop of ["Rice", "Maize", "Wheat", "Millet", "Potato", "Tomato", "Mustard", "Vegetables"]) {
    for (const location of locations) {
      const recommendation = buildAgricultureRecommendation({
        crop,
        location,
        weather: { weather: { elevation: location.elevation, forecast: [], historical: [] } },
      });
      assert.equal(recommendation.status, "Insufficient information");
      assert.equal(recommendation.elevationM, location.elevation);
      assert.equal(recommendation.bestPlantingDay, null);
      assert.match(recommendation.bestPlantingDayReason, /thresholds|soil-moisture/);
      assert.ok(recommendation.source.url.startsWith("https://"));
    }
  }
});

test("rice window is labelled as nursery preparation rather than a local transplanting order", () => {
  const recommendation = buildAgricultureRecommendation({
    crop: "Rice",
    location: { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 },
    weather: { weather: { forecast: [], historical: [] } },
    now: new Date("2026-05-01T00:00:00Z"),
  });
  assert.match(recommendation.plantingWindow, /national nursery-preparation period/);
  assert.match(recommendation.plantingWindow, /does not confirm suitability/);
});

test("weather summaries include only available numeric model values", () => {
  const recommendation = buildAgricultureRecommendation({
    crop: "Maize",
    location: { name: "Damak", latitude: 26.67, longitude: 87.7 },
    weather: {
      weather: {
        elevation: 91,
        fetchedAt: "2026-05-01T00:00:00Z",
        historical: [{ date: "2026-04-24" }],
        forecast: [
          { date: "2026-04-25", rainfallMm: 0, minimumTemperatureC: 19, maximumTemperatureC: 29 },
          { date: "2026-04-26", rainfallMm: 12, minimumTemperatureC: 17, maximumTemperatureC: 31 },
        ],
      },
    },
  });
  assert.equal(recommendation.elevationM, 91);
  assert.equal(recommendation.historicalDaysAvailable, 1);
  assert.equal(recommendation.forecastDaysAvailable, 2);
  assert.ok(recommendation.supportingConditions.some(value => value.includes("0.0–12.0 mm/day")));
  assert.ok(recommendation.supportingConditions.some(value => value.includes("17.0–31.0 °C")));
  assert.ok(recommendation.weatherRisks.some(value => value.includes("12.0 mm on 2026-04-26") && value.includes("not an alert")));
  assert.throws(() => buildAgricultureRecommendation({
    crop: "Maize",
    location: { name: "No coordinates", latitude: null, longitude: null },
  }), /Choose a Nepal location/);
});

test("Leaflet uses the policy-compliant OSM URL and guards map re-entry", async () => {
  const app = await fs.readFile(path.join(root, "js", "app.js"), "utf8");
  const earthquake = await fs.readFile(path.join(root, "js", "earthquake-monitor.js"), "utf8");
  const water = await fs.readFile(path.join(root, "js", "water-quality.js"), "utf8");
  const server = await fs.readFile(path.join(root, "server.mjs"), "utf8");
  assert.match(app, /https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/);
  for (const mapSource of [app, earthquake, water]) {
    assert.doesNotMatch(mapSource, /https:\/\/\{s\}\.tile\.openstreetmap\.org/);
    assert.match(mapSource, /https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/);
  }
  assert.match(app, /if \(mapEl\._brikshyaMap\)/);
  assert.match(app, /OpenStreetMap<\/a>/);
  assert.match(server, /"Referrer-Policy": "strict-origin-when-cross-origin"/);
});
