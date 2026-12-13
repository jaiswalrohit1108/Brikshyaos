const STATUS_VALUES = [
  "Draft",
  "Ready for Referral",
  "Referred (Demo)",
  "Received (Demo)",
  "Under Review (Demo)",
  "Action Planned (Demo)",
  "Resolved (Demo)",
  "Closed (Demo)",
];
const $ = (selector, root = document) => root.querySelector(selector);

function text(value, fallback = "Not provided") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function setMessage(element, message, kind = "") {
  element.textContent = message;
  element.dataset.kind = kind;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return payload;
}

function makeElement(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function readableDate(value) {
  if (typeof value !== "string" || !value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function reportTitle(report) {
  const category = text(report.type || report.category, "Report");
  const location = text(report.location, "Location not provided");
  return `${category} · ${location}`;
}

function renderReportCard(container, report) {
  const card = makeElement("article", "coordination-item");
  const heading = makeElement("h3", "", reportTitle(report));
  const details = makeElement("p", "muted", text(report.description, "No report description provided."));
  const status = makeElement("span", "status-chip", text(report.status, "Status unavailable"));
  const time = makeElement("p", "report-meta muted", `Submitted: ${readableDate(report.createdAt)}`);
  card.append(heading, status, details, time);
  container.append(card);
}

function appendDetail(list, label, value) {
  const wrapper = document.createElement("div");
  const term = makeElement("dt", "", label);
  const detail = makeElement("dd", "", value);
  wrapper.append(term, detail);
  list.append(wrapper);
}

function createStatusSelect(currentStatus, id) {
  const select = document.createElement("select");
  select.id = id;
  select.name = "status";
  select.required = true;
  select.setAttribute("aria-label", "Demo referral status");
  STATUS_VALUES.forEach(status => {
    const option = document.createElement("option");
    option.value = status;
    option.textContent = status;
    option.selected = status === currentStatus;
    select.append(option);
  });
  return select;
}

function referralCard(referral, mode) {
  const card = makeElement("article", "coordination-item");
  const id = typeof referral.id === "string" ? referral.id : "";
  const heading = makeElement("h3", "", `Referral ${text(id, "ID unavailable")}`);
  const badge = makeElement("span", "status-chip warning", text(referral.status, "Status unavailable"));
  const details = document.createElement("dl");
  appendDetail(details, "Report ID", text(referral.reportId));
  appendDetail(details, "Authority", text(referral.authority));
  appendDetail(details, "Created", readableDate(referral.createdAt));
  appendDetail(details, "Last updated", readableDate(referral.updatedAt));
  const notesTitle = makeElement("strong", "", mode === "government" ? "Response / notes" : "Response / notes on record");
  const notes = makeElement("p", "coordination-notes", text(referral.notes, "No response or notes recorded."));
  card.append(heading, badge, details, notesTitle, notes);

  if (id) {
    const form = document.createElement("form");
    form.className = "coordination-form";
    form.dataset.referralId = id;
    form.dataset.mode = mode;
    const fields = document.createElement("div");
    fields.className = "form-grid";
    const statusField = document.createElement("div");
    statusField.className = "form-field";
    const statusId = `status-${mode}-${encodeURIComponent(id)}`;
    const statusLabel = makeElement("label", "", "Status");
    statusLabel.htmlFor = statusId;
    const statusSelect = createStatusSelect(text(referral.status, "Draft"), statusId);
    statusField.append(statusLabel, statusSelect);
    const notesField = document.createElement("div");
    notesField.className = "form-field";
    const notesId = `notes-${mode}-${encodeURIComponent(id)}`;
    const notesLabel = makeElement("label", "", mode === "government" ? "Response or notes" : "Admin notes");
    notesLabel.htmlFor = notesId;
    const notesInput = document.createElement("textarea");
    notesInput.id = notesId;
    notesInput.name = "notes";
    notesInput.maxLength = 2000;
    notesInput.value = typeof referral.notes === "string" ? referral.notes : "";
    notesField.append(notesLabel, notesInput);
    fields.append(statusField, notesField);
    const message = makeElement("p", "coordination-message");
    message.dataset.role = "update-message";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    const actions = document.createElement("div");
    actions.className = "form-actions";
    const button = makeElement("button", "btn btn-primary btn-small", "Save demo update");
    button.type = "submit";
    actions.append(button);
    form.append(fields, message, actions);
    card.append(form);
  }
  return card;
}

function renderReferrals(container, referrals, mode) {
  container.replaceChildren();
  if (!referrals.length) {
    container.append(makeElement("div", "empty-state", "No demo referral records are available."));
    return;
  }
  referrals.forEach(referral => container.append(referralCard(referral, mode)));
}

function renderEligibleReports(eligible) {
  const container = $("#eligible-reports");
  const select = $("#referral-report");
  container.replaceChildren();
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = eligible.length ? "Select an eligible report" : "No eligible reports";
  select.append(placeholder);
  select.disabled = eligible.length === 0;
  eligible.forEach(report => {
    const option = document.createElement("option");
    option.value = report.id;
    option.textContent = `${reportTitle(report)} · ${text(report.status, "Status unavailable")}`;
    select.append(option);
    renderReportCard(container, report);
  });
  if (!eligible.length) container.append(makeElement("div", "empty-state", "No eligible reports found. Refresh after an open report becomes available."));
}

let currentRole = "";
let refreshInProgress = false;

async function loadAdminWorkspace() {
  const reportsMessage = $("#admin-reports-message");
  const referralsMessage = $("#admin-referrals-message");
  setMessage(reportsMessage, "Loading reports…");
  setMessage(referralsMessage, "Loading referrals…");
  $("#eligible-reports").replaceChildren();
  $("#admin-referrals").replaceChildren();
  try {
    const referralPayload = await request("/api/admin/referrals");
    const referrals = Array.isArray(referralPayload.referrals) ? referralPayload.referrals : [];
    const eligibleReports = Array.isArray(referralPayload.eligibleReports) ? referralPayload.eligibleReports : [];
    renderEligibleReports(eligibleReports);
    renderReferrals($("#admin-referrals"), referrals, "admin");
    setMessage(reportsMessage, eligibleReports.length ? "" : "No eligible reports are available.");
    setMessage(referralsMessage, referrals.length ? "" : "No referrals have been created.");
  } catch (error) {
    setMessage(reportsMessage, `Could not load reports. ${error.message} Select Refresh to try again.`, "error");
    setMessage(referralsMessage, `Could not load referrals. ${error.message} Select Refresh to try again.`, "error");
    $("#referral-report").replaceChildren(new Option("Reports unavailable — refresh to retry", ""));
    $("#referral-report").disabled = true;
  }
}

async function loadGovernmentWorkspace() {
  const message = $("#government-referrals-message");
  const container = $("#government-referrals");
  setMessage(message, "Loading referrals…");
  container.replaceChildren();
  try {
    const payload = await request("/api/government/referrals");
    const referrals = Array.isArray(payload.referrals) ? payload.referrals : [];
    renderReferrals(container, referrals, "government");
    setMessage(message, referrals.length ? "" : "No demo referral records are available.");
  } catch (error) {
    setMessage(message, `Could not load referrals. ${error.message} Select Refresh to try again.`, "error");
  }
}

async function refreshWorkspace() {
  if (refreshInProgress || !currentRole) return;
  refreshInProgress = true;
  document.querySelectorAll("[data-refresh]").forEach(button => { button.disabled = true; });
  try {
    if (currentRole === "admin") await loadAdminWorkspace();
    else await loadGovernmentWorkspace();
  } finally {
    refreshInProgress = false;
    document.querySelectorAll("[data-refresh]").forEach(button => { button.disabled = false; });
  }
}

async function checkAccess() {
  const message = $("#coordination-auth-message");
  const retry = $("#coordination-auth-retry");
  retry.hidden = true;
  $("#coordination-role").textContent = "Checking access";
  setMessage(message, "Checking your account access…");
  try {
    const payload = await request("/api/auth/me");
    if (!payload.user) {
      window.location.assign("/login.html");
      return;
    }
    if (!["admin", "government"].includes(payload.user.role)) {
      window.location.assign("/dashboard.html");
      return;
    }
    currentRole = payload.user.role;
    $("#coordination-role").textContent = currentRole === "admin" ? "Administrator" : "Government representative";
    $("#coordination-workspace").hidden = false;
    $("#admin-workspace").hidden = currentRole !== "admin";
    $("#government-workspace").hidden = currentRole !== "government";
    setMessage(message, "");
    await refreshWorkspace();
  } catch (error) {
    currentRole = "";
    setMessage(message, `Could not verify access. Check your connection, then retry. ${error.message}`, "error");
    retry.hidden = false;
  }
}

$("#coordination-auth-retry").addEventListener("click", checkAccess);
document.querySelectorAll("[data-refresh]").forEach(button => button.addEventListener("click", refreshWorkspace));

$("#referral-create-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#admin-create-message");
  const formData = new FormData(form);
  const reportId = formData.get("reportId");
  const authority = String(formData.get("authority") || "").trim();
  if (!reportId || !authority) {
    setMessage(message, "Select a report and enter an authority name.", "error");
    return;
  }
  button.disabled = true;
  setMessage(message, "Creating demo referral…");
  try {
    await request("/api/admin/referrals", {
      method: "POST",
      body: JSON.stringify({ reportId, authority }),
    });
    form.reset();
    setMessage(message, "Demo referral created. Refreshing records…", "success");
    await refreshWorkspace();
  } catch (error) {
    setMessage(message, `Could not create the referral. ${error.message} Check the fields and retry.`, "error");
  } finally {
    button.disabled = false;
  }
});

document.addEventListener("submit", async event => {
  const form = event.target.closest("form[data-referral-id]");
  if (!form) return;
  event.preventDefault();
  const mode = form.dataset.mode;
  const id = form.dataset.referralId;
  const button = form.querySelector('button[type="submit"]');
  const message = form.querySelector('[data-role="update-message"]');
  const formData = new FormData(form);
  button.disabled = true;
  setMessage(message, "Saving demo update…");
  const prefix = mode === "admin" ? "/api/admin/referrals/" : "/api/government/referrals/";
  try {
    await request(`${prefix}${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: formData.get("status"), notes: formData.get("notes") }),
    });
    setMessage(message, "Demo update saved. Refreshing records…", "success");
    await refreshWorkspace();
  } catch (error) {
    setMessage(message, `Could not save the update. ${error.message} Retry when ready.`, "error");
  } finally {
    button.disabled = false;
  }
});

checkAccess();
