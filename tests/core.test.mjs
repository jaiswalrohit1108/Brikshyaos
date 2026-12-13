import test from "node:test";
import assert from "node:assert/strict";
import { calculateEnergySavings, calculateNeaDomesticBill, createReportRecord, getAgricultureAdvice } from "../js/core.mjs";

test("heavy sample rainfall recommends delaying irrigation", () => {
  assert.equal(getAgricultureAdvice(30).level, "heavy-rain");
  assert.match(getAgricultureAdvice(30).recommendation, /Delay irrigation/);
});

test("moderate rain and moist soil use cautious irrigation guidance", () => {
  assert.equal(getAgricultureAdvice(12, 75).level, "some-rain");
  assert.equal(getAgricultureAdvice(0, 70).level, "dry-forecast-moist-soil");
});

test("invalid rainfall and soil moisture are rejected", () => {
  assert.throws(() => getAgricultureAdvice(-1), /non-negative/);
  assert.throws(() => getAgricultureAdvice(1, 101), /between 0 and 100/);
});

test("energy calculator estimates costs and savings from editable assumptions", () => {
  assert.deepEqual(calculateEnergySavings(100, 12, 15), {
    monthlyCostNpr: 1200,
    savedKwh: 15,
    savingsNpr: 180,
    projectedCostNpr: 1020,
  });
});

test("energy calculator rejects negative usage and out-of-range percentages", () => {
  assert.throws(() => calculateEnergySavings(-1, 12, 15), /zero or more/);
  assert.throws(() => calculateEnergySavings(100, 12, 101), /between 0 and 100/);
});

test("NEA domestic 5A minimum and slab charges are calculated", () => {
  const tariff = {
    minimumCharge: 50,
    minimumKwh: 20,
    slabs: [
      { from: 0, to: 20, rate: 0 },
      { from: 21, to: 30, rate: 6.5 },
      { from: 31, to: 50, rate: 8 },
    ],
  };
  assert.equal(calculateNeaDomesticBill(15, tariff).baseCharge, 50);
  assert.equal(calculateNeaDomesticBill(25, tariff).baseCharge, 32.5);
  assert.equal(calculateNeaDomesticBill(35, tariff).baseCharge, 105);
});

test("report records normalize text and accept an optional Nepal map pin", () => {
  const report = createReportRecord({ type: "Waste", location: "Lalitpur", description: "Missed pickup near a public market.", latitude: "27.6644", longitude: "85.3188", id: "report-1", createdAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(report.location, "Lalitpur");
  assert.equal(report.latitude, 27.6644);
  assert.equal(report.longitude, 85.3188);
  assert.equal(report.photo, null);
});

test("report validation rejects missing descriptions and incomplete coordinates", () => {
  assert.throws(() => createReportRecord({ type: "Waste", location: "Kathmandu", description: "Too short" }), /at least 10/);
  assert.throws(() => createReportRecord({ type: "Waste", location: "Kathmandu", description: "A valid description", latitude: "27.7" }), /Both map coordinates/);
});
