import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = [];
const tempDirectories = [];
let baseUrl;
let developmentDataDir;

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  let value = 0xffffffff;
  for (const byte of crcInput) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crc.writeUInt32BE((value ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}
function createPngDataUrl() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(Buffer.from([0, 0, 0, 0, 255]))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function startServer(nodeEnv) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "brikshya-os-test-"));
  tempDirectories.push(dataDir);
  const child = spawn(process.execPath, [path.join(root, "server.mjs")], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: nodeEnv,
      HOST: "127.0.0.1",
      PORT: "0",
      BRIKSHYA_DATA_DIR: dataDir,
      BRIKSHYA_DATA_KEY: crypto.randomBytes(32).toString("hex"),
      BRIKSHYA_COOKIE_SECURE: nodeEnv === "production" ? "true" : "false",
      ...(nodeEnv === "production" ? { BRIKSHYA_ADMIN_EMAIL: "first-admin@example.test", BRIKSHYA_ADMIN_PASSWORD: "FirstAdmin@12345" } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  let stdout = "";
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not start. ${stderr}`)), 10000);
    child.stdout.setEncoding("utf8").on("data", chunk => {
      stdout += chunk;
      const match = stdout.match(/running at http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ url: `http://127.0.0.1:${match[1]}`, dataDir });
      }
    });
    child.once("exit", code => {
      clearTimeout(timer);
      reject(new Error(`Server exited with ${code}. ${stderr}`));
    });
    child.once("error", error => {
      clearTimeout(timer);
      reject(error);
    });
  });
  return ready;
}

