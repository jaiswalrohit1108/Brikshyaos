import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  NEA_MAINTENANCE_URL,
  NEA_OFFICE_DIRECTORY_URL,
  NEA_OFFICE_PAGES,
  parseNeaMaintenanceHtml,
  parseNeaOfficeHtml,
} from "./js/energy-data.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));

async function loadEnvFile() {
  try {
    const contents = await fs.readFile(path.join(root, ".env"), "utf8");
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || Object.hasOwn(process.env, match[1])) continue;
      const value = match[2].replace(/^(['"])(.*)\1$/, "$2");
      process.env[match[1]] = value;
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

await loadEnvFile();

const dataDir = path.resolve(root, process.env.BRIKSHYA_DATA_DIR || ".data");
const dbFile = path.join(dataDir, "brikshya-db.json");
const privateKeyFile = path.join(dataDir, "private.key");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const isDevelopment = !process.env.NODE_ENV || process.env.NODE_ENV === "development";
const sessionLifetimeSeconds = 12 * 60 * 60;
const bodyLimitBytes = 7 * 1024 * 1024;
const reportPhotoLimitBytes = 2 * 1024 * 1024;
const identityDocumentLimitBytes = 2 * 1024 * 1024;
const statuses = ["Submitted", "Under Review", "Verified", "Assigned", "In Progress", "Referred to Government", "Resolved", "Rejected"];
const priorities = ["Low", "Normal", "High", "Urgent"];
const referralStatuses = ["Draft", "Ready for Referral", "Referred (Demo)", "Received (Demo)", "Under Review (Demo)", "Action Planned (Demo)", "Resolved (Demo)", "Closed (Demo)"];
const governmentResponseStatuses = ["Received (Demo)", "Under Review (Demo)", "Action Planned (Demo)", "Resolved (Demo)", "Closed (Demo)"];
const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' https://unpkg.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: blob: https://tile.openstreetmap.org https://unpkg.com https://soil.narc.gov.np; connect-src 'self' https://geocoding-api.open-meteo.com https://air-quality-api.open-meteo.com https://api.open-meteo.com https://earthquake.usgs.gov",
};
const categories = [
  "Waste collection", "Water concern", "Air / smoke concern", "Forest / biodiversity",
  "Flood / landslide concern", "Agriculture / irrigation", "Electricity outage",
  "Damaged electricity infrastructure", "Other electricity issue", "Other environmental issue",
];
const pointEligibleReportTypes = new Set([
  "Waste collection", "Water concern", "Air / smoke concern", "Forest / biodiversity",
  "Flood / landslide concern", "Agriculture / irrigation", "Other environmental issue",
]);
const demoAccounts = [
  { fullName: "Brikshya Demo Administrator", email: "admin@brikshya.demo", password: "Admin@12345", role: "admin" },
  { fullName: "Brikshya Demo Citizen", email: "citizen@brikshya.demo", password: "Citizen@12345", role: "citizen" },
  { fullName: "Brikshya Demo Social Worker", email: "worker@brikshya.demo", password: "Worker@12345", role: "social_worker" },
  { fullName: "Brikshya Demo Government Representative", email: "government@brikshya.demo", password: "Government@12345", role: "government" },
];
const pointRuleDefaults = [
  ["Verified environmental report", 10],
  ["Recycling activity", 20],
  ["Community cleanup", 30],
  ["Tree planting", 40],
];
const roleDashboardPaths = {
  citizen: "/citizen-dashboard.html",
  social_worker: "/worker-dashboard.html",
  admin: "/admin-dashboard.html",
  government: "/government-dashboard.html",
};
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".geojson": "application/geo+json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml",
};
const sessions = new Map();
const loginAttempts = new Map();
const dummyPasswordHash = hashPassword(crypto.randomBytes(32).toString("hex"));
let privateKey;
let nepalGeometry;
let dhmWaterStations = [];
let databaseQueue = Promise.resolve();
let neaMaintenanceCache = null;
let neaOfficeDirectoryCache = null;
let neaOfficeDirectoryRequest = null;
const agricultureCache = new Map();
const agricultureRequests = new Map();
const agricultureRateLimits = new Map();
const OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const DHM_COUNTRY_FORECAST_URL = "https://dhm.gov.np/mfd/api/country-forecast";
const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
let nominatimQueue = Promise.resolve();
let nominatimLastRequestAt = 0;
let nominatimPendingRequests = 0;

function emptyDb() {
  return {
    users: [], reports: [], feedback: [], notifications: [], contributions: [], campaigns: [],
    socialApplications: [], governmentReferrals: [], waterStations: [], waterMeasurements: [],
    pointRules: [], pointTransactions: [], activityLogs: [],
  };
}

async function readDb() {
  let contents;
  try {
    contents = await fs.readFile(dbFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { db: emptyDb(), created: true };
    throw error;
  }
  const db = JSON.parse(contents);
  if (!db || typeof db !== "object" || Array.isArray(db)) throw new Error("The Brikshya database has an invalid root structure.");
  let migrated = false;
  for (const key of [
    "users", "reports", "feedback", "notifications", "contributions", "campaigns", "socialApplications",
    "governmentReferrals", "waterStations", "waterMeasurements", "pointRules", "pointTransactions", "activityLogs",
  ]) {
    if (db[key] === undefined) {
      db[key] = [];
      migrated = true;
    }
    if (!Array.isArray(db[key])) throw new Error(`The Brikshya database collection '${key}' is invalid.`);
  }
  return { db, created: false, migrated };
}

async function writeDb(db) {
  await fs.mkdir(dataDir, { recursive: true });
  const temporary = `${dbFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(db, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await fs.rename(temporary, dbFile);
  } catch (error) {
    try { await fs.unlink(temporary); } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") console.error("Could not remove a temporary database file.", cleanupError);
    }
    throw error;
  }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, stored) {
  try {
    const expected = Buffer.from(stored.hash, "hex");
    const actual = crypto.scryptSync(password, stored.salt, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

async function loadPrivateKey() {
  const configured = process.env.BRIKSHYA_DATA_KEY;
  if (configured) {
    if (!/^[a-f\d]{64}$/i.test(configured)) throw new Error("BRIKSHYA_DATA_KEY must be exactly 64 hexadecimal characters.");
    return Buffer.from(configured, "hex");
  }
  if (isProduction) throw new Error("Set BRIKSHYA_DATA_KEY before starting in production.");
  await fs.mkdir(dataDir, { recursive: true });
  try {
    const existing = await fs.readFile(privateKeyFile);
    if (existing.length !== 32) throw new Error("The development data key file is invalid.");
    return existing;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const generated = crypto.randomBytes(32);
  try {
    await fs.writeFile(privateKeyFile, generated, { flag: "wx", mode: 0o600 });
    return generated;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const existing = await fs.readFile(privateKeyFile);
    if (existing.length !== 32) throw new Error("The development data key file is invalid.");
    return existing;
  }
}

function encryptValue(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", privateKey, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}

function decryptValue(value) {
  if (!value) return null;
  const [ivText, tagText, encryptedText] = String(value).split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("An encrypted private record is malformed.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", privateKey, Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64")), decipher.final()]).toString("utf8");
}

async function migrateLegacyPrivateData(db) {
  let changed = false;
  for (const report of db.reports) {
    if (typeof report.photo === "string" && report.photo) {
      report.photoEncrypted = encryptValue(report.photo);
      delete report.photo;
      changed = true;
    }
  }
  for (const application of db.socialApplications) {
    if (application.citizenshipId && !application.citizenshipIdEncrypted) {
      application.citizenshipIdEncrypted = encryptValue(application.citizenshipId);
      delete application.citizenshipId;
      changed = true;
    }
    if (application.citizenshipDocument && !application.citizenshipDocumentEncrypted) {
      application.citizenshipDocumentEncrypted = encryptValue(application.citizenshipDocument);
      delete application.citizenshipDocument;
      changed = true;
    }
  }
  return changed;
}

async function seedDevelopmentAccounts(db) {
  let changed = false;
  if (isDevelopment) {
    for (const demo of demoAccounts) {
      const email = demo.email.toLowerCase();
      let user = db.users.find(item => item.email === email);
      if (!user) {
        user = { id: newId("user"), createdAt: new Date().toISOString() };
        db.users.push(user);
      }
      Object.assign(user, {
        fullName: demo.fullName,
        email,
        role: demo.role,
        accountStatus: "Approved",
        password: hashPassword(demo.password),
        phone: "000-0000000",
        address: "Demo address, Nepal",
      });
      changed = true;
    }
  }
  const adminEmail = String(process.env.BRIKSHYA_ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPassword = String(process.env.BRIKSHYA_ADMIN_PASSWORD || "");
  if (adminEmail || adminPassword) {
    if (!validEmail(adminEmail) || adminPassword.length < 12 || adminPassword.length > 128 || !/[a-z]/.test(adminPassword) || !/[A-Z]/.test(adminPassword) || !/\d/.test(adminPassword) || !/[^A-Za-z0-9]/.test(adminPassword)) {
      throw new Error("Configured administrator credentials need a valid email and a 12+ character password with upper/lowercase, a number, and a symbol.");
    }
    if (!db.users.some(user => user.email === adminEmail)) {
      db.users.push({
        id: newId("user"), fullName: "Platform Administrator", email: adminEmail, role: "admin",
        accountStatus: "Approved", password: hashPassword(adminPassword),
        createdAt: new Date().toISOString(),
      });
      changed = true;
    }
  }
  return changed;
}

function newId(prefix) { return `${prefix}-${crypto.randomUUID()}`; }
function seedPointRules(db) {
  let changed = false;
  for (const [activityType, points] of pointRuleDefaults) {
    if (db.pointRules.some(item => item.activityType === activityType)) continue;
    db.pointRules.push({ id: newId("point-rule"), activityType, points, updatedAt: new Date().toISOString() });
    changed = true;
  }
  return changed;
}
function notification(db, userId, title, message) {
  db.notifications.unshift({ id: newId("notice"), userId, title, message, read: false, createdAt: new Date().toISOString() });
}
function logActivity(db, user, action, entityType, entityId, details = "") {
  db.activityLogs.unshift({
    id: newId("activity"), actorId: user.id, actorName: user.fullName, actorRole: user.role,
    action, entityType, entityId, details: String(details).slice(0, 500), createdAt: new Date().toISOString(),
  });
}
function pointRule(db, activityType) {
  return Number(db.pointRules.find(item => item.activityType === activityType)?.points ?? 10);
}
function recordPointTransaction(db, userId, contributionId, delta, reason, actor) {
  if (!delta) return;
  db.pointTransactions.unshift({
    id: newId("point-transaction"), userId, contributionId, delta,
    reason: String(reason).slice(0, 300), actorId: actor.id, actorName: actor.fullName,
    createdAt: new Date().toISOString(),
  });
}
function waterStationList(db) {
  const official = dhmWaterStations.map(station => ({
    id: station.id, name: station.site, river: station.waterBody,
    latitude: station.latitude, longitude: station.longitude, basin: station.basin,
    source: station.source, sourceType: station.sourceType, lastUpdatedAt: station.lastUpdatedAt,
  }));
  return [...official, ...db.waterStations];
}
function publicWaterMeasurement(item, includeCorrections = false) {
  const { supportingReportEncrypted, corrections, ...measurement } = item;
  return {
    ...measurement,
    hasSupportingReport: Boolean(supportingReportEncrypted),
    correctionCount: Array.isArray(corrections) ? corrections.length : 0,
    ...(includeCorrections ? { corrections: corrections || [] } : {}),
  };
}
function buildWaterMeasurement(body, stationId, user) {
  const parameter = String(body.parameter || "").trim();
  const value = Number(body.value);
  const unit = String(body.unit || "").trim();
  const measuredAt = String(body.measuredAt || "").trim();
  const source = String(body.source || "").trim();
  const intendedUse = String(body.intendedUse || "").trim();
  const standard = String(body.standard || "").trim();
  const notes = String(body.notes || "").trim();
  const measuredTime = Date.parse(measuredAt);
  const parameters = new Set([
    "pH", "Turbidity", "Dissolved Oxygen", "Total Dissolved Solids",
    "Electrical Conductivity", "Temperature", "E. coli",
    "Biological Oxygen Demand", "Chemical Oxygen Demand", "Nitrate", "Other",
  ]);
  if (!parameters.has(parameter) || !Number.isFinite(value) || Math.abs(value) > 1e9) {
    throw Object.assign(new Error("Choose a supported water-quality parameter and enter a finite measurement value."), { status: 400 });
  }
  if (!unit || unit.length > 32 || !Number.isFinite(measuredTime) || measuredTime > Date.now() || measuredTime < 0) {
    throw Object.assign(new Error("Enter a valid unit and a measurement date that is not in the future."), { status: 400 });
  }
  if (source.length < 3 || source.length > 300 || !intendedUse || intendedUse.length > 80 || standard.length > 300 || notes.length > 1000) {
    throw Object.assign(new Error("Provide the measurement source, intended use, and valid optional standard/notes."), { status: 400 });
  }
  const supportingReport = validateDataUrl(
    body.supportingReport, ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    identityDocumentLimitBytes, "Water-quality supporting report",
  );
  return {
    stationId, parameter, value, unit, measuredAt: new Date(measuredTime).toISOString(),
    source, classification: "Administrator-entered measurement", intendedUse, standard: standard || null,
    notes, supportingReportEncrypted: encryptValue(supportingReport), createdBy: user.id,
  };
}
function cookies(req) {
  const result = {};
  for (const entry of (req.headers.cookie || "").split(";")) {
    const index = entry.indexOf("=");
    if (index < 0) continue;
    try { result[entry.slice(0, index).trim()] = decodeURIComponent(entry.slice(index + 1).trim()); } catch { /* Ignore malformed cookies. */ }
  }
  return result;
}
function currentUser(req, db) {
  const sessionId = cookies(req).brikshya_session;
  const session = sessions.get(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return db.users.find(user => user.id === session.userId) || null;
}
function safeUser(user) {
  if (!user) return null;
  return {
    id: user.id, fullName: user.fullName, email: user.email,
    role: user.role, accountStatus: user.accountStatus, createdAt: user.createdAt,
  };
}
function requireRole(user, roles) {
  return Boolean(user && roles.includes(user.role) && user.accountStatus === "Approved");
}
function sendJson(res, status, payload, extra = {}) {
  if (res.headersSent) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...securityHeaders,
    ...extra,
  });
  res.end(JSON.stringify(payload));
}
async function jsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > bodyLimitBytes) throw Object.assign(new Error("Request body exceeds the allowed size."), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw Object.assign(new Error("Requests must use application/json."), { status: 415 });
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {
    throw Object.assign(new Error("Request body must contain valid JSON."), { status: 400 });
  }
}
const pngCrcTable = new Uint32Array(256);
for (let tableIndex = 0; tableIndex < pngCrcTable.length; tableIndex += 1) {
  let value = tableIndex;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  pngCrcTable[tableIndex] = value >>> 0;
}
function pngCrc32(bytes, start, end) {
  let crc = 0xffffffff;
  for (let index = start; index < end; index += 1) {
    crc = pngCrcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function isValidPng(bytes) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < signature.length + 12 || !bytes.subarray(0, 8).equals(signature)) return false;
  let offset = 8;
  let hasHeader = false;
  let hasData = false;
  let dataEnded = false;
  let hasEnd = false;
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) return false;
    const length = bytes.readUInt32BE(offset);
    if (length > 0x7fffffff || length > bytes.length - offset - 12) return false;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const chunkEnd = offset + 12 + length;
    if (!/^[A-Za-z]{4}$/.test(type) || bytes.readUInt32BE(chunkEnd - 4) !== pngCrc32(bytes, offset + 4, chunkEnd - 4)) return false;
    if (!hasHeader && type !== "IHDR") return false;
    if (type === "IHDR") {
      if (hasHeader || length !== 13) return false;
      const width = bytes.readUInt32BE(offset + 8);
      const height = bytes.readUInt32BE(offset + 12);
      const bitDepth = bytes[offset + 16];
      const colorType = bytes[offset + 17];
      const validDepths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!width || !height || width * height > 40000000 || !validDepths[colorType]?.includes(bitDepth)) return false;
      if (bytes[offset + 18] !== 0 || bytes[offset + 19] !== 0 || ![0, 1].includes(bytes[offset + 20])) return false;
      hasHeader = true;
    } else if (type === "IDAT") {
      if (dataEnded) return false;
      hasData = true;
    } else if (type === "IEND") {
      if (length !== 0 || !hasData || chunkEnd !== bytes.length) return false;
      hasEnd = true;
      break;
    } else if (hasData) {
      dataEnded = true;
    }
    offset = chunkEnd;
  }
  return hasHeader && hasData && hasEnd;
}
function validateDataUrl(value, allowedTypes, maxBytes, label) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > Math.ceil(maxBytes * 4 / 3) + 256) throw Object.assign(new Error(`${label} exceeds the allowed file size.`), { status: 413 });
  const match = value.match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || !allowedTypes.includes(match[1])) throw Object.assign(new Error(`${label} must be a JPEG, PNG, WebP image or PDF where allowed.`), { status: 400 });
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > maxBytes || bytes.toString("base64").replace(/=+$/, "") !== match[2].replace(/=+$/, "")) {
    throw Object.assign(new Error(`${label} is invalid or exceeds the allowed file size.`), { status: 400 });
  }
  const type = match[1];
  const validSignature = type === "image/jpeg"
    ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9
    : type === "image/png"
      ? isValidPng(bytes)
      : type === "image/webp"
        ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
        : bytes.toString("ascii", 0, 5) === "%PDF-";
  if (!validSignature) throw Object.assign(new Error(`${label} file contents do not match the declared format.`), { status: 400 });
  return `data:${type};base64,${bytes.toString("base64")}`;
}
function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPhone(value) { return /^[+()\d\s.-]{7,24}$/.test(value); }
function validCoordinates(latitude, longitude) {
  if ((latitude == null || latitude === "") && (longitude == null || longitude === "")) return { latitude: null, longitude: null };
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw Object.assign(new Error("Provide valid latitude and longitude coordinates together."), { status: 400 });
  }
  if (!isNepalCoordinate(lat, lng)) throw Object.assign(new Error("Report pins must be inside Nepal."), { status: 400 });
  return { latitude: lat, longitude: lng };
}
function inRing(longitude, latitude, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (((yi > latitude) !== (yj > latitude)) && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function isNepalCoordinate(latitude, longitude) {
  if (!nepalGeometry) return latitude >= 26 && latitude <= 31 && longitude >= 79 && longitude <= 89;
  const polygons = nepalGeometry.type === "Polygon" ? [nepalGeometry.coordinates] : nepalGeometry.coordinates;
  return polygons.some(rings => inRing(longitude, latitude, rings[0]) && !rings.slice(1).some(ring => inRing(longitude, latitude, ring)));
}
function maskedId(value) {
  const text = String(value || "");
  return text.length < 5 ? "••••" : `${"•".repeat(Math.min(8, text.length - 4))}${text.slice(-4)}`;
}
function publicReport(report, db) {
  const { photo, photoEncrypted, ...safe } = report;
  const result = { ...safe, photo: photoEncrypted ? decryptValue(photoEncrypted) : (typeof photo === "string" ? photo : null) };
  if (db) {
    result.governmentReferrals = db.governmentReferrals
      .filter(referral => referral.reportId === report.id)
      .map(referral => ({
        id: referral.id, referralId: referral.referralId, authority: referral.authority,
        status: referral.status, referredAt: referral.referredAt, lastUpdatedAt: referral.lastUpdatedAt, isDemo: true,
        responseNotes: referral.responseNotes || "",
      }));
  }
  return result;
}
function publicReferral(referral, db) {
  const report = db.reports.find(item => item.id === referral.reportId);
  return {
    id: referral.id, referralId: referral.referralId, reportId: referral.reportId,
    category: report?.type || "Environmental report", location: report?.location || "Unknown location",
    description: report?.description || "", photo: report ? (report.photoEncrypted ? decryptValue(report.photoEncrypted) : null) : null,
    authority: referral.authority, referredAt: referral.referredAt, createdAt: referral.createdAt,
    status: referral.status, notes: referral.responseNotes || "", responseNotes: referral.responseNotes || "",
    updatedAt: referral.lastUpdatedAt, lastUpdatedAt: referral.lastUpdatedAt,
    updates: referral.updates || [],
  };
}
function failed(status, message) { return { status, message }; }

async function fetchNeaPage(url) {
  const response = await fetch(url, {
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`NEA returned HTTP ${response.status}.`);
  const html = await response.text();
  if (Buffer.byteLength(html, "utf8") > 4 * 1024 * 1024) throw new Error("NEA page exceeded the accepted size limit.");
  return html;
}

async function getNeaMaintenanceData() {
  if (neaMaintenanceCache && neaMaintenanceCache.expiresAt > Date.now()) {
    return { ...neaMaintenanceCache.data, stale: false };
  }
  try {
    const html = await fetchNeaPage(NEA_MAINTENANCE_URL);
    const data = {
      notices: parseNeaMaintenanceHtml(html),
      source: NEA_MAINTENANCE_URL,
      fetchedAt: new Date().toISOString(),
    };
    neaMaintenanceCache = { data, expiresAt: Date.now() + 2 * 60 * 1000 };
    return { ...data, stale: false };
  } catch (error) {
    if (neaMaintenanceCache) {
      return {
        ...neaMaintenanceCache.data,
        stale: true,
        warning: "NEA could not be reached; showing the last successful schedule fetch.",
      };
    }
    throw error;
  }
}

async function getNeaOfficeDirectory() {
  if (neaOfficeDirectoryCache && neaOfficeDirectoryCache.expiresAt > Date.now()) {
    return { ...neaOfficeDirectoryCache.data, stale: false };
  }
  if (neaOfficeDirectoryRequest) return neaOfficeDirectoryRequest;
  neaOfficeDirectoryRequest = (async () => {
    try {
      const results = await Promise.all(NEA_OFFICE_PAGES.map(async page => {
        const source = `${NEA_OFFICE_DIRECTORY_URL}/view/${page.id}`;
        try {
          const html = await fetchNeaPage(source);
          return { offices: parseNeaOfficeHtml(html, page.province), source, error: null };
        } catch (error) {
          return { offices: [], source, error: error instanceof Error ? error.message : "Request failed." };
        }
      }));
      const offices = results.flatMap(result => result.offices);
      if (!offices.length) throw new Error("No NEA office contact pages could be read.");
      const data = {
        offices,
        source: NEA_OFFICE_DIRECTORY_URL,
        sources: results.map(result => result.source),
        checkedAt: new Date().toISOString(),
        partial: results.some(result => result.error),
        unavailablePages: results.filter(result => result.error).map(result => ({
          source: result.source,
          error: result.error,
        })),
        addressesPublished: false,
        districtsPublished: false,
      };
      neaOfficeDirectoryCache = { data, expiresAt: Date.now() + 30 * 60 * 1000 };
      return { ...data, stale: false };
    } catch (error) {
      if (neaOfficeDirectoryCache) {
        return {
          ...neaOfficeDirectoryCache.data,
          stale: true,
          warning: "NEA could not be reached; showing the last successful directory fetch.",
        };
      }
      throw error;
    } finally {
      neaOfficeDirectoryRequest = null;
    }
  })();
  return neaOfficeDirectoryRequest;
}

async function getCachedAgricultureData(key, ttlMs, load, maxStaleMs = ttlMs * 3) {
  const cached = agricultureCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { ...cached.data, stale: false };
  if (agricultureRequests.has(key)) return agricultureRequests.get(key);
  const request = (async () => {
    try {
      const data = await load();
      agricultureCache.set(key, { data, storedAt: Date.now(), expiresAt: Date.now() + ttlMs });
      while (agricultureCache.size > 200) agricultureCache.delete(agricultureCache.keys().next().value);
      return { ...data, stale: false };
    } catch (error) {
      if (cached && Date.now() - cached.storedAt <= maxStaleMs) {
        return {
          ...cached.data,
          stale: true,
          warning: "The source could not be refreshed; showing the previous successful response.",
        };
      }
      throw error;
    } finally {
      agricultureRequests.delete(key);
    }
  })();
  agricultureRequests.set(key, request);
  return request;
}

async function fetchAgricultureJson(url, { headers = {}, timeoutMs = 10000 } = {}) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`The source returned HTTP ${response.status}.`);
  return response.json();
}

async function fetchNominatimGeocoding(url) {
  if (nominatimPendingRequests >= 5) throw new Error("OpenStreetMap location search is busy; please retry shortly.");
  nominatimPendingRequests += 1;
  const previous = nominatimQueue;
  let release;
  nominatimQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    const delayMs = Math.max(0, 1000 - (Date.now() - nominatimLastRequestAt));
    if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
    nominatimLastRequestAt = Date.now();
    return await fetchAgricultureJson(url, {
      headers: {
        "Accept-Language": "en",
        "User-Agent": "BrikshyaOS/1.0 (Nepal Agriculture Hub location search)",
      },
      timeoutMs: 8000,
    });
  } finally {
    nominatimPendingRequests -= 1;
    release();
  }
}

function filterAgricultureLocations(locations, districtFilter, provinceFilter) {
  let matches = locations.map(item => ({ ...item, province: normalizeNepalProvince(item.province) }));
  const normalize = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
  const district = normalize(districtFilter);
  const province = normalize(normalizeNepalProvince(provinceFilter));
  if (district) matches = matches.filter(item => normalize(`${item.district} ${item.name}`).includes(district));
  if (province) matches = matches.filter(item => normalize(item.province).includes(province));
  return matches;
}

function normalizeNepalProvince(value) {
  const normalized = String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
  const numberedProvince = normalized.match(/^(?:province)?(?:no)?([1-7])$/);
  if (numberedProvince) {
    return ["", "Koshi", "Madhesh", "Bagmati", "Gandaki", "Lumbini", "Karnali", "Sudurpashchim"][Number(numberedProvince[1])];
  }
  if (normalized.includes("bagamati") || normalized.includes("bagmati")) return "Bagmati";
  if (normalized.includes("sudurpashchim") || normalized.includes("sudurpaschim")) return "Sudurpashchim";
  if (normalized.startsWith("koshi")) return "Koshi";
  if (normalized.startsWith("madhesh")) return "Madhesh";
  if (normalized.startsWith("gandaki")) return "Gandaki";
  if (normalized.startsWith("lumbini")) return "Lumbini";
  if (normalized.startsWith("karnali")) return "Karnali";
  return String(value || "");
}

async function getAgricultureLocations(query, districtFilter, provinceFilter) {
  let openMeteoError = null;
  try {
    const url = new URL(OPEN_METEO_GEOCODING_URL);
    url.search = new URLSearchParams({
      name: query,
      count: "10",
      language: "en",
      format: "json",
      countryCode: "NP",
    }).toString();
    const data = await fetchAgricultureJson(url, { timeoutMs: 8000 });
    const locations = (Array.isArray(data.results) ? data.results : [])
      .filter(item => item.country_code === "NP" && isNepalCoordinate(Number(item.latitude), Number(item.longitude)))
      .map(item => ({
        name: String(item.name || "Unnamed location"),
        province: normalizeNepalProvince(item.admin1),
        district: String(item.admin2 || ""),
        municipality: String(item.admin3 || ""),
        feature: String(item.feature || ""),
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
        elevation: Number.isFinite(Number(item.elevation)) ? Number(item.elevation) : null,
        timezone: String(item.timezone || ""),
      }));
    const matches = filterAgricultureLocations(locations, districtFilter, provinceFilter);
    if (matches.length) {
      return {
        locations: matches,
        source: OPEN_METEO_GEOCODING_URL,
        sourceName: "Open-Meteo Geocoding",
        fetchedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    openMeteoError = error;
    console.warn("Open-Meteo location search failed; trying the rate-limited OpenStreetMap fallback.", error);
  }

  const nominatimKey = `agriculture:nominatim:${query.toLocaleLowerCase()}`;
  const fallback = await getCachedAgricultureData(nominatimKey, 24 * 60 * 60 * 1000, async () => {
    const url = new URL(NOMINATIM_SEARCH_URL);
    url.search = new URLSearchParams({
      q: query,
      format: "jsonv2",
      addressdetails: "1",
      countrycodes: "np",
      limit: "10",
    }).toString();
    const results = await fetchNominatimGeocoding(url);
    const locations = (Array.isArray(results) ? results : [])
      .filter(item => {
        const countryCode = String(item.address?.country_code || "").toLowerCase();
        return (!countryCode || countryCode === "np") && isNepalCoordinate(Number(item.lat), Number(item.lon));
      })
      .map(item => {
        const address = item.address || {};
        const municipality = String(address.municipality || address.city || address.town || address.village || address.hamlet || "");
        return {
          name: String(item.name || municipality || String(item.display_name || "").split(",")[0] || "Unnamed location"),
          province: String(address.state || address.province || ""),
          district: String(address.state_district || address.county || address.district || ""),
          municipality,
          feature: String(item.type || item.category || ""),
          latitude: Number(item.lat),
          longitude: Number(item.lon),
          elevation: null,
          timezone: "",
        };
      });
    return {
      locations,
      source: NOMINATIM_SEARCH_URL,
      sourceName: "OpenStreetMap Nominatim",
      fetchedAt: new Date().toISOString(),
    };
  });
  const matches = filterAgricultureLocations(fallback.locations || [], districtFilter, provinceFilter);
  if (!matches.length && openMeteoError) {
    console.warn("OpenStreetMap fallback returned no Nepal location matches.", openMeteoError);
  }
  return { ...fallback, locations: matches };
}

async function getAgricultureWeather(latitude, longitude) {
  const roundedLatitude = Number(latitude.toFixed(3));
  const roundedLongitude = Number(longitude.toFixed(3));
  const weatherKey = `agriculture:weather:${roundedLatitude}:${roundedLongitude}`;
  const dhmKey = "agriculture:dhm-country-forecast";
  const dhmLocationKey = `agriculture:dhm-location-forecast:${roundedLatitude}:${roundedLongitude}`;
  const weatherUrl = new URL(OPEN_METEO_FORECAST_URL);
  weatherUrl.search = new URLSearchParams({
    latitude: String(roundedLatitude),
    longitude: String(roundedLongitude),
    daily: "precipitation_sum,precipitation_probability_max,temperature_2m_min,temperature_2m_max,temperature_2m_mean,wind_speed_10m_max,et0_fao_evapotranspiration",
    past_days: "7",
    forecast_days: "7",
    timezone: "Asia/Kathmandu",
    temperature_unit: "celsius",
    precipitation_unit: "mm",
  }).toString();
  const [weatherResult, dhmResult, dhmLocationResult] = await Promise.allSettled([
    getCachedAgricultureData(weatherKey, 45 * 60 * 1000, async () => {
      const data = await fetchAgricultureJson(weatherUrl);
      const times = data.daily?.time;
      if (!Array.isArray(times) || !times.length) throw new Error("The weather source returned no daily records.");
      const days = times.map((date, index) => ({
        date,
        rainfallMm: finiteOrNull(data.daily.precipitation_sum?.[index]),
        rainProbabilityPercent: finiteOrNull(data.daily.precipitation_probability_max?.[index]),
        minimumTemperatureC: finiteOrNull(data.daily.temperature_2m_min?.[index]),
        maximumTemperatureC: finiteOrNull(data.daily.temperature_2m_max?.[index]),
        averageTemperatureC: finiteOrNull(data.daily.temperature_2m_mean?.[index]),
        maximumWindSpeedKmh: finiteOrNull(data.daily.wind_speed_10m_max?.[index]),
        referenceEvapotranspirationMm: finiteOrNull(data.daily.et0_fao_evapotranspiration?.[index]),
      }));
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
      const historical = days.filter(day => day.date < today).slice(-7);
      const forecast = days.filter(day => day.date >= today).slice(0, 7);
      return {
        available: true,
        historical,
        forecast,
        elevation: finiteOrNull(data.elevation),
        timezone: data.timezone || "Asia/Kathmandu",
        source: OPEN_METEO_FORECAST_URL,
        sourceName: "Open-Meteo weather model",
        fetchedAt: new Date().toISOString(),
        historicalClassification: "model estimates, not DHM station observations",
      };
    }),
    getCachedAgricultureData(dhmKey, 15 * 60 * 1000, async () => {
      const data = await fetchAgricultureJson(DHM_COUNTRY_FORECAST_URL);
      const issuedAt = data.issue_date || data.update_at || null;
      const issuedMs = issuedAt ? Date.parse(issuedAt) : NaN;
      const ageMs = Date.now() - issuedMs;
      return {
        available: true,
        issuedAt,
        updatedAt: data.update_at || null,
        isFresh: Number.isFinite(ageMs) && ageMs >= -10 * 60 * 1000 && ageMs <= 36 * 60 * 60 * 1000,
        analysis: typeof data.analysis_en === "string" ? data.analysis_en.trim() : "",
        forecasts: [data.en_text_1, data.en_text_2].filter(value => typeof value === "string" && value.trim()).map(value => value.trim()),
        source: DHM_COUNTRY_FORECAST_URL,
        sourceName: "Department of Hydrology and Meteorology (national bulletin)",
        fetchedAt: new Date().toISOString(),
        scope: "national, not a location-specific daily forecast",
      };
    }),
    getCachedAgricultureData(dhmLocationKey, 30 * 60 * 1000, async () => {
      const locationUrl = new URL("https://dhm.gov.np/mfd/api/forecast");
      locationUrl.search = new URLSearchParams({
        lat: String(roundedLatitude),
        lng: String(roundedLongitude),
      }).toString();
      const data = await fetchAgricultureJson(locationUrl);
      if (!Array.isArray(data.daily_forecast)) throw new Error("DHM returned no location-specific daily forecast.");
      const forecast = data.daily_forecast.map(day => ({
        date: String(day.datetime || ""),
        rainfallMm: finiteOrNull(day.accumulated_precipitation),
        rainProbabilityPercent: finiteOrNull(day.precipitation_probability),
        minimumTemperatureC: finiteOrNull(day.min_temperature),
        maximumTemperatureC: finiteOrNull(day.max_temperature),
        averageTemperatureC: finiteOrNull(day.air_temperature),
        maximumWindSpeedKmh: finiteOrNull(day.wind_speed),
      })).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date));
      const forecastDate = data.forecast_date || null;
      const forecastTime = forecastDate ? Date.parse(forecastDate) : NaN;
      const ageMs = Date.now() - forecastTime;
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
      const latestDay = forecast.reduce((latest, day) => day.date > latest ? day.date : latest, "");
      return {
        available: true,
        isFresh: Number.isFinite(ageMs) && ageMs >= -10 * 60 * 1000 && ageMs <= 36 * 60 * 60 * 1000 && latestDay >= today,
        forecastDate,
        forecast,
        place: [data.municipality, data.county, data.province].filter(value => typeof value === "string" && value.trim()).join(", "),
        source: "https://dhm.gov.np/mfd/api/forecast",
        sourceName: "Department of Hydrology and Meteorology location forecast",
        fetchedAt: new Date().toISOString(),
      };
    }),
  ]);
  const weather = weatherResult.status === "fulfilled"
    ? weatherResult.value
    : {
      available: false,
      error: `Open-Meteo forecast unavailable: ${weatherResult.reason instanceof Error ? weatherResult.reason.message : "the request failed."}`,
      source: OPEN_METEO_FORECAST_URL,
    };
  const dhm = dhmResult.status === "fulfilled"
    ? dhmResult.value
    : {
      available: false,
      error: `DHM national bulletin unavailable: ${dhmResult.reason instanceof Error ? dhmResult.reason.message : "the request failed."}`,
      source: DHM_COUNTRY_FORECAST_URL,
    };
  const dhmLocationForecast = dhmLocationResult.status === "fulfilled"
    ? dhmLocationResult.value
    : {
      available: false,
      error: `DHM location forecast unavailable: ${dhmLocationResult.reason instanceof Error ? dhmLocationResult.reason.message : "the request failed."}`,
      source: "https://dhm.gov.np/mfd/api/forecast",
    };
  if (!weather.available) console.warn("Agriculture weather source is unavailable.", weatherResult.status === "rejected" ? weatherResult.reason : weather.error);
  if (!dhm.available) console.warn("DHM national agriculture bulletin is unavailable.", dhmResult.status === "rejected" ? dhmResult.reason : dhm.error);
  if (!dhmLocationForecast.available) console.warn("DHM location forecast is unavailable.", dhmLocationResult.status === "rejected" ? dhmLocationResult.reason : dhmLocationForecast.error);
  return {
    location: { latitude: roundedLatitude, longitude: roundedLongitude },
    weather,
    dhm,
    dhmLocationForecast,
    fetchedAt: new Date().toISOString(),
  };
}

function finiteOrNull(value) {
  return value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
}

async function handleAgricultureApi(req, res, url) {
  const address = req.socket.remoteAddress || "unknown";
  const attempt = agricultureRateLimits.get(address);
  if (agricultureRateLimits.size > 5000) {
    for (const [key, value] of agricultureRateLimits) if (value.resetAt <= Date.now()) agricultureRateLimits.delete(key);
  }
  if (attempt && attempt.count >= 40 && attempt.resetAt > Date.now()) {
    return sendJson(res, 429, { error: "Too many agriculture lookups. Please wait a few minutes and try again." });
  }
  if (!attempt || attempt.resetAt <= Date.now()) agricultureRateLimits.set(address, { count: 1, resetAt: Date.now() + 5 * 60 * 1000 });
  else attempt.count += 1;
  if (url.pathname === "/api/agriculture/locations") {
    const place = String(url.searchParams.get("q") || "").trim().replace(/\s+/g, " ");
    const district = String(url.searchParams.get("district") || "").trim().replace(/\s+/g, " ");
    const province = String(url.searchParams.get("province") || "").trim().replace(/\s+/g, " ");
    const query = place || district;
    if (query.length < 2 || query.length > 120 || district.length > 120 || province.length > 80) {
      return sendJson(res, 400, { error: "Enter a Nepal location using 2–120 characters." });
    }
    const key = `agriculture:locations:${query.toLocaleLowerCase()}:${district.toLocaleLowerCase()}:${province.toLocaleLowerCase()}`;
    try {
      return sendJson(res, 200, await getCachedAgricultureData(key, 24 * 60 * 60 * 1000, () => getAgricultureLocations(query, district, province)));
    } catch (error) {
      console.warn("Nepal agriculture location search is unavailable.", error);
      return sendJson(res, 503, {
        error: "Location search is temporarily unavailable. You can still select a point on the Nepal map.",
        source: OPEN_METEO_GEOCODING_URL,
      });
    }
  }
  const coordinates = validCoordinates(url.searchParams.get("latitude"), url.searchParams.get("longitude"));
  if (coordinates.latitude == null || coordinates.longitude == null) {
    return sendJson(res, 400, { error: "Provide latitude and longitude for a Nepal location." });
  }
  return sendJson(res, 200, await getAgricultureWeather(coordinates.latitude, coordinates.longitude));
}

function getLoginAttemptKey(req, email) {
  return `${req.socket.remoteAddress || "unknown"}:${email}`;
}
function checkLoginAttempts(req, email) {
  const key = getLoginAttemptKey(req, email);
  if (loginAttempts.size > 5000) {
    for (const [attemptKey, attempt] of loginAttempts) if (attempt.resetAt <= Date.now()) loginAttempts.delete(attemptKey);
  }
  const attempt = loginAttempts.get(key);
  if (attempt && attempt.count >= 12 && attempt.resetAt > Date.now()) {
    throw Object.assign(new Error("Too many sign-in attempts. Try again in 15 minutes."), { status: 429 });
  }
  if (!attempt || attempt.resetAt <= Date.now()) loginAttempts.set(key, { count: 0, resetAt: Date.now() + 15 * 60 * 1000 });
  return key;
}
function recordFailedLogin(key) {
  const attempt = loginAttempts.get(key);
  if (attempt) attempt.count += 1;
}

async function withDatabaseLock(callback) {
  const previous = databaseQueue;
  let release;
  databaseQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try { return await callback(); } finally { release(); }
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  if (req.method === "GET" && pathname === "/api/config") {
    return sendJson(res, 200, { development: isDevelopment, demoAccounts: isDevelopment ? demoAccounts.map(({ email, password, role }) => ({ email, password, role })) : [] });
  }
  if (req.method === "GET" && pathname === "/api/energy/nea/maintenance") {
    try {
      return sendJson(res, 200, await getNeaMaintenanceData());
    } catch (error) {
      console.error("Could not retrieve the official NEA maintenance schedule.", error);
      return sendJson(res, 503, {
        error: "Official NEA maintenance information is temporarily unavailable.",
        source: NEA_MAINTENANCE_URL,
      });
    }
  }
  if (req.method === "GET" && pathname === "/api/energy/nea/offices") {
    try {
      return sendJson(res, 200, await getNeaOfficeDirectory());
    } catch (error) {
      console.error("Could not retrieve the official NEA distribution-office directory.", error);
      return sendJson(res, 503, {
        error: "Official NEA service-centre contacts are temporarily unavailable.",
        source: NEA_OFFICE_DIRECTORY_URL,
      });
    }
  }

  if (["POST", "PATCH", "DELETE"].includes(req.method) && req.headers.origin) {
    let origin;
    try { origin = new URL(req.headers.origin); } catch { return sendJson(res, 403, { error: "Invalid request origin." }); }
    if (origin.host !== req.headers.host) return sendJson(res, 403, { error: "Cross-origin changes are not allowed." });
  }

  const { db } = await readDb();
  const user = currentUser(req, db);

  if (req.method === "POST" && pathname === "/api/auth/register") {
    const body = await jsonBody(req);
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = body.role;
    const phone = String(body.phone || "").trim();
    const address = String(body.address || "").trim();
    if (fullName.length < 2 || fullName.length > 100 || !validEmail(email)) return sendJson(res, 400, { error: "Enter a full name and valid email address." });
    if (password.length < 10 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return sendJson(res, 400, { error: "Use 10–128 characters with uppercase, lowercase, a number, and a symbol." });
    }
    if (!["citizen", "social_worker"].includes(role)) return sendJson(res, 400, { error: "Choose citizen or social worker registration." });
    if (!validPhone(phone) || address.length < 3 || address.length > 160) return sendJson(res, 400, { error: "Enter a valid phone number and a general address (3–160 characters)." });
    if (db.users.some(item => item.email === email)) return sendJson(res, 409, { error: "An account already exists for this email." });
    let application = null;
    if (role === "social_worker") {
      const citizenshipId = String(body.citizenshipId || "").trim();
      const reason = String(body.reason || "").trim();
      if (citizenshipId.length < 4 || citizenshipId.length > 40 || reason.length < 20 || reason.length > 1000 || body.policyAccepted !== true) {
        return sendJson(res, 400, { error: "Social worker applications need a citizenship ID, a reason of 20–1000 characters, and policy acceptance." });
      }
      const document = validateDataUrl(body.citizenshipDocument, ["image/jpeg", "image/png", "application/pdf"], identityDocumentLimitBytes, "Citizenship document");
      if (!document) return sendJson(res, 400, { error: "Upload a citizenship document (JPEG, PNG, or PDF; up to 2 MB)." });
      application = {
        id: newId("application"), citizenshipIdEncrypted: encryptValue(citizenshipId),
        citizenshipDocumentEncrypted: encryptValue(document), reason, policyAccepted: true,
        verificationStatus: "Pending Verification", submittedAt: new Date().toISOString(),
      };
    }
    const record = {
      id: newId("user"), fullName, email, role,
      accountStatus: role === "social_worker" ? "Pending Verification" : "Approved",
      password: hashPassword(password), phone, address, createdAt: new Date().toISOString(),
    };
    db.users.push(record);
    if (application) db.socialApplications.push({ ...application, userId: record.id });
    notification(db, record.id, "Account created", role === "social_worker" ? "Your application is pending administrator verification." : "Welcome to Brikshya OS.");
    await writeDb(db);
    return sendJson(res, 201, { user: safeUser(record), accountStatus: record.accountStatus });
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await jsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const attemptKey = checkLoginAttempts(req, email);
    const record = db.users.find(item => item.email === email);
    const password = String(body.password || "");
    const passwordMatches = password.length <= 128 && verifyPassword(password, record?.password || dummyPasswordHash);
    if (!record || record.accountStatus === "Suspended" || !passwordMatches) {
      recordFailedLogin(attemptKey);
      return sendJson(res, 401, { error: "Invalid email or password." });
    }
    if (record.accountStatus !== "Approved") return sendJson(res, 403, { error: `Account status: ${record.accountStatus}.` });
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { userId: record.id, expiresAt: Date.now() + sessionLifetimeSeconds * 1000 });
    loginAttempts.delete(attemptKey);
    const secure = req.socket.encrypted || process.env.BRIKSHYA_COOKIE_SECURE === "true" ? "; Secure" : "";
    return sendJson(res, 200, { user: safeUser(record) }, {
      "Set-Cookie": `brikshya_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionLifetimeSeconds}${secure}`,
    });
  }
  if (req.method === "POST" && pathname === "/api/auth/logout") {
    sessions.delete(cookies(req).brikshya_session);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": "brikshya_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }
  if (req.method === "GET" && pathname === "/api/auth/me") {
    return sendJson(res, 200, { user: safeUser(user) });
  }
  if (req.method === "GET" && pathname === "/api/water/stations") {
    return sendJson(res, 200, { stations: waterStationList(db) });
  }
  const waterMeasurementsRoute = pathname.match(/^\/api\/water\/stations\/([^/]+)\/measurements$/);
  if (req.method === "GET" && waterMeasurementsRoute) {
    const stationId = decodeURIComponent(waterMeasurementsRoute[1]);
    if (!waterStationList(db).some(station => station.id === stationId)) return sendJson(res, 404, { error: "Water monitoring station not found." });
    const measurements = db.waterMeasurements
      .filter(item => item.stationId === stationId)
      .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt))
      .map(publicWaterMeasurement);
    return sendJson(res, 200, { measurements });
  }
  if (req.method === "POST" && pathname === "/api/admin/water/stations") {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const body = await jsonBody(req);
    const name = String(body.name || "").trim();
    const river = String(body.river || "").trim();
    const source = String(body.source || "").trim();
    const { latitude, longitude } = validCoordinates(body.latitude, body.longitude);
    if (name.length < 2 || name.length > 120 || river.length < 2 || river.length > 120 || source.length < 3 || source.length > 300 || latitude == null || longitude == null) {
      return sendJson(res, 400, { error: "Provide a station name, water body, source, and valid Nepal coordinates." });
    }
    if (waterStationList(db).some(station => station.name.toLowerCase() === name.toLowerCase() && station.river.toLowerCase() === river.toLowerCase())) {
      return sendJson(res, 409, { error: "That water monitoring station is already listed." });
    }
    const station = {
      id: newId("water-station"), name, river, latitude, longitude, source,
      sourceType: "Administrator-added station", directoryCheckedOn: null, lastUpdatedAt: null, createdBy: user.id,
    };
    db.waterStations.push(station);
    logActivity(db, user, "added", "water-station", station.id, `${river} · ${name}`);
    await writeDb(db);
    return sendJson(res, 201, { station });
  }
  const waterMeasurementCreateRoute = pathname.match(/^\/api\/admin\/water\/stations\/([^/]+)\/measurements$/);
  if (req.method === "POST" && waterMeasurementCreateRoute) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const stationId = decodeURIComponent(waterMeasurementCreateRoute[1]);
    if (!waterStationList(db).some(station => station.id === stationId)) return sendJson(res, 404, { error: "Water monitoring station not found." });
    const body = await jsonBody(req);
    const measurement = {
      id: newId("water-measurement"),
      ...buildWaterMeasurement(body, stationId, user),
      corrections: [],
      createdAt: new Date().toISOString(),
    };
    db.waterMeasurements.unshift(measurement);
    logActivity(db, user, "recorded", "water-measurement", measurement.id, `${measurement.parameter} at ${stationId}`);
    await writeDb(db);
    return sendJson(res, 201, { measurement: publicWaterMeasurement(measurement, true) });
  }
  if (req.method === "GET" && pathname === "/api/reports") {
    if (!requireRole(user, ["citizen", "social_worker", "admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Not permitted." : "Authentication required." });
    const visible = user.role === "citizen" ? db.reports.filter(report => report.citizenId === user.id) : db.reports;
    return sendJson(res, 200, { reports: visible.map(report => publicReport(report, db)) });
  }
  if (req.method === "POST" && pathname === "/api/reports") {
    if (!requireRole(user, ["citizen"])) return sendJson(res, user ? 403 : 401, { error: user ? "Only approved citizens can submit reports." : "Authentication required." });
    const body = await jsonBody(req);
    const type = String(body.type || "").trim();
    const location = String(body.location || "").trim();
    const description = String(body.description || "").trim();
    if (!categories.includes(type) || location.length < 2 || location.length > 160 || description.length < 10 || description.length > 2000) {
      return sendJson(res, 400, { error: "Choose a report category, enter a location, and describe the observation in 10–2000 characters." });
    }
    const { latitude, longitude } = validCoordinates(body.latitude, body.longitude);
    const photo = validateDataUrl(body.photo, ["image/jpeg", "image/png", "image/webp"], reportPhotoLimitBytes, "Report photo");
    const report = {
      id: newId("report"), citizenId: user.id, type, location, description,
      latitude, longitude, photoEncrypted: encryptValue(photo), priority: "Normal",
      status: "Submitted", assignedWorkerId: null, updates: [], createdAt: new Date().toISOString(),
    };
    db.reports.unshift(report);
    if (pointEligibleReportTypes.has(type) && !db.contributions.some(item => item.reportId === report.id)) {
      db.contributions.unshift({
        id: newId("contribution"), userId: user.id, activityType: "Verified environmental report",
        points: 0, verificationStatus: "Pending", createdAt: new Date().toISOString(),
        reportId: report.id, verifiedAt: null, verifiedBy: null, idempotencyKey: `report:${report.id}`,
      });
    }
    notification(db, user.id, "Report submitted", `Your report in ${report.location} was submitted.`);
    for (const admin of db.users.filter(item => item.role === "admin" && item.accountStatus === "Approved")) {
      notification(db, admin.id, "New environmental report", `A report was submitted in ${report.location}.`);
    }
    await writeDb(db);
    return sendJson(res, 201, { report: publicReport(report, db) });
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/reports/")) {
    if (!requireRole(user, ["social_worker", "admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Only approved workers and administrators can manage reports." : "Authentication required." });
    const id = pathname.slice("/api/reports/".length);
    const report = db.reports.find(item => item.id === id);
    if (!report) return sendJson(res, 404, { error: "Report not found." });
    const body = await jsonBody(req);
    const isAdmin = user.role === "admin";
    if (!isAdmin && report.assignedWorkerId !== user.id) return sendJson(res, 403, { error: "Only the assigned social worker can update this report." });
    if (!isAdmin && (body.priority !== undefined || body.assignedWorkerId !== undefined)) return sendJson(res, 403, { error: "Only administrators can change priority or assignment." });
    const previousStatus = report.status;
    if (body.status !== undefined) {
      if (!statuses.includes(body.status)) return sendJson(res, 400, { error: "Choose a valid report status." });
      if (!isAdmin) {
        const transitions = {
          Submitted: ["Submitted", "Under Review"],
          "Under Review": ["Under Review", "In Progress"],
          Verified: ["Verified", "In Progress"],
          Assigned: ["Assigned", "In Progress"],
          "In Progress": ["In Progress", "Resolved"],
          "Referred to Government": ["Referred to Government", "In Progress", "Resolved"],
          Resolved: ["Resolved"],
          Rejected: ["Rejected"],
        };
        if (!transitions[report.status]?.includes(body.status)) return sendJson(res, 409, { error: "That status transition is not allowed for a social worker." });
      }
      report.status = body.status;
    }
    if (body.priority !== undefined) {
      if (!isAdmin || !priorities.includes(body.priority)) return sendJson(res, isAdmin ? 400 : 403, { error: "Choose a valid priority; only administrators can change it." });
      report.priority = body.priority;
    }
    if (body.assignedWorkerId !== undefined) {
      if (!isAdmin) return sendJson(res, 403, { error: "Only administrators can assign reports." });
      if (body.assignedWorkerId === null || body.assignedWorkerId === "") report.assignedWorkerId = null;
      else {
        const worker = db.users.find(item => item.id === body.assignedWorkerId && item.role === "social_worker" && item.accountStatus === "Approved");
        if (!worker) return sendJson(res, 400, { error: "Select an approved social worker." });
        report.assignedWorkerId = worker.id;
      }
    }
    const notes = String(body.notes || "").trim();
    if (notes.length > 2000) return sendJson(res, 400, { error: "Progress notes cannot exceed 2000 characters." });
    if (body.status === undefined && body.priority === undefined && body.assignedWorkerId === undefined && !notes) {
      return sendJson(res, 400, { error: "Provide a status, assignment, priority, or progress note to save." });
    }
    report.updatedAt = new Date().toISOString();
    report.updates.unshift({
      id: newId("update"), updatedBy: user.id, updaterName: user.fullName,
      previousStatus, status: report.status, notes, createdAt: report.updatedAt,
    });
    const contribution = db.contributions.find(item => item.reportId === report.id);
    if (report.status === "Resolved" && contribution) {
      if (contribution.verificationStatus !== "Approved") {
        contribution.verificationStatus = "Approved";
        contribution.points = pointRule(db, contribution.activityType);
        contribution.verifiedAt = report.updatedAt;
        contribution.verifiedBy = user.id;
        recordPointTransaction(db, contribution.userId, contribution.id, contribution.points, "Environmental report verified as resolved.", user);
      }
    } else if (report.status !== "Resolved" && previousStatus === "Resolved" && contribution) {
      recordPointTransaction(db, contribution.userId, contribution.id, -contribution.points, "Resolved report reopened; points withdrawn pending re-verification.", user);
      contribution.verificationStatus = "Pending";
      contribution.points = 0;
      contribution.verifiedAt = null;
      contribution.verifiedBy = null;
    }
    if (previousStatus !== report.status || notes || body.priority !== undefined || body.assignedWorkerId !== undefined) {
      logActivity(db, user, "updated", "report", report.id, `Status ${previousStatus} → ${report.status}${notes ? `; ${notes}` : ""}`);
    }
    notification(db, report.citizenId, "Report updated", `Your report in ${report.location} is now ${report.status}.`);
    await writeDb(db);
    return sendJson(res, 200, { report: publicReport(report, db) });
  }

  if (req.method === "POST" && pathname === "/api/contributions/activities") {
    if (!requireRole(user, ["citizen"])) return sendJson(res, user ? 403 : 401, { error: user ? "Citizen account required." : "Authentication required." });
    const body = await jsonBody(req);
    const allowedActivities = ["Recycling activity", "Community cleanup", "Tree planting"];
    const activityType = String(body.activityType || "").trim();
    const description = String(body.description || "").trim();
    if (!allowedActivities.includes(activityType) || description.length < 10 || description.length > 1000) {
      return sendJson(res, 400, { error: "Choose an activity and describe the contribution in 10–1000 characters." });
    }
    const proof = validateDataUrl(body.proof, ["image/jpeg", "image/png", "image/webp"], reportPhotoLimitBytes, "Contribution evidence");
    const day = new Date().toISOString().slice(0, 10);
    const idempotencyKey = crypto.createHash("sha256").update(`${user.id}|${activityType}|${description.toLowerCase().replace(/\s+/g, " ")}|${day}`).digest("hex");
    if (db.contributions.some(item => item.idempotencyKey === idempotencyKey)) {
      return sendJson(res, 409, { error: "A matching activity was already submitted today; duplicate submissions are not accepted." });
    }
    const contribution = {
      id: newId("contribution"), userId: user.id, activityType, description,
      proofEncrypted: encryptValue(proof), points: 0, verificationStatus: "Pending",
      createdAt: new Date().toISOString(), verifiedAt: null, verifiedBy: null, reportId: null, idempotencyKey,
    };
    db.contributions.unshift(contribution);
    for (const admin of db.users.filter(item => item.role === "admin" && item.accountStatus === "Approved")) {
      notification(db, admin.id, "Contribution awaits verification", `${activityType} submitted by ${user.fullName}.`);
    }
    await writeDb(db);
    return sendJson(res, 201, { contribution: { id: contribution.id, activityType, verificationStatus: contribution.verificationStatus, createdAt: contribution.createdAt } });
  }
  if (req.method === "GET" && pathname === "/api/contributions") {
    if (!requireRole(user, ["citizen"])) return sendJson(res, user ? 403 : 401, { error: user ? "Citizen account required." : "Authentication required." });
    const contributions = db.contributions.filter(item => item.userId === user.id).map(item => {
      const report = db.reports.find(candidate => candidate.id === item.reportId);
      return { id: item.id, activityType: item.activityType, description: item.description || "", points: item.points, verificationStatus: item.verificationStatus, createdAt: item.createdAt, verifiedAt: item.verifiedAt, reportLocation: report?.location || "Environmental activity" };
    });
    const transactions = db.pointTransactions.filter(item => item.userId === user.id).map(item => ({
      id: item.id, contributionId: item.contributionId, delta: item.delta, reason: item.reason,
      actorName: item.actorName, createdAt: item.createdAt,
    }));
    return sendJson(res, 200, { contributions, transactions, points: contributions.filter(item => item.verificationStatus === "Approved").reduce((sum, item) => sum + item.points, 0) });
  }
  if (req.method === "GET" && pathname === "/api/leaderboard") {
    if (!requireRole(user, ["citizen", "social_worker", "admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Not permitted." : "Authentication required." });
    const ranked = db.users.filter(item => item.role === "citizen" && item.accountStatus === "Approved").map(citizen => {
      const contributions = db.contributions.filter(item => item.userId === citizen.id && item.verificationStatus === "Approved");
      return { id: citizen.id, name: citizen.fullName, points: contributions.reduce((sum, item) => sum + item.points, 0), approved: contributions.length };
    }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    return sendJson(res, 200, { leaderboard: ranked.map((item, index) => ({ ...item, rank: index + 1 })) });
  }
  if (req.method === "POST" && pathname === "/api/feedback") {
    if (!requireRole(user, ["citizen", "social_worker", "admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "An approved account is required." : "Authentication required." });
    const body = await jsonBody(req);
    const message = String(body.message || "").trim();
    const category = String(body.category || "Suggestion").trim();
    if (message.length < 8 || message.length > 2000 || category.length > 80) return sendJson(res, 400, { error: "Feedback must be 8–2000 characters with a valid category." });
    const feedback = { id: newId("feedback"), userId: user.id, category, message, status: "Submitted", createdAt: new Date().toISOString(), updates: [] };
    db.feedback.unshift(feedback);
    for (const admin of db.users.filter(item => item.role === "admin" && item.accountStatus === "Approved")) notification(db, admin.id, "New feedback", "A community member submitted feedback.");
    await writeDb(db);
    return sendJson(res, 201, { feedback });
  }
  if (req.method === "GET" && pathname === "/api/notifications") {
    if (!user) return sendJson(res, 401, { error: "Authentication required." });
    return sendJson(res, 200, { notifications: db.notifications.filter(item => item.userId === user.id) });
  }
  if (req.method === "POST" && pathname === "/api/notifications/read") {
    if (!user) return sendJson(res, 401, { error: "Authentication required." });
    for (const item of db.notifications) if (item.userId === user.id) item.read = true;
    await writeDb(db);
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === "GET" && pathname === "/api/government/referrals") {
    if (!requireRole(user, ["government", "admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Government representative permission required." : "Authentication required." });
    const referrals = db.governmentReferrals
      .slice()
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(referral => publicReferral(referral, db));
    return sendJson(res, 200, { referrals, demo: true });
  }
  if (req.method === "POST" && pathname === "/api/admin/referrals") {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const body = await jsonBody(req);
    const reportId = String(body.reportId || "");
    const authority = String(body.authority || "").trim();
    const report = db.reports.find(item => item.id === reportId);
    if (!report) return sendJson(res, 404, { error: "Environmental report not found." });
    if (!["Verified", "Assigned", "In Progress"].includes(report.status)) return sendJson(res, 409, { error: "Verify the report before creating a government demonstration referral." });
    if (authority.length < 2 || authority.length > 180) return sendJson(res, 400, { error: "Enter the relevant authority name (2–180 characters)." });
    if (db.governmentReferrals.some(item => item.reportId === report.id && !["Closed (Demo)", "Resolved (Demo)"].includes(item.status))) {
      return sendJson(res, 409, { error: "An active government referral already exists for this report." });
    }
    const now = new Date().toISOString();
    const referral = {
      id: newId("referral"), referralId: `BRK-${crypto.randomUUID().toUpperCase()}`,
      reportId: report.id, authority, referredAt: now, createdAt: now, lastUpdatedAt: now,
      status: "Referred (Demo)", responseNotes: "", isDemo: true,
      createdBy: user.id,
      updates: [{ id: newId("referral-update"), previousStatus: null, status: "Referred (Demo)", updatedBy: user.id, updaterName: user.fullName, actorRole: user.role, notes: "Demonstration referral created; not sent to an authority.", createdAt: now }],
    };
    db.governmentReferrals.unshift(referral);
    const previousStatus = report.status;
    report.status = "Referred to Government";
    report.updatedAt = now;
    report.updates.unshift({ id: newId("update"), previousStatus, status: report.status, updatedBy: user.id, updaterName: user.fullName, notes: "Government coordination demonstration referral created.", createdAt: now });
    logActivity(db, user, "created demo referral", "government-referral", referral.id, `${referral.referralId} · ${authority}`);
    notification(db, report.citizenId, "Government demo referral created", `A demonstration referral was created for your report. It is not connected to an official government system.`);
    await writeDb(db);
    return sendJson(res, 201, { referral: publicReferral(referral, db), demo: true });
  }
  if (req.method === "GET" && pathname.startsWith("/api/admin/")) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    if (pathname === "/api/admin/overview") {
      const approvedWorkers = db.users.filter(item => item.role === "social_worker" && item.accountStatus === "Approved").length;
      return sendJson(res, 200, {
        users: db.users.length, citizens: db.users.filter(item => item.role === "citizen").length,
        socialWorkers: db.users.filter(item => item.role === "social_worker").length,
        activeSocialWorkers: approvedWorkers,
        pendingApplications: db.socialApplications.filter(item => item.verificationStatus === "Pending Verification").length,
        reports: db.reports.length, pendingReports: db.reports.filter(item => !["Resolved", "Rejected"].includes(item.status)).length,
        verifiedReports: db.reports.filter(item => ["Verified", "Assigned", "In Progress", "Referred to Government", "Resolved"].includes(item.status)).length,
        resolvedReports: db.reports.filter(item => item.status === "Resolved").length,
        rejectedReports: db.reports.filter(item => item.status === "Rejected").length,
        governmentReferrals: db.governmentReferrals.length,
        feedback: db.feedback.length, activityEvents: db.activityLogs.length,
      });
    }
    if (pathname === "/api/admin/users") {
      return sendJson(res, 200, { users: db.users.map(item => ({ ...safeUser(item), phone: item.phone || "", address: item.address || "" })) });
    }
    if (pathname === "/api/admin/reports") return sendJson(res, 200, { reports: db.reports.map(report => publicReport(report, db)) });
    if (pathname === "/api/admin/referrals") {
      const referrals = db.governmentReferrals
        .slice()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map(referral => publicReferral(referral, db));
      const eligibleReports = db.reports
        .filter(report => ["Verified", "Assigned", "In Progress"].includes(report.status))
        .filter(report => !db.governmentReferrals.some(referral => referral.reportId === report.id && !["Closed (Demo)", "Resolved (Demo)"].includes(referral.status)))
        .map(report => ({ id: report.id, category: report.type, location: report.location, status: report.status, createdAt: report.createdAt }));
      return sendJson(res, 200, { referrals, eligibleReports, demo: true });
    }
    if (pathname === "/api/admin/water/stations") return sendJson(res, 200, { stations: waterStationList(db) });
    const adminWaterMeasurementsRoute = pathname.match(/^\/api\/admin\/water\/stations\/([^/]+)\/measurements$/);
    if (adminWaterMeasurementsRoute) {
      const stationId = decodeURIComponent(adminWaterMeasurementsRoute[1]);
      if (!waterStationList(db).some(station => station.id === stationId)) return sendJson(res, 404, { error: "Water monitoring station not found." });
      return sendJson(res, 200, {
        measurements: db.waterMeasurements.filter(item => item.stationId === stationId)
          .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt))
          .map(item => publicWaterMeasurement(item, true)),
      });
    }
    const waterSupportingReportRoute = pathname.match(/^\/api\/admin\/water\/measurements\/([^/]+)\/supporting-report$/);
    if (waterSupportingReportRoute) {
      const measurement = db.waterMeasurements.find(item => item.id === decodeURIComponent(waterSupportingReportRoute[1]));
      if (!measurement) return sendJson(res, 404, { error: "Water-quality measurement not found." });
      return sendJson(res, 200, { document: measurement.supportingReportEncrypted ? decryptValue(measurement.supportingReportEncrypted) : null });
    }
    if (pathname === "/api/admin/point-rules") return sendJson(res, 200, { rules: db.pointRules });
    if (pathname === "/api/admin/contributions") {
      const contributions = db.contributions.map(item => ({
        id: item.id, userId: item.userId, activityType: item.activityType, description: item.description || "",
        points: item.points, verificationStatus: item.verificationStatus, createdAt: item.createdAt,
        verifiedAt: item.verifiedAt, verifiedBy: item.verifiedBy, reportId: item.reportId || null,
        userName: db.users.find(person => person.id === item.userId)?.fullName || "Unknown member",
      }));
      return sendJson(res, 200, { contributions });
    }
    const contributionProofRoute = pathname.match(/^\/api\/admin\/contributions\/([^/]+)\/proof$/);
    if (contributionProofRoute) {
      const contribution = db.contributions.find(item => item.id === decodeURIComponent(contributionProofRoute[1]));
      if (!contribution) return sendJson(res, 404, { error: "Contribution not found." });
      return sendJson(res, 200, { proof: contribution.proofEncrypted ? decryptValue(contribution.proofEncrypted) : null });
    }
    if (pathname === "/api/admin/activity") return sendJson(res, 200, { activity: db.activityLogs.slice(0, 100) });
    if (pathname === "/api/admin/feedback") {
      return sendJson(res, 200, { feedback: db.feedback.map(item => ({ ...item, userName: db.users.find(person => person.id === item.userId)?.fullName || "Unknown member" })) });
    }
    if (pathname === "/api/admin/social-workers") {
      const applications = db.socialApplications.map(item => ({
        id: item.id, userId: item.userId, verificationStatus: item.verificationStatus,
        submittedAt: item.submittedAt, fullName: db.users.find(person => person.id === item.userId)?.fullName || "Unknown applicant",
        email: db.users.find(person => person.id === item.userId)?.email || "",
        phone: db.users.find(person => person.id === item.userId)?.phone || "",
        address: db.users.find(person => person.id === item.userId)?.address || "",
        citizenshipId: item.citizenshipIdEncrypted ? decryptValue(item.citizenshipIdEncrypted) : String(item.citizenshipId || ""),
        citizenshipIdMasked: maskedId(item.citizenshipIdEncrypted ? decryptValue(item.citizenshipIdEncrypted) : item.citizenshipId),
        citizenshipDocument: item.citizenshipDocumentEncrypted ? decryptValue(item.citizenshipDocumentEncrypted) : item.citizenshipDocument || null,
        reason: item.reason || "", policyAccepted: item.policyAccepted === true,
      }));
      return sendJson(res, 200, { applications });
    }
  }
  if (req.method === "PATCH" && pathname === "/api/admin/point-rules") {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const body = await jsonBody(req);
    if (!Array.isArray(body.rules) || body.rules.length !== pointRuleDefaults.length) {
      return sendJson(res, 400, { error: "Provide every supported contribution point rule." });
    }
    const updates = new Map();
    for (const item of body.rules) {
      if (!pointRuleDefaults.some(([activityType]) => activityType === item.activityType) || !Number.isInteger(item.points) || item.points < 0 || item.points > 1000 || updates.has(item.activityType)) {
        return sendJson(res, 400, { error: "Point rules must use supported activity names and integer values from 0 to 1000." });
      }
      updates.set(item.activityType, item.points);
    }
    const now = new Date().toISOString();
    for (const rule of db.pointRules) {
      if (!updates.has(rule.activityType)) continue;
      const previousPoints = rule.points;
      rule.points = updates.get(rule.activityType);
      rule.updatedAt = now;
      if (previousPoints !== rule.points) logActivity(db, user, "changed points rule", "point-rule", rule.id, `${rule.activityType}: ${previousPoints} → ${rule.points}`);
    }
    await writeDb(db);
    return sendJson(res, 200, { rules: db.pointRules });
  }
  const adminContributionRoute = pathname.match(/^\/api\/admin\/contributions\/([^/]+)$/);
  if (req.method === "PATCH" && adminContributionRoute) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const contribution = db.contributions.find(item => item.id === decodeURIComponent(adminContributionRoute[1]));
    if (!contribution) return sendJson(res, 404, { error: "Contribution not found." });
    if (contribution.reportId) return sendJson(res, 409, { error: "Report contributions are verified through the report status workflow." });
    const body = await jsonBody(req);
    const notes = String(body.notes || "").trim();
    if (body.verificationStatus !== undefined && !["Approved", "Rejected", "Pending"].includes(body.verificationStatus)) {
      return sendJson(res, 400, { error: "Choose Approved, Rejected, or Pending for the contribution review." });
    }
    if (body.points !== undefined && (!Number.isInteger(body.points) || body.points < 0 || body.points > 5000 || notes.length < 10)) {
      return sendJson(res, 400, { error: "Manual point changes need an integer from 0 to 5000 and an audit note of at least 10 characters." });
    }
    if (body.verificationStatus === undefined && body.points === undefined) return sendJson(res, 400, { error: "Provide a verification decision or a points adjustment." });
    const previousPoints = contribution.points;
    const nextStatus = body.verificationStatus || contribution.verificationStatus;
    let nextPoints = body.points;
    if (nextPoints === undefined) nextPoints = nextStatus === "Approved" ? pointRule(db, contribution.activityType) : 0;
    if (nextStatus !== "Approved" && nextPoints > 0) return sendJson(res, 400, { error: "Pending or rejected contributions cannot retain awarded points." });
    contribution.verificationStatus = nextStatus;
    contribution.points = nextPoints;
    contribution.verifiedAt = nextStatus === "Approved" ? new Date().toISOString() : null;
    contribution.verifiedBy = nextStatus === "Approved" ? user.id : null;
    contribution.updatedAt = new Date().toISOString();
    const delta = nextPoints - previousPoints;
    recordPointTransaction(db, contribution.userId, contribution.id, delta, notes || `Contribution ${nextStatus.toLowerCase()} by administrator.`, user);
    logActivity(db, user, body.points === undefined ? "reviewed contribution" : "adjusted contribution points", "contribution", contribution.id, notes || `${previousPoints} → ${nextPoints}`);
    notification(db, contribution.userId, "Contribution reviewed", `Your ${contribution.activityType.toLowerCase()} contribution is ${nextStatus.toLowerCase()}.`);
    await writeDb(db);
    return sendJson(res, 200, { contribution: { id: contribution.id, activityType: contribution.activityType, points: contribution.points, verificationStatus: contribution.verificationStatus } });
  }
  const adminWaterCorrectionRoute = pathname.match(/^\/api\/admin\/water\/measurements\/([^/]+)$/);
  if (req.method === "PATCH" && adminWaterCorrectionRoute) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const measurement = db.waterMeasurements.find(item => item.id === decodeURIComponent(adminWaterCorrectionRoute[1]));
    if (!measurement) return sendJson(res, 404, { error: "Water-quality measurement not found." });
    const body = await jsonBody(req);
    const correctionNote = String(body.correctionNote || "").trim();
    if (correctionNote.length < 10 || correctionNote.length > 500) return sendJson(res, 400, { error: "A correction history note of 10–500 characters is required." });
    const revised = buildWaterMeasurement(body, measurement.stationId, user);
    if (!body.supportingReport) revised.supportingReportEncrypted = measurement.supportingReportEncrypted || null;
    const previous = Object.fromEntries(["parameter", "value", "unit", "measuredAt", "source", "intendedUse", "standard", "notes"].map(key => [key, measurement[key] ?? null]));
    const now = new Date().toISOString();
    measurement.corrections = Array.isArray(measurement.corrections) ? measurement.corrections : [];
    measurement.corrections.push({ previous, changedBy: user.id, changedByName: user.fullName, note: correctionNote, changedAt: now });
    Object.assign(measurement, revised, { updatedAt: now, createdBy: measurement.createdBy });
    logActivity(db, user, "corrected water measurement", "water-measurement", measurement.id, correctionNote);
    await writeDb(db);
    return sendJson(res, 200, { measurement: publicWaterMeasurement(measurement, true) });
  }
  const adminReferralRoute = pathname.match(/^\/api\/admin\/referrals\/([^/]+)$/);
  const governmentReferralRoute = pathname.match(/^\/api\/government\/referrals\/([^/]+)$/);
  if (req.method === "PATCH" && (adminReferralRoute || governmentReferralRoute)) {
    const isAdminRoute = Boolean(adminReferralRoute);
    const allowed = isAdminRoute ? requireRole(user, ["admin"]) : requireRole(user, ["government", "admin"]);
    if (!allowed) return sendJson(res, user ? 403 : 401, { error: user ? "This account cannot update government referrals." : "Authentication required." });
    const route = adminReferralRoute || governmentReferralRoute;
    const referral = db.governmentReferrals.find(item => item.id === decodeURIComponent(route[1]));
    if (!referral) return sendJson(res, 404, { error: "Government demonstration referral not found." });
    const body = await jsonBody(req);
    const status = String(body.status || "");
    const notes = String(body.notes || "").trim();
    if (!(isAdminRoute ? referralStatuses : governmentResponseStatuses).includes(status) || notes.length > 2000) {
      return sendJson(res, 400, { error: "Choose a valid demonstration status and keep response notes under 2000 characters." });
    }
    if (!isAdminRoute) {
      const oldIndex = referralStatuses.indexOf(referral.status);
      const newIndex = referralStatuses.indexOf(status);
      if (newIndex < oldIndex || newIndex > oldIndex + 1) return sendJson(res, 409, { error: "Government demo status updates must move forward one step at a time." });
    }
    const previousStatus = referral.status;
    const now = new Date().toISOString();
    referral.status = status;
    referral.responseNotes = notes;
    referral.lastUpdatedAt = now;
    referral.updates = Array.isArray(referral.updates) ? referral.updates : [];
    referral.updates.unshift({ id: newId("referral-update"), previousStatus, status, updatedBy: user.id, updaterName: user.fullName, actorRole: user.role, notes, createdAt: now });
    logActivity(db, user, "updated demo referral", "government-referral", referral.id, `${previousStatus} → ${status}`);
    const report = db.reports.find(item => item.id === referral.reportId);
    if (report) notification(db, report.citizenId, "Government demo referral updated", `${referral.referralId} is now ${status}. This is a demonstration only.`);
    await writeDb(db);
    return sendJson(res, 200, { referral: publicReferral(referral, db), demo: true });
  }
  if (req.method === "PATCH" && pathname.startsWith("/api/admin/users/")) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const id = pathname.slice("/api/admin/users/".length);
    const target = db.users.find(item => item.id === id);
    if (!target) return sendJson(res, 404, { error: "User not found." });
    if (target.role === "admin" && target.id === user.id) return sendJson(res, 400, { error: "You cannot suspend your own administrator account." });
    const body = await jsonBody(req);
    if (!["Approved", "Suspended", "Pending Verification"].includes(body.accountStatus)) return sendJson(res, 400, { error: "Choose a valid account status." });
    if (target.role === "social_worker" && body.accountStatus === "Approved" && !db.socialApplications.some(item => item.userId === target.id && item.verificationStatus === "Approved")) {
      return sendJson(res, 409, { error: "Approve the social worker application before activating this account." });
    }
    target.accountStatus = body.accountStatus;
    await writeDb(db);
    return sendJson(res, 200, { user: safeUser(target) });
  }
  if (req.method === "PATCH" && pathname.startsWith("/api/admin/social-workers/")) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const id = pathname.slice("/api/admin/social-workers/".length);
    const application = db.socialApplications.find(item => item.id === id);
    if (!application) return sendJson(res, 404, { error: "Application not found." });
    const body = await jsonBody(req);
    if (!["Approved", "Rejected", "Pending Verification"].includes(body.verificationStatus)) return sendJson(res, 400, { error: "Choose a valid application status." });
    application.verificationStatus = body.verificationStatus;
    application.reviewedAt = new Date().toISOString();
    application.reviewedBy = user.id;
    const worker = db.users.find(item => item.id === application.userId);
    if (worker) worker.accountStatus = body.verificationStatus;
    notification(db, application.userId, "Social worker application reviewed", `Your application status is ${application.verificationStatus}.`);
    await writeDb(db);
    return sendJson(res, 200, { application: { id: application.id, verificationStatus: application.verificationStatus } });
  }
  if (req.method === "PATCH" && pathname.startsWith("/api/admin/feedback/")) {
    if (!requireRole(user, ["admin"])) return sendJson(res, user ? 403 : 401, { error: user ? "Administrator permission required." : "Authentication required." });
    const id = pathname.slice("/api/admin/feedback/".length);
    const feedback = db.feedback.find(item => item.id === id);
    if (!feedback) return sendJson(res, 404, { error: "Feedback not found." });
    const body = await jsonBody(req);
    if (!["Submitted", "Under Review", "Resolved", "Rejected"].includes(body.status)) return sendJson(res, 400, { error: "Choose a valid feedback status." });
    feedback.status = body.status;
    feedback.updatedAt = new Date().toISOString();
    await writeDb(db);
    return sendJson(res, 200, { feedback });
  }
  if (pathname.startsWith("/api/")) return sendJson(res, 404, { error: "API endpoint not found." });
  return sendJson(res, 405, { error: "Method not allowed." });
}

async function api(req, res, url) {
  if (req.method === "GET" && ["/api/agriculture/locations", "/api/agriculture/weather"].includes(url.pathname)) {
    try {
      return await handleAgricultureApi(req, res, url);
    } catch (error) {
      if (error.status) return sendJson(res, error.status, { error: error.message });
      console.error("Agriculture data request failed.", error);
      return sendJson(res, 500, { error: "Agriculture information could not be loaded. Please try again." });
    }
  }
  return withDatabaseLock(async () => {
    try {
      await handleApi(req, res, url);
    } catch (error) {
      if (error.status) return sendJson(res, error.status, { error: error.message });
      console.error("Brikshya API request failed.", error);
      return sendJson(res, 500, { error: "The request could not be completed. Please try again." });
    }
  });
}

async function serve(req, res) {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
  } catch {
    return sendJson(res, 400, { error: "Invalid request URL." });
  }
  if (url.pathname.startsWith("/api/")) return api(req, res, url);
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch {
    return sendJson(res, 400, { error: "Invalid URL path." });
  }
  const dashboardRoles = {
    "/citizen-dashboard.html": "citizen",
    "/worker-dashboard.html": "social_worker",
    "/admin-dashboard.html": "admin",
    "/government-dashboard.html": "government",
  };
  const isDashboard = pathname === "/dashboard.html" || Object.hasOwn(dashboardRoles, pathname);
  const isGovernmentCoordination = pathname === "/government-coordination.html";
  if (isDashboard || isGovernmentCoordination) {
    let user;
    try {
      const { db } = await readDb();
      user = currentUser(req, db);
    } catch (error) {
      console.error("Could not authorize a protected dashboard route.", error);
      return sendJson(res, 503, { error: "The account service is temporarily unavailable." });
    }
    if (!user || user.accountStatus !== "Approved") {
      res.writeHead(302, { Location: "/login.html", "Cache-Control": "no-store" });
      return res.end();
    }
    if (isDashboard) {
      const destination = roleDashboardPaths[user.role] || "/dashboard.html";
      if (pathname !== destination) {
        res.writeHead(302, { Location: destination, "Cache-Control": "no-store" });
        return res.end();
      }
      pathname = "/dashboard.html";
    } else if (!["admin", "government"].includes(user.role)) {
      res.writeHead(302, { Location: roleDashboardPaths[user.role] || "/dashboard.html", "Cache-Control": "no-store" });
      return res.end();
    }
  }
  const privateFiles = new Set([
    "/server.mjs", "/package.json", "/readme.md", "/architecture.md",
    "/requirements.md", "/manus-routes.json", "/assets/source-notes.md",
  ]);
  const normalizedPath = pathname.toLowerCase();
  if (pathname.split("/").some(segment => segment.startsWith(".")) || privateFiles.has(normalizedPath) || normalizedPath.startsWith("/tests/")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
    return res.end("Forbidden");
  }
  if (pathname === "/") pathname = "/index.html";
  const file = path.resolve(root, `.${pathname}`);
  const relative = path.relative(root, file);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return sendJson(res, 403, { error: "Forbidden." });
  const privateRelative = path.relative(dataDir, file);
  if (privateRelative === "" || (!privateRelative.startsWith("..") && !path.isAbsolute(privateRelative))) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
    return res.end("Forbidden");
  }
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw Object.assign(new Error("Not found"), { status: 404 });
    res.writeHead(200, {
      "Content-Type": mime[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      ...securityHeaders,
    });
    res.end(await fs.readFile(file));
  } catch (error) {
    if (error.code !== "ENOENT" && error.status !== 404) console.error("Static file request failed.", error);
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
    res.end("Not found");
  }
}

const server = http.createServer((req, res) => { void serve(req, res); });
async function start() {
  if (isProduction && process.env.BRIKSHYA_COOKIE_SECURE !== "true") {
    throw new Error("Production requires BRIKSHYA_COOKIE_SECURE=true behind an HTTPS reverse proxy.");
  }
  if (isProduction && (!process.env.BRIKSHYA_ADMIN_EMAIL || !process.env.BRIKSHYA_ADMIN_PASSWORD)) {
    throw new Error("Production requires BRIKSHYA_ADMIN_EMAIL and BRIKSHYA_ADMIN_PASSWORD to bootstrap the first administrator.");
  }
  privateKey = await loadPrivateKey();
  const boundaryText = await fs.readFile(path.join(root, "assets", "nepal-boundary.geojson"), "utf8");
  const boundary = JSON.parse(boundaryText);
  nepalGeometry = boundary.features?.find(feature => feature.geometry?.type === "Polygon" || feature.geometry?.type === "MultiPolygon")?.geometry || null;
  const stationDirectory = JSON.parse(await fs.readFile(path.join(root, "assets", "dhm-water-stations.json"), "utf8"));
  if (!Array.isArray(stationDirectory.stations) || !stationDirectory.source) throw new Error("The DHM water-station directory is invalid.");
  dhmWaterStations = stationDirectory.stations.map(station => ({
    ...station,
    name: station.site,
    river: station.waterBody,
    source: stationDirectory.source,
    sourceType: stationDirectory.classification,
    directoryCheckedOn: stationDirectory.checkedOn,
    lastUpdatedAt: null,
  }));
  const { db, created, migrated: collectionMigration } = await readDb();
  const migrated = await migrateLegacyPrivateData(db);
  const seeded = await seedDevelopmentAccounts(db);
  const seededPointRules = seedPointRules(db);
  if (created || collectionMigration || migrated || seeded || seededPointRules) await writeDb(db);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  console.log(`Brikshya OS running at http://${host}:${address.port}`);
}

start().catch(error => {
  console.error("Brikshya OS failed to start safely.", error);
  process.exitCode = 1;
});
