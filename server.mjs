import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, ".data");
const dbFile = path.join(dataDir, "brikshya-db.json");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);

const sessions = new Map();
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml",
};

async function readDb() {
  try { return JSON.parse(await fs.readFile(dbFile, "utf8")); }
  catch { return { users: [], reports: [], feedback: [], notifications: [], contributions: [], campaigns: [], socialApplications: [] }; }
}
async function writeDb(db) {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(dbFile, JSON.stringify(db, null, 2), "utf8");
}
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, stored) {
  try { return crypto.timingSafeEqual(Buffer.from(stored.hash, "hex"), crypto.scryptSync(password, stored.salt, 64)); }
  catch { return false; }
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(v => v.trim().split("=")).filter(v => v[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
}
function currentUser(req, db) {
  const id = sessions.get(cookies(req).brikshya_session);
  return db.users.find(user => user.id === id) || null;
}
function publicUser(user) {
  if (!user) return null;
  const { password, citizenshipId, ...safe } = user;
  return safe;
}
async function jsonBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 12 * 1024 * 1024) throw new Error("Request too large");
  }
  return body ? JSON.parse(body) : {};
}
function sendJson(res, status, payload, extra = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  res.end(JSON.stringify(payload));
}
function requireRole(user, roles) {
  return user && roles.includes(user.role) && user.accountStatus !== "Suspended";
}
function newId(prefix) { return `${prefix}-${crypto.randomUUID()}`; }
function notification(db, userId, title, message) {
  db.notifications.unshift({ id: newId("notice"), userId, title, message, read: false, createdAt: new Date().toISOString() });
}

async function bootstrap(db) {
  if (!process.env.BRIKSHYA_ADMIN_EMAIL || !process.env.BRIKSHYA_ADMIN_PASSWORD) return db;
  const existing = db.users.find(user => user.email === process.env.BRIKSHYA_ADMIN_EMAIL.toLowerCase());
  if (existing) return db;
  const password = hashPassword(process.env.BRIKSHYA_ADMIN_PASSWORD);
  db.users.push({
    id: newId("user"), fullName: "Main Administrator", email: process.env.BRIKSHYA_ADMIN_EMAIL.toLowerCase(),
    role: "admin", accountStatus: "Approved", password, createdAt: new Date().toISOString(),
  });
  await writeDb(db);
  return db;
}

