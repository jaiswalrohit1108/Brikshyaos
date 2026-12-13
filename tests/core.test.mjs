import test from "node:test";
import assert from "node:assert/strict";
import { calculateApplianceUsage, calculateEnergySavings, calculateNeaDomesticBill, createReportRecord, getAgricultureAdvice } from "../js/core.mjs";
import { parseNeaMaintenanceHtml, parseNeaOfficeHtml } from "../js/energy-data.mjs";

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

test("appliance estimates calculate daily, weekly, and monthly kWh", () => {
  const estimate = calculateApplianceUsage([
    { name: "LED lamp", watts: 10, quantity: 4, hoursPerDay: 5 },
    { name: "Rice cooker", watts: 700, quantity: 1, hoursPerDay: 1.5 },
  ]);
  assert.equal(estimate.dailyKwh, 1.25);
  assert.equal(estimate.weeklyKwh, 8.75);
  assert.equal(estimate.monthlyKwh, 37.5);
  assert.equal(estimate.appliances[0].monthlyKwh, 6);
  assert.equal(calculateApplianceUsage([]).monthlyKwh, 0);
});

test("appliance estimates reject invalid quantities and daily hours", () => {
  assert.throws(() => calculateApplianceUsage([{ watts: 100, quantity: 0, hoursPerDay: 2 }]), /quantity/);
  assert.throws(() => calculateApplianceUsage([{ watts: 100, quantity: 1, hoursPerDay: 25 }]), /hours per day/);
  assert.throws(() => calculateApplianceUsage([{ watts: 100000, quantity: 2, hoursPerDay: 24 }]), /100,000 kWh/);
});

test("NEA maintenance parser preserves scheduled windows and source details", () => {
  const html = `<table><tr><th>S.N</th><th>Province</th><th>DCS Name</th><th>Feeder Name</th><th>Area</th><th>From</th><th>To</th><th>File</th><th>Details</th><th>Published Date</th></tr>
    <tr><td>1</td><td>Bagmati Province</td><td>Maharajgunj Distribution Center</td><td>Feeder A</td><td>Ward 4 &amp; Ward 5</td><td>2026-12-14 10:00:00</td><td>2026-12-14 16:00:00</td><td><a href="/files/notice.pdf">PDF</a></td><td>Line&nbsp;maintenance</td><td>2026-12-08</td></tr></table>`;
  const [notice] = parseNeaMaintenanceHtml(html);
  assert.equal(notice.province, "Bagmati Province");
  assert.equal(notice.affectedArea, "Ward 4 & Ward 5");
  assert.equal(notice.scheduledEnd, "2026-12-14T16:00:00+05:45");
  assert.equal(notice.details, "Line maintenance");
  assert.equal(notice.noticeUrl, "https://nea.org.np/files/notice.pdf");
  assert.throws(() => parseNeaMaintenanceHtml("<main>No schedule table</main>"), /expected schedule table/);
});

test("NEA office parser extracts published contacts without inventing addresses", () => {
  const html = `<table><tr><th>S.N.</th><th>Office Name</th><th>Office Chief Name</th><th>Number</th><th>Mail Address</th></tr>
    <tr><td>1</td><td>Damak Distribution Center</td><td>Public Officer</td><td>9852682797</td><td>damak@nea.org.np</td></tr></table>`;
  const [office] = parseNeaOfficeHtml(html, "Koshi Province");
  assert.equal(office.officeName, "Damak Distribution Center");
  assert.equal(office.phone, "9852682797");
  assert.equal(office.email, "damak@nea.org.np");
  assert.equal(office.streetAddress, null);
  assert.equal(office.district, null);
});

test("NEA domestic tariffs apply the 5A lifeline, progressive slabs, and service charges", () => {
  const tariff5A = {
    lifelineThresholdKwh: 20,
    slabs: [
      { from: 0, to: 20, rate: 0, lifelineRate: 3 },
      { from: 21, to: 30, rate: 6.5 },
      { from: 31, to: 50, rate: 8 },
      { from: 51, to: 100, rate: 9.5 },
      { from: 101, to: 250, rate: 9.5 },
      { from: 251, to: null, rate: 11 },
    ],
    serviceCharges: [
      { maxKwh: 20, amount: 30 },
      { maxKwh: 50, amount: 50 },
      { maxKwh: 100, amount: 75 },
      { maxKwh: 250, amount: 100 },
      { maxKwh: null, amount: 150 },
    ],
  };
  assert.equal(calculateNeaDomesticBill(15, tariff5A).totalCharge, 30);
  assert.equal(calculateNeaDomesticBill(25, tariff5A).totalCharge, 142.5);
  assert.equal(calculateNeaDomesticBill(35, tariff5A).totalCharge, 215);
  assert.equal(calculateNeaDomesticBill(255, tariff5A).totalCharge, 2390);

  const tariff15A = {
    slabs: [
      { from: 0, to: 20, rate: 4 },
      { from: 21, to: 30, rate: 6.5 },
      { from: 31, to: 50, rate: 8 },
      { from: 51, to: 100, rate: 9.5 },
      { from: 101, to: 250, rate: 9.5 },
      { from: 251, to: null, rate: 11 },
    ],
    serviceCharges: [
      { maxKwh: 20, amount: 50 },
      { maxKwh: 50, amount: 75 },
      { maxKwh: 100, amount: 100 },
      { maxKwh: 250, amount: 125 },
      { maxKwh: null, amount: 175 },
    ],
  };
  assert.equal(calculateNeaDomesticBill(105, tariff15A).totalCharge, 952.5);

  const tariff30A = {
    slabs: [
      { from: 0, to: 20, rate: 5 },
      { from: 21, to: 30, rate: 6.5 },
      { from: 31, to: 50, rate: 8 },
      { from: 51, to: 100, rate: 9.5 },
      { from: 101, to: 250, rate: 9.5 },
      { from: 251, to: null, rate: 11 },
    ],
    serviceCharges: [
      { maxKwh: 20, amount: 75 },
      { maxKwh: 50, amount: 100 },
      { maxKwh: 100, amount: 125 },
      { maxKwh: 250, amount: 150 },
      { maxKwh: null, amount: 200 },
    ],
  };
  assert.equal(calculateNeaDomesticBill(5, tariff30A).totalCharge, 100);
});

test("NEA calculator rejects tariff schedules that do not cover consumption", () => {
  assert.throws(() => calculateNeaDomesticBill(30, {
    slabs: [{ from: 0, to: 20, rate: 5 }],
    serviceCharges: [{ maxKwh: 20, amount: 50 }],
  }), /do not cover/);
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