async function request(url, route, { cookie, method = "GET", body } = {}) {
  const response = await fetch(`${url}${route}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const responseText = await response.text();
  let payload;
  try { payload = JSON.parse(responseText); } catch { payload = { error: responseText }; }
  return {
    status: response.status,
    payload,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

async function login(url, email, password) {
  const result = await request(url, "/api/auth/login", { method: "POST", body: { email, password } });
  return result;
}

before(async () => {
  const development = await startServer("development");
  baseUrl = development.url;
  developmentDataDir = development.dataDir;
});

after(async () => {
  for (const child of children) {
    if (child.exitCode === null) {
      child.kill();
      await new Promise(resolve => child.once("exit", resolve));
    }
  }
  await Promise.all(tempDirectories.map(directory => fs.rm(directory, { recursive: true, force: true })));
});

test("development demo accounts authenticate with server-side roles", async () => {
  for (const account of [
    ["admin@brikshya.demo", "Admin@12345", "admin"],
    ["citizen@brikshya.demo", "Citizen@12345", "citizen"],
    ["worker@brikshya.demo", "Worker@12345", "social_worker"],
    ["government@brikshya.demo", "Government@12345", "government"],
  ]) {
    const result = await login(baseUrl, account[0], account[1]);
    assert.equal(result.status, 200);
    assert.equal(result.payload.user.role, account[2]);
    assert.ok(result.cookie.startsWith("brikshya_session="));
    assert.equal(result.payload.user.password, undefined);
  }
  const config = await request(baseUrl, "/api/config");
  assert.equal(config.payload.development, true);
  assert.equal(config.payload.demoAccounts.length, 4);
});

test("agriculture data endpoints validate location inputs without requiring an account", async () => {
  const missingCoordinates = await request(baseUrl, "/api/agriculture/weather");
  assert.equal(missingCoordinates.status, 400);
  const outsideNepal = await request(baseUrl, "/api/agriculture/weather?latitude=10&longitude=10");
  assert.equal(outsideNepal.status, 400);
  const shortSearch = await request(baseUrl, "/api/agriculture/locations?q=a");
  assert.equal(shortSearch.status, 400);
  const longSearch = await request(baseUrl, `/api/agriculture/locations?q=${"x".repeat(121)}`);
  assert.equal(longSearch.status, 400);
});

test("citizen report is shared, assigned, resolved, and credited once", async () => {
  const admin = await login(baseUrl, "admin@brikshya.demo", "Admin@12345");
  const citizen = await login(baseUrl, "citizen@brikshya.demo", "Citizen@12345");
  const worker = await login(baseUrl, "worker@brikshya.demo", "Worker@12345");
  assert.equal(admin.status, 200);
  assert.equal(citizen.status, 200);
  assert.equal(worker.status, 200);

  const deniedAnonymous = await request(baseUrl, "/api/admin/overview");
  assert.equal(deniedAnonymous.status, 401);
  assert.equal((await request(baseUrl, "/.data/brikshya-db.json")).status, 403);
  assert.equal((await fetch(`${baseUrl}/server.mjs`)).status, 403);
  assert.ok((await request(baseUrl, "/api/config")).payload.demoAccounts.length === 4);
  const deniedCitizenAdmin = await request(baseUrl, "/api/admin/overview", { cookie: citizen.cookie });
  assert.equal(deniedCitizenAdmin.status, 403);
  const deniedWorkerWrite = await request(baseUrl, "/api/reports", {
    cookie: worker.cookie, method: "POST", body: { type: "Waste collection", location: "Kathmandu", description: "A valid observed collection issue." },
  });
  assert.equal(deniedWorkerWrite.status, 403);
  const malformedPng = await request(baseUrl, "/api/reports", {
    cookie: citizen.cookie,
    method: "POST",
    body: { type: "Waste collection", location: "Kathmandu", description: "A valid observation with a malformed image.", photo: "data:image/png;base64,iVBORw0KGgo=" },
  });
  assert.equal(malformedPng.status, 400);
  const outsideNepal = await request(baseUrl, "/api/reports", {
    cookie: citizen.cookie,
    method: "POST",
    body: { type: "Waste collection", location: "Outside Nepal", description: "A valid observation with an invalid Nepal pin.", latitude: 40, longitude: 0 },
  });
  assert.equal(outsideNepal.status, 400);

  const created = await request(baseUrl, "/api/reports", {
    cookie: citizen.cookie,
    method: "POST",
    body: {
      type: "Waste collection",
      location: "Kathmandu",
      description: "Missed waste pickup at the public market entrance.",
      latitude: 27.7172,
      longitude: 85.324,
      photo: createPngDataUrl(),
      citizenId: "forged-user-id",
      points: 9999,
      status: "Resolved",
    },
  });
  assert.equal(created.status, 201);
  const reportId = created.payload.report.id;
  assert.notEqual(created.payload.report.citizenId, "forged-user-id");
  assert.equal(created.payload.report.points, undefined);
  assert.equal(created.payload.report.status, "Submitted");
  assert.ok(created.payload.report.photo.startsWith("data:image/png;base64,"));

  const workerQueue = await request(baseUrl, "/api/reports", { cookie: worker.cookie });
  assert.ok(workerQueue.payload.reports.some(report => report.id === reportId));
  const adminQueue = await request(baseUrl, "/api/reports", { cookie: admin.cookie });
  assert.ok(adminQueue.payload.reports.some(report => report.id === reportId));
  const noSelfAssignment = await request(baseUrl, `/api/reports/${reportId}`, {
    cookie: worker.cookie, method: "PATCH", body: { status: "Under Review" },
  });
  assert.equal(noSelfAssignment.status, 403);

  const workerProfile = await request(baseUrl, "/api/auth/me", { cookie: worker.cookie });
  const assigned = await request(baseUrl, `/api/reports/${reportId}`, {
    cookie: admin.cookie,
    method: "PATCH",
    body: { assignedWorkerId: workerProfile.payload.user.id, priority: "High", notes: "Assigned for community verification." },
  });
  assert.equal(assigned.status, 200);
  for (const [status, notes] of [["Under Review", "Initial review completed."], ["In Progress", "Coordinating local follow-up."], ["Resolved", "Issue was verified and addressed."]]) {
    const updated = await request(baseUrl, `/api/reports/${reportId}`, {
      cookie: worker.cookie, method: "PATCH", body: { status, notes },
    });
    assert.equal(updated.status, 200);
  }
  const repeatResolution = await request(baseUrl, `/api/reports/${reportId}`, {
    cookie: worker.cookie, method: "PATCH", body: { status: "Resolved", notes: "Added a final note." },
  });
  assert.equal(repeatResolution.status, 200);

  const citizenReports = await request(baseUrl, "/api/reports", { cookie: citizen.cookie });
  assert.equal(citizenReports.payload.reports.length, 1);
  assert.equal(citizenReports.payload.reports[0].status, "Resolved");
  assert.equal(citizenReports.payload.reports[0].priority, "High");
  assert.equal(citizenReports.payload.reports[0].updates[0].notes, "Added a final note.");
  const contributions = await request(baseUrl, "/api/contributions", { cookie: citizen.cookie });
  assert.equal(contributions.status, 200);
  assert.equal(contributions.payload.points, 10);
  assert.equal(contributions.payload.contributions.length, 1);
  assert.equal(contributions.payload.contributions[0].verificationStatus, "Approved");
  assert.equal(contributions.payload.transactions.reduce((sum, item) => sum + item.delta, 0), 10);
  const leaderboard = await request(baseUrl, "/api/leaderboard", { cookie: citizen.cookie });
  assert.ok(leaderboard.payload.leaderboard.some(person => person.email === "citizen@brikshya.demo") === false);
  assert.ok(leaderboard.payload.leaderboard.some(person => person.name === "Brikshya Demo Citizen" && person.points === 10));
  const overview = await request(baseUrl, "/api/admin/overview", { cookie: admin.cookie });
  assert.equal(overview.payload.reports, 1);
  assert.equal(overview.payload.resolvedReports, 1);
  const adminReport = await request(baseUrl, "/api/admin/reports", { cookie: admin.cookie });
  assert.equal(adminReport.payload.reports.find(report => report.id === reportId).status, "Resolved");

  const feedback = await request(baseUrl, "/api/feedback", {
    cookie: citizen.cookie, method: "POST", body: { message: "Please add district-level report filters." },
  });
  assert.equal(feedback.status, 201);
  const feedbackQueue = await request(baseUrl, "/api/admin/feedback", { cookie: admin.cookie });
  const savedFeedback = feedbackQueue.payload.feedback.find(item => item.id === feedback.payload.feedback.id);
  assert.equal(savedFeedback.message, "Please add district-level report filters.");
  assert.equal((await request(baseUrl, `/api/admin/feedback/${savedFeedback.id}`, { cookie: citizen.cookie, method: "PATCH", body: { status: "Resolved" } })).status, 403);
  assert.equal((await request(baseUrl, `/api/admin/feedback/${savedFeedback.id}`, { cookie: admin.cookie, method: "PATCH", body: { status: "Resolved" } })).status, 200);

  const users = await request(baseUrl, "/api/admin/users", { cookie: admin.cookie });
  const citizenUser = users.payload.users.find(item => item.email === "citizen@brikshya.demo");
  assert.equal(citizenUser.password, undefined);
  assert.equal((await request(baseUrl, `/api/admin/users/${citizenUser.id}`, { cookie: admin.cookie, method: "PATCH", body: { accountStatus: "Suspended" } })).status, 200);
  assert.equal((await login(baseUrl, "citizen@brikshya.demo", "Citizen@12345")).status, 401);
  assert.equal((await request(baseUrl, `/api/admin/users/${citizenUser.id}`, { cookie: admin.cookie, method: "PATCH", body: { accountStatus: "Approved" } })).status, 200);

  const stored = await fs.readFile(path.join(developmentDataDir, "brikshya-db.json"), "utf8");
  assert.equal(stored.includes("iVBORw0KGgo="), false);
  assert.equal(stored.includes("forged-user-id"), false);
});

test("worker identity details are encrypted and visible only to administrators", async () => {
  const admin = await login(baseUrl, "admin@brikshya.demo", "Admin@12345");
  const document = Buffer.from("%PDF-1.7\nfictional test document\n").toString("base64");
  const registered = await request(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Fictional Applicant",
      email: "applicant@example.test",
      password: "Applicant@12345",
      role: "social_worker",
      phone: "+977 9800000000",
      address: "Demo Municipality",
      citizenshipId: "FICTIONAL-998877",
      citizenshipDocument: `data:application/pdf;base64,${document}`,
      reason: "I would like to help the community review environmental reports.",
      policyAccepted: true,
    },
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.payload.user.citizenshipId, undefined);
  const blockedLogin = await login(baseUrl, "applicant@example.test", "Applicant@12345");
  assert.equal(blockedLogin.status, 403);

  const citizen = await login(baseUrl, "citizen@brikshya.demo", "Citizen@12345");
  const deniedApplications = await request(baseUrl, "/api/admin/social-workers", { cookie: citizen.cookie });
  assert.equal(deniedApplications.status, 403);
  const applications = await request(baseUrl, "/api/admin/social-workers", { cookie: admin.cookie });
  const application = applications.payload.applications.find(item => item.email === "applicant@example.test");
  assert.equal(application.citizenshipId, "FICTIONAL-998877");
  assert.equal(application.citizenshipDocument.startsWith("data:application/pdf;base64,"), true);
  const approved = await request(baseUrl, `/api/admin/social-workers/${application.id}`, {
    cookie: admin.cookie, method: "PATCH", body: { verificationStatus: "Approved" },
  });
  assert.equal(approved.status, 200);
  assert.equal((await login(baseUrl, "applicant@example.test", "Applicant@12345")).status, 200);

  const contents = await fs.readFile(path.join(developmentDataDir, "brikshya-db.json"), "utf8");
  assert.equal(contents.includes("FICTIONAL-998877"), false);
  assert.equal(contents.includes(document), false);
});

test("government demo, water measurements, and auditable contribution points are role protected", async () => {
  const admin = await login(baseUrl, "admin@brikshya.demo", "Admin@12345");
  const citizen = await login(baseUrl, "citizen@brikshya.demo", "Citizen@12345");
  const government = await login(baseUrl, "government@brikshya.demo", "Government@12345");
  assert.equal(government.payload.user.role, "government");

  const anonymousDashboard = await fetch(`${baseUrl}/dashboard.html`, { redirect: "manual" });
  assert.equal(anonymousDashboard.status, 302);
  assert.equal(anonymousDashboard.headers.get("location"), "/login.html");
  const wrongDashboard = await fetch(`${baseUrl}/citizen-dashboard.html`, {
    headers: { Cookie: admin.cookie }, redirect: "manual",
  });
  assert.equal(wrongDashboard.status, 302);
  assert.equal(wrongDashboard.headers.get("location"), "/admin-dashboard.html");
  const citizenGovernmentPage = await fetch(`${baseUrl}/government-coordination.html`, {
    headers: { Cookie: citizen.cookie }, redirect: "manual",
  });
  assert.equal(citizenGovernmentPage.status, 302);
  assert.equal(citizenGovernmentPage.headers.get("location"), "/citizen-dashboard.html");

  assert.equal((await request(baseUrl, "/api/government/referrals", { cookie: citizen.cookie })).status, 403);
  assert.equal((await request(baseUrl, "/api/admin/point-rules", { cookie: citizen.cookie })).status, 403);
  const rulePayload = await request(baseUrl, "/api/admin/point-rules", { cookie: admin.cookie });
  const changedRules = rulePayload.payload.rules.map(rule => ({
    activityType: rule.activityType,
    points: rule.activityType === "Tree planting" ? 45 : rule.points,
  }));
  assert.equal((await request(baseUrl, "/api/admin/point-rules", { cookie: admin.cookie, method: "PATCH", body: { rules: changedRules } })).status, 200);

  const registered = await request(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { fullName: "Fictional Contributor", email: "contributor@example.test", password: "Contributor@12345", role: "citizen", phone: "+977 9800000000", address: "Demo Municipality" },
  });
  assert.equal(registered.status, 201);
  const contributor = await login(baseUrl, "contributor@example.test", "Contributor@12345");
  const activityBody = { activityType: "Tree planting", description: "Planted native saplings in the community garden." , proof: createPngDataUrl() };
  const submittedActivity = await request(baseUrl, "/api/contributions/activities", { cookie: contributor.cookie, method: "POST", body: activityBody });
  assert.equal(submittedActivity.status, 201);
  assert.equal(submittedActivity.payload.contribution.verificationStatus, "Pending");
  assert.equal((await request(baseUrl, "/api/contributions/activities", { cookie: contributor.cookie, method: "POST", body: activityBody })).status, 409);
  const adminQueue = await request(baseUrl, "/api/admin/contributions", { cookie: admin.cookie });
  const activity = adminQueue.payload.contributions.find(item => item.id === submittedActivity.payload.contribution.id);
  assert.equal(activity.verificationStatus, "Pending");
  assert.equal((await request(baseUrl, `/api/admin/contributions/${activity.id}/proof`, { cookie: contributor.cookie })).status, 403);
  assert.equal((await request(baseUrl, `/api/admin/contributions/${activity.id}/proof`, { cookie: admin.cookie })).payload.proof, activityBody.proof);
  assert.equal((await request(baseUrl, `/api/admin/contributions/${activity.id}`, {
    cookie: admin.cookie, method: "PATCH", body: { verificationStatus: "Approved" },
  })).status, 200);
  assert.equal((await request(baseUrl, `/api/admin/contributions/${activity.id}`, {
    cookie: admin.cookie, method: "PATCH", body: { points: 25, notes: "Adjusted after reviewing the verified activity." },
  })).status, 200);
  const contributorPoints = await request(baseUrl, "/api/contributions", { cookie: contributor.cookie });
  assert.equal(contributorPoints.payload.points, 25);
  assert.equal(contributorPoints.payload.transactions.reduce((sum, item) => sum + item.delta, 0), 25);
  const leaderboard = await request(baseUrl, "/api/leaderboard", { cookie: contributor.cookie });
  assert.ok(leaderboard.payload.leaderboard.some(item => item.name === "Fictional Contributor" && item.points === 25));
  assert.equal((await request(baseUrl, `/api/admin/contributions/${activity.id}`, {
    cookie: admin.cookie, method: "PATCH", body: { verificationStatus: "Rejected" },
  })).status, 200);
  assert.equal((await request(baseUrl, "/api/contributions", { cookie: contributor.cookie })).payload.points, 0);

  const stationResponse = await request(baseUrl, "/api/admin/water/stations", {
    cookie: admin.cookie, method: "POST",
    body: { name: "Demonstration River Station", river: "Demo River", latitude: 27.7172, longitude: 85.324, source: "Fictional laboratory test station" },
  });
  assert.equal(stationResponse.status, 201);
  const stationId = stationResponse.payload.station.id;
  const measurementResponse = await request(baseUrl, `/api/admin/water/stations/${stationId}/measurements`, {
    cookie: admin.cookie, method: "POST",
    body: {
      parameter: "pH", value: 7.1, unit: "pH", measuredAt: new Date().toISOString(),
      source: "Fictional laboratory test", intendedUse: "Environmental screening",
      supportingReport: createPngDataUrl(),
    },
  });
  assert.equal(measurementResponse.status, 201);
  const measurementId = measurementResponse.payload.measurement.id;
  assert.equal(measurementResponse.payload.measurement.classification, "Administrator-entered measurement");
  assert.equal(measurementResponse.payload.measurement.hasSupportingReport, true);
  assert.equal((await request(baseUrl, `/api/admin/water/measurements/${measurementId}/supporting-report`, { cookie: citizen.cookie })).status, 403);
  const publicMeasurements = await request(baseUrl, `/api/water/stations/${stationId}/measurements`);
  assert.equal(publicMeasurements.payload.measurements[0].supportingReport, undefined);
  assert.equal(publicMeasurements.payload.measurements[0].corrections, undefined);
  const correction = await request(baseUrl, `/api/admin/water/measurements/${measurementId}`, {
    cookie: admin.cookie, method: "PATCH",
    body: {
      parameter: "pH", value: 7.2, unit: "pH", measuredAt: new Date().toISOString(),
      source: "Fictional laboratory test", intendedUse: "Environmental screening",
      correctionNote: "Corrected after reviewing the verified lab sheet.",
    },
  });
  assert.equal(correction.status, 200);
  assert.equal(correction.payload.measurement.createdBy, measurementResponse.payload.measurement.createdBy);
  const privateMeasurements = await request(baseUrl, `/api/admin/water/stations/${stationId}/measurements`, { cookie: admin.cookie });
  assert.equal(privateMeasurements.payload.measurements[0].corrections.length, 1);
  assert.equal((await request(baseUrl, `/api/admin/water/measurements/${measurementId}/supporting-report`, { cookie: admin.cookie })).payload.document, activityBody.proof);

  const citizenReport = await request(baseUrl, "/api/reports", {
    cookie: citizen.cookie, method: "POST",
    body: { type: "Water concern", location: "Kathmandu", description: "Observed a drainage issue requiring coordination with local authorities." },
  });
  assert.equal(citizenReport.status, 201);
  const verified = await request(baseUrl, `/api/reports/${citizenReport.payload.report.id}`, {
    cookie: admin.cookie, method: "PATCH", body: { status: "Verified" },
  });
  assert.equal(verified.status, 200);
  const referral = await request(baseUrl, "/api/admin/referrals", {
    cookie: admin.cookie, method: "POST",
    body: { reportId: citizenReport.payload.report.id, authority: "Demo Municipality" },
  });
  assert.equal(referral.status, 201);
  assert.equal(referral.payload.demo, true);
  const governmentUpdate = await request(baseUrl, `/api/government/referrals/${referral.payload.referral.id}`, {
    cookie: government.cookie, method: "PATCH",
    body: { status: "Received (Demo)", notes: "Demonstration receipt only; no official system was contacted." },
  });
  assert.equal(governmentUpdate.status, 200);
  const citizenReferralHistory = await request(baseUrl, "/api/reports", { cookie: citizen.cookie });
  assert.equal(citizenReferralHistory.payload.reports[0].governmentReferrals[0].status, "Received (Demo)");
  assert.equal(citizenReferralHistory.payload.reports[0].governmentReferrals[0].isDemo, true);

  const originalRules = rulePayload.payload.rules;
  assert.equal((await request(baseUrl, "/api/admin/point-rules", {
    cookie: admin.cookie, method: "PATCH", body: { rules: originalRules },
  })).status, 200);
});

test("production configuration neither seeds nor exposes demo credentials", async () => {
  const { url } = await startServer("production");
  const config = await request(url, "/api/config");
  assert.equal(config.payload.development, false);
  assert.deepEqual(config.payload.demoAccounts, []);
  const loginResult = await login(url, "admin@brikshya.demo", "Admin@12345");
  assert.equal(loginResult.status, 401);
  assert.equal((await login(url, "first-admin@example.test", "FirstAdmin@12345")).status, 200);
});

test("electricity reports are citizen-submitted and visible only in the authorized queue", async () => {
  const citizen = await login(baseUrl, "citizen@brikshya.demo", "Citizen@12345");
  const worker = await login(baseUrl, "worker@brikshya.demo", "Worker@12345");
  const admin = await login(baseUrl, "admin@brikshya.demo", "Admin@12345");
  assert.equal((await request(baseUrl, "/api/reports", {
    method: "POST",
    body: { type: "Electricity outage", location: "Kathmandu", description: "Power is unavailable at the public market." },
  })).status, 401);
  assert.equal((await request(baseUrl, "/api/reports", {
    cookie: worker.cookie, method: "POST",
    body: { type: "Electricity outage", location: "Kathmandu", description: "Power is unavailable at the public market." },
  })).status, 403);

  const types = ["Electricity outage", "Damaged electricity infrastructure", "Other electricity issue"];
  const created = [];
  for (const [index, type] of types.entries()) {
    const result = await request(baseUrl, "/api/reports", {
      cookie: citizen.cookie, method: "POST",
      body: { type, location: `Kathmandu area ${index + 1}`, description: "A citizen observed an electricity-related issue." },
    });
    assert.equal(result.status, 201);
    created.push(result.payload.report);
  }
  for (const session of [citizen, worker, admin]) {
    const queue = await request(baseUrl, "/api/reports", { cookie: session.cookie });
    for (const report of created) assert.ok(queue.payload.reports.some(item => item.id === report.id));
  }
  const workerProfile = await request(baseUrl, "/api/auth/me", { cookie: worker.cookie });
  const assigned = await request(baseUrl, `/api/reports/${created[0].id}`, {
    cookie: admin.cookie, method: "PATCH",
    body: { assignedWorkerId: workerProfile.payload.user.id, notes: "Assigned for electricity issue follow-up." },
  });
  assert.equal(assigned.status, 200);
  for (const status of ["Under Review", "In Progress", "Resolved"]) {
    const updated = await request(baseUrl, `/api/reports/${created[0].id}`, {
      cookie: worker.cookie, method: "PATCH", body: { status },
    });
    assert.equal(updated.status, 200);
  }
  const tracked = await request(baseUrl, "/api/reports", { cookie: citizen.cookie });
  assert.equal(tracked.payload.reports.find(report => report.id === created[0].id).status, "Resolved");
  const contributions = await request(baseUrl, "/api/contributions", { cookie: citizen.cookie });
  assert.equal(contributions.payload.contributions.some(item => created.some(report => report.id === item.reportId)), false);
});