async function api(req, res, url) {
  let db = await readDb();
  db = await bootstrap(db);
  const user = currentUser(req, db);
  if (req.method === "POST" && url.pathname === "/api/auth/register") {
    const body = await jsonBody(req);
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (fullName.length < 2 || !email.includes("@") || password.length < 8) return sendJson(res, 400, { error: "Provide a name, valid email, and password of at least 8 characters." });
    if (db.users.some(item => item.email === email)) return sendJson(res, 409, { error: "An account already exists for this email." });
    const role = body.role === "social_worker" ? "social_worker" : "citizen";
    const accountStatus = role === "social_worker" ? "Pending Verification" : "Approved";
    const record = { id: newId("user"), fullName, email, role, accountStatus, password: hashPassword(password), createdAt: new Date().toISOString() };
    db.users.push(record);
    if (role === "social_worker") {
      db.socialApplications.push({
        id: newId("application"), userId: record.id, fullName, email,
        phone: String(body.phone || "").trim(), address: String(body.address || "").trim(),
        citizenshipId: String(body.citizenshipId || "").trim(), citizenshipDocument: String(body.citizenshipDocument || ""),
        reason: String(body.reason || "").trim(), policyAccepted: body.policyAccepted === true,
        verificationStatus: "Pending Verification", submittedAt: new Date().toISOString(),
      });
    }
    await writeDb(db);
    notification(db, record.id, "Account created", role === "social_worker" ? "Your social worker application is pending administrator verification." : "Welcome to Brikshya OS.");
    await writeDb(db);
    return sendJson(res, 201, { user: publicUser(record) });
  }
  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await jsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const record = db.users.find(item => item.email === email);
    if (!record || record.accountStatus === "Suspended" || !verifyPassword(String(body.password || ""), record.password)) return sendJson(res, 401, { error: "Invalid email or password." });
    if (record.role === "social_worker" && record.accountStatus !== "Approved") return sendJson(res, 403, { error: `Social worker account status: ${record.accountStatus}.` });
    const session = crypto.randomBytes(32).toString("hex");
    sessions.set(session, record.id);
    return sendJson(res, 200, { user: publicUser(record) }, { "Set-Cookie": `brikshya_session=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200` });
  }
  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    sessions.delete(cookies(req).brikshya_session);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": "brikshya_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }
  if (req.method === "GET" && url.pathname === "/api/auth/me") return sendJson(res, 200, { user: publicUser(user) });
  if (!user) return sendJson(res, 401, { error: "Authentication required." });

  if (req.method === "GET" && url.pathname === "/api/reports") {
    const allowed = requireRole(user, ["citizen", "social_worker", "admin"]);
    if (!allowed) return sendJson(res, 403, { error: "Not permitted." });
    const visible = user.role === "citizen" ? db.reports.filter(r => r.citizenId === user.id) : db.reports;
    return sendJson(res, 200, { reports: visible });
  }
  if (req.method === "POST" && url.pathname === "/api/reports") {
    if (!requireRole(user, ["citizen"])) return sendJson(res, 403, { error: "Only citizens can submit reports." });
    const body = await jsonBody(req);
    if (String(body.description || "").trim().length < 10 || String(body.location || "").trim().length < 2) return sendJson(res, 400, { error: "A location and description of at least 10 characters are required." });
    const report = { id: newId("report"), citizenId: user.id, type: String(body.type || "Other"), location: String(body.location).trim(), description: String(body.description).trim(), latitude: body.latitude ?? null, longitude: body.longitude ?? null, photo: typeof body.photo === "string" ? body.photo : null, priority: "Normal", status: "Submitted", assignedWorkerId: null, updates: [], createdAt: new Date().toISOString() };
    db.reports.unshift(report);
    db.contributions.unshift({
      id: newId("contribution"), userId: user.id, activityType: "Environmental report",
      points: 10, verificationStatus: "Pending", createdAt: new Date().toISOString(), reportId: report.id,
    });
    notification(db, user.id, "Report submitted", `Your report "${report.location}" was submitted.`);
    for (const admin of db.users.filter(item => item.role === "admin")) notification(db, admin.id, "New environmental report", `A report was submitted in ${report.location}.`);
    await writeDb(db);
    return sendJson(res, 201, { report });
  }
  if (req.method === "PATCH" && url.pathname.startsWith("/api/reports/")) {
    const id = url.pathname.split("/").pop();
    const report = db.reports.find(item => item.id === id);
    if (!report) return sendJson(res, 404, { error: "Report not found." });
    const body = await jsonBody(req);
    if (requireRole(user, ["social_worker"]) && report.assignedWorkerId !== user.id && report.assignedWorkerId !== null) return sendJson(res, 403, { error: "This report is assigned to another worker." });
    if (!requireRole(user, ["social_worker", "admin"])) return sendJson(res, 403, { error: "Not permitted." });
    if (body.status) report.status = String(body.status);
    if (body.priority && requireRole(user, ["admin"])) report.priority = String(body.priority);
    if (body.assignedWorkerId && requireRole(user, ["admin"])) report.assignedWorkerId = String(body.assignedWorkerId);
    report.updates.unshift({ id: newId("update"), updatedBy: user.id, status: report.status, notes: String(body.notes || ""), evidence: String(body.evidence || ""), createdAt: new Date().toISOString() });
    if (report.status === "Resolved" && requireRole(user, ["admin"])) {
      for (const contribution of db.contributions.filter(item => item.reportId === report.id && item.verificationStatus !== "Approved")) {
        contribution.verificationStatus = "Approved";
        if (report.photo) contribution.points += 5;
      }
    }
    notification(db, report.citizenId, "Report updated", `Your report in ${report.location} is now ${report.status}.`);
    await writeDb(db);
    return sendJson(res, 200, { report });
  }
  if (req.method === "GET" && url.pathname === "/api/leaderboard") {
    const ranked = db.users.filter(item => item.role === "citizen").map((citizen, index) => {
      const contributions = db.contributions.filter(item => item.userId === citizen.id && item.verificationStatus === "Approved");
      const points = contributions.reduce((sum, item) => sum + item.points, 0);
      return { id: citizen.id, name: citizen.fullName, points, approved: contributions.length };
    }).sort((a, b) => b.points - a.points);
    return sendJson(res, 200, { leaderboard: ranked.map((item, index) => ({ ...item, rank: index + 1 })) });
  }
  if (req.method === "POST" && url.pathname === "/api/feedback") {
    const body = await jsonBody(req);
    const message = String(body.message || "").trim();
    if (message.length < 8) return sendJson(res, 400, { error: "Feedback must contain at least 8 characters." });
    const feedback = { id: newId("feedback"), userId: user.id, message, category: String(body.category || "Suggestion"), status: "Submitted", createdAt: new Date().toISOString() };
    db.feedback.unshift(feedback);
    for (const admin of db.users.filter(item => item.role === "admin")) notification(db, admin.id, "New feedback", "A community member submitted feedback.");
    await writeDb(db);
    return sendJson(res, 201, { feedback });
  }
  if (req.method === "GET" && url.pathname === "/api/notifications") return sendJson(res, 200, { notifications: db.notifications.filter(item => item.userId === user.id) });
  if (req.method === "POST" && url.pathname === "/api/notifications/read") {
    for (const item of db.notifications) if (item.userId === user.id) item.read = true;
    await writeDb(db);
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === "GET" && url.pathname === "/api/admin/overview") {
    if (!requireRole(user, ["admin"])) return sendJson(res, 403, { error: "Administrator permission required." });
    return sendJson(res, 200, {
      citizens: db.users.filter(u => u.role === "citizen").length,
      socialWorkers: db.users.filter(u => u.role === "social_worker").length,
      pendingApplications: db.socialApplications.filter(a => a.verificationStatus === "Pending Verification").length,
      reports: db.reports.length, pendingReports: db.reports.filter(r => r.status !== "Resolved").length,
      resolvedReports: db.reports.filter(r => r.status === "Resolved").length,
      feedback: db.feedback.length,
    });
  }
  if (req.method === "GET" && url.pathname === "/api/admin/social-workers") {
    if (!requireRole(user, ["admin"])) return sendJson(res, 403, { error: "Administrator permission required." });
    return sendJson(res, 200, { applications: db.socialApplications });
  }
  if (req.method === "PATCH" && url.pathname.startsWith("/api/admin/social-workers/")) {
    if (!requireRole(user, ["admin"])) return sendJson(res, 403, { error: "Administrator permission required." });
    const id = url.pathname.split("/").pop();
    const application = db.socialApplications.find(item => item.id === id);
    if (!application) return sendJson(res, 404, { error: "Application not found." });
    const body = await jsonBody(req);
    application.verificationStatus = String(body.verificationStatus || application.verificationStatus);
    application.reviewedAt = new Date().toISOString();
    const worker = db.users.find(item => item.id === application.userId);
    if (worker) worker.accountStatus = application.verificationStatus === "Approved" ? "Approved" : application.verificationStatus;
    notification(db, application.userId, "Social worker application reviewed", `Your application status is ${application.verificationStatus}.`);
    await writeDb(db);
    return sendJson(res, 200, { application });
  }
  return sendJson(res, 404, { error: "API endpoint not found." });
}

async function serve(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/.data" || pathname.startsWith("/.data/")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }
    if (pathname === "/") pathname = "/index.html";
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root)) return sendJson(res, 403, { error: "Forbidden" });
    const stat = await fs.stat(file);
    if (stat.isDirectory()) throw new Error("Not found");
    res.writeHead(200, { "Content-Type": mime[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(await fs.readFile(file));
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

const server = http.createServer((req, res) => serve(req, res));
server.listen(port, host, () => console.log(`Brikshya OS running at http://${host}:${port}`));
