import { calculateEnergySavings, calculateNeaDomesticBill, createReportRecord, getAgricultureAdvice } from "./core.mjs";

const STORAGE = {
  reports: "brikshya.reports.v1",
  feedback: "brikshya.feedback.v1",
  theme: "brikshya.theme.v1",
  language: "brikshya.language.v1",
  checklist: "brikshya.checklist.v1",
  campaigns: "brikshya.campaigns.v1",
  location: "brikshya.location.v1",
};
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
let toastTimer;
let charts = [];
let currentMapPin = null;

const moduleLinks = [
  { href: "/modules/earth-monitor.html", en: "Earth Monitor", ne: "पृथ्वी अनुगमन" },
  { href: "/modules/agriculture-hub.html", en: "Agriculture Hub", ne: "कृषि केन्द्र" },
  { href: "/modules/waste-management.html", en: "Waste Management", ne: "फोहोर व्यवस्थापन" },
  { href: "/modules/energy-hub.html", en: "Energy Hub", ne: "ऊर्जा केन्द्र" },
  { href: "/modules/climate-disaster.html", en: "Climate & Disaster", ne: "जलवायु र विपद्" },
  { href: "/modules/community-hub.html", en: "Community Hub", ne: "समुदाय केन्द्र" },
];
const CITY_COORDINATES = [
  ["kathmandu", 27.7172, 85.324], ["काठमाडौं", 27.7172, 85.324], ["lalitpur", 27.6644, 85.3188], ["patan", 27.6644, 85.3188],
  ["bhaktapur", 27.671, 85.4298], ["pokhara", 28.2096, 83.9856], ["biratnagar", 26.4525, 87.2718], ["bharatpur", 27.6833, 84.4333],
  ["chitwan", 27.5291, 84.3542], ["butwal", 27.7006, 83.4484], ["nepalgunj", 28.05, 81.6167], ["janakpur", 26.7288, 85.9263],
  ["dharan", 26.8125, 87.2833], ["hetauda", 27.4284, 85.0322], ["birgunj", 27.0104, 84.8774], ["dhangadhi", 28.695, 80.593],
  ["illam", 26.9094, 87.9282], ["ilam", 26.9094, 87.9282], ["mustang", 29.18, 83.96], ["jumla", 29.2747, 82.1838],
];

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    showToast("Browser storage is full or unavailable. Try removing the photo and submit again.", "error");
    return false;
  }
}
function getReports() {
  const value = safeRead(STORAGE.reports, []);
  return Array.isArray(value) ? value : [];
}
function getLanguage() { return safeRead(STORAGE.language, "en") === "ne" ? "ne" : "en"; }
function showToast(message, kind = "status") {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.dataset.kind = kind;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3600);
}

function renderSidebar() {
  const sidebar = $("#appSidebar");
  if (!sidebar) return;
  const currentPath = window.location.pathname.replace(/\/$/, "") || "/";
  const link = (href, en, ne) => `<a href="${href}" ${currentPath === href || (href === "/" && currentPath === "/index.html") ? 'aria-current="page"' : ""}><span class="nav-dot" aria-hidden="true"></span><span data-en="${en}" data-ne="${ne}">${en}</span></a>`;
  sidebar.innerHTML = `
    <a class="brand-lockup" href="/" aria-label="Brikshya OS home">
      <svg class="tree-logo" viewBox="0 0 48 48" fill="none" role="img" aria-label="Tree logo"><path d="M24 43V24M24 33l-9-8m9 2 9-9M24 27l-1-13" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/><path d="M22 6c-4 0-7 3-7 7 0 1 .2 2 .7 2.9A7 7 0 0 0 13 29a6.7 6.7 0 0 0 6.4 4.8h9.2A8.4 8.4 0 0 0 37 25.4a8.3 8.3 0 0 0-5-7.7A8 8 0 0 0 22 6Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/></svg>
      <span>Brikshya OS<small data-en="Sustainable Nepal" data-ne="दिगो नेपाल">Sustainable Nepal</small></span>
    </a>
    <div class="nav-label" data-en="Workspace" data-ne="कार्यस्थल">Workspace</div>
    <nav aria-label="Main navigation">
      ${link("/dashboard.html", "Dashboard", "ड्यासबोर्ड")}
      <div class="nav-label" data-en="Solutions" data-ne="समाधानहरू">Solutions</div>
      ${moduleLinks.map(item => link(item.href, item.en, item.ne)).join("")}
      <div class="nav-label" data-en="Community" data-ne="समुदाय">Community</div>
      ${link("/reports.html", "Submit a report", "रिपोर्ट पठाउनुहोस्")}
      ${link("/about.html", "About & feedback", "परिचय र सुझाव")}
      ${link("/", "Home", "गृहपृष्ठ")}
    </nav>
    <div class="sidebar-note"><strong data-en="One Platform. One Planet." data-ne="एक मञ्च। एक पृथ्वी।">One Platform. One Planet.</strong><span data-en="Information first. Local action next." data-ne="पहिले जानकारी। त्यसपछि स्थानीय काम।">Information first. Local action next.</span></div>`;
  applyLanguage(getLanguage());
}
function applyLanguage(language) {
  const lang = language === "ne" ? "ne" : "en";
  document.documentElement.lang = lang;
  document.documentElement.dataset.language = lang;
  $$('[data-en][data-ne]').forEach(element => { element.textContent = element.dataset[lang]; });
  $$('[data-en-placeholder][data-ne-placeholder]').forEach(element => { element.placeholder = lang === "ne" ? element.dataset.nePlaceholder : element.dataset.enPlaceholder; });
  $$('[data-action="language"]').forEach(button => {
    button.textContent = lang === "en" ? "नेपाली" : "English";
    button.setAttribute("aria-label", lang === "en" ? "Switch navigation and headings to Nepali" : "Switch navigation and headings to English");
  });
  safeWrite(STORAGE.language, lang);
  updateWeatherAdvice();
  updateEnergyCalculator();
  rebuildCharts();
}
function initTheme() {
  const theme = safeRead(STORAGE.theme, "light") === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  updateThemeButtons();
}
function updateThemeButtons() {
  const isDark = document.documentElement.dataset.theme === "dark";
  $$('[data-action="theme"]').forEach(button => {
    button.textContent = isDark ? "Light mode" : "Dark mode";
    button.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  });
}
function initControls() {
  document.addEventListener("click", event => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "language") applyLanguage(getLanguage() === "en" ? "ne" : "en");
    if (action === "theme") {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      safeWrite(STORAGE.theme, next);
      updateThemeButtons();
      rebuildCharts();
    }
    if (action === "menu") {
      const sidebar = $("#appSidebar");
      sidebar?.classList.toggle("is-open");
      event.target.closest("button")?.setAttribute("aria-expanded", sidebar?.classList.contains("is-open") ? "true" : "false");
    }
  });
}

function addText(parent, tag, text, className = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}
function relativeTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Saved locally";
  return new Intl.DateTimeFormat(getLanguage() === "ne" ? "ne-NP" : "en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
function getLocationCoordinates(report) {
  const latitude = report.latitude;
  const longitude = report.longitude;
  if (latitude != null && longitude != null && latitude !== "" && longitude !== "" && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))) {
    return { lat: Number(report.latitude), lng: Number(report.longitude), approximate: false };
  }
  const location = String(report.location || "").toLowerCase();
  const match = CITY_COORDINATES.find(([name]) => location.includes(name));
  return match ? { lat: match[1], lng: match[2], approximate: true } : { lat: 27.7172, lng: 85.324, approximate: true };
}
function renderReportList(container, reportSet, limit = 8) {
  if (!container) return;
  container.replaceChildren();
  const reports = [...reportSet].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, limit);
  if (!reports.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No community reports saved on this device yet. Add the first local report.";
    container.append(empty);
    return;
  }
  for (const report of reports) {
    const article = document.createElement("article");
    article.className = "report-card";
    const mark = addText(article, "span", String(report.type || "R").slice(0, 2).toUpperCase(), "report-mark");
    mark.setAttribute("aria-hidden", "true");
    const body = document.createElement("div");
    const title = addText(body, "h3", report.location || "Community report");
    const meta = addText(body, "p", `${report.type || "Report"} · ${relativeTime(report.createdAt)}`, "report-meta");
    const description = addText(body, "p", report.description || "");
    body.append(title, meta, description);
    if (report.latitude != null && report.longitude != null) addText(body, "p", `Map pin: ${Number(report.latitude).toFixed(4)}, ${Number(report.longitude).toFixed(4)}`, "report-meta");
    article.append(body);
    if (report.photo) {
      const image = document.createElement("img");
      image.className = "report-photo";
      image.src = report.photo;
      image.alt = `Photo attached to report from ${report.location || "a community member"}`;
      article.append(image);
    }
    container.append(article);
  }
}
function refreshReportViews() {
  const reports = getReports();
  renderReportList($("#recent-reports"), reports, 5);
  renderReportList($("#submitted-reports"), reports, 50);
  const reportCount = $("#report-count");
  if (reportCount) reportCount.textContent = String(reports.length);
  const campaignCount = Object.values(safeRead(STORAGE.campaigns, {})).filter(Boolean).length;
  const participation = $("#participation-count");
  if (participation) participation.textContent = String(reports.length + campaignCount);
  refreshMaps();
}
function makePopupContent(report, approximate) {
  const wrapper = document.createElement("div");
  addText(wrapper, "strong", report.location || "Community report");
  addText(wrapper, "p", `${report.type || "Report"} · ${report.description || ""}`);
  if (approximate) addText(wrapper, "small", "Approximate map position based on the location name.");
  return wrapper;
}
function refreshMaps() {
  $$("[data-report-map]").forEach(mapEl => {
    const map = mapEl._brikshyaMap;
    if (!map || !window.L) return;
    const reportLayer = mapEl._brikshyaReports;
    reportLayer?.clearLayers();
    const points = [];
    for (const report of getReports()) {
      const position = getLocationCoordinates(report);
      const marker = window.L.marker([position.lat, position.lng]).bindPopup(makePopupContent(report, position.approximate));
      marker.addTo(reportLayer);
      points.push([position.lat, position.lng]);
    }
    if (mapEl.id !== "report-map" && !points.length) map.setView([28.2, 84.2], 6);
    if (mapEl.id !== "report-map" && points.length === 1) map.setView(points[0], 8);
    if (mapEl.id !== "report-map" && points.length > 1) map.fitBounds(points, { padding: [22, 22], maxZoom: 9 });
  });
}
function initializeMaps() {
  const mapEls = $$('[data-report-map]');
  if (!mapEls.length) return;
  if (!window.L) {
    mapEls.forEach(el => { el.textContent = "Map tiles need an internet connection. Report details remain saved locally."; });
    return;
  }
  mapEls.forEach(mapEl => {
    const map = window.L.map(mapEl, { scrollWheelZoom: false, zoomControl: true }).setView([28.2, 84.2], 6);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    mapEl._brikshyaMap = map;
    mapEl._brikshyaReports = window.L.layerGroup().addTo(map);
    if (mapEl.id === "report-map") {
      map.on("click", event => {
        currentMapPin = event.latlng;
        const latitude = $("#latitude");
        const longitude = $("#longitude");
        if (latitude && longitude) {
          latitude.value = event.latlng.lat.toFixed(6);
          longitude.value = event.latlng.lng.toFixed(6);
        }
        $("#pin-status")?.replaceChildren(document.createTextNode(`Map pin selected: ${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}.`));
        if (mapEl._brikshyaSelectedPin) map.removeLayer(mapEl._brikshyaSelectedPin);
        mapEl._brikshyaSelectedPin = window.L.marker(event.latlng).addTo(map).bindPopup("Selected report location").openPopup();
      });
    }
  });
  refreshMaps();
}

async function compressImage(file) {
  if (!file) return null;
  if (!file.type.startsWith("image/")) throw new TypeError("Choose an image file.");
  if (file.size > 8 * 1024 * 1024) throw new TypeError("Choose an image smaller than 8 MB.");
  if (typeof createImageBitmap !== "function") return await readAsDataURL(file);
  const bitmap = await createImageBitmap(file);
  const maxEdge = 1000;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.72);
}
function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new TypeError("The image could not be read."));
    reader.readAsDataURL(file);
  });
}
function aqiCategory(aqi) {
  if (aqi <= 50) return ["Good", "Air quality is satisfactory. Typical outdoor activity is appropriate.", "ok"];
  if (aqi <= 100) return ["Moderate", "Air quality is acceptable. Unusually sensitive people may consider limiting prolonged exertion.", "warning"];
  if (aqi <= 150) return ["Unhealthy for Sensitive Groups", "Children, older adults, and people with heart or lung conditions should reduce prolonged outdoor exertion.", "warning"];
  if (aqi <= 200) return ["Unhealthy", "Everyone should consider reducing prolonged or strenuous outdoor activity.", "danger"];
  if (aqi <= 300) return ["Very Unhealthy", "Avoid prolonged outdoor activity and follow local health guidance.", "danger"];
  return ["Hazardous", "Avoid outdoor activity. Follow local emergency and health guidance.", "danger"];
}

async function fetchLiveAir(latitude, longitude) {
  const url = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), timezone: "auto",
    current: "pm10,pm2_5,us_aqi,carbon_monoxide,nitrogen_dioxide,ozone,sulphur_dioxide",
  }).toString();
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("The air-quality provider is unavailable.");
  return response.json();
}

function initEarthMonitor() {
  const mapEl = $("#earth-select-map");
  if (!mapEl) return;
  const saved = safeRead(STORAGE.location, { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 });
  let selected = { name: String(saved.name || "Kathmandu"), latitude: Number(saved.latitude), longitude: Number(saved.longitude) };
  const updateLocationStatus = name => {
    const status = $("#earth-location-status");
    if (status) status.textContent = `Selected: ${name}`;
  };
  const render = async () => {
    safeWrite(STORAGE.location, selected);
    updateLocationStatus(selected.name);
    const locationOutput = $("#earth-location");
    if (locationOutput && document.activeElement !== locationOutput) locationOutput.value = selected.name;
    const locationTitle = $("#earth-air-location");
    if (locationTitle) locationTitle.textContent = selected.name;
    $("#earth-air-status")?.replaceChildren(document.createTextNode("Loading"));
    try {
      const data = await fetchLiveAir(selected.latitude, selected.longitude);
      const current = data.current || {};
      const aqi = Number(current.us_aqi);
      if (!Number.isFinite(aqi)) throw new Error("No current US AQI value was returned.");
      const [category, guidance, severity] = aqiCategory(aqi);
      const status = $("#earth-air-status");
      status.textContent = category;
      status.className = `status-chip ${severity === "ok" ? "ok" : "warning"}`;
      $("#earth-aqi").textContent = String(Math.round(aqi));
      $("#earth-air-guidance").textContent = `Air Quality Warning — ${selected.name}: ${guidance}`;
      $("#earth-air-time").textContent = `US AQI · Provider time: ${current.time || "unavailable"} · Open-Meteo modeled estimate, not a verified ground station reading`;
      const details = $("#earth-air-details");
      if (details) {
        details.replaceChildren();
        for (const [label, key, unit] of [["PM2.5", "pm2_5", " µg/m³"], ["PM10", "pm10", " µg/m³"], ["Ozone", "ozone", " µg/m³"], ["NO₂", "nitrogen_dioxide", " µg/m³"]]) {
          const card = document.createElement("div");
          card.className = "tip-card";
          const value = current[key];
          addText(card, "strong", label);
          addText(card, "p", Number.isFinite(Number(value)) ? `${Number(value).toFixed(1)}${unit}` : "Unavailable");
          details.append(card);
        }
      }
    } catch (error) {
      $("#earth-air-status").textContent = "Unavailable";
      $("#earth-air-status").className = "status-chip warning";
      $("#earth-aqi").textContent = "—";
      $("#earth-air-guidance").textContent = error instanceof Error ? error.message : "No verified air reading is available.";
      $("#earth-air-time").textContent = "No live station reading or nearest-station distance is inferred.";
      $("#earth-air-details")?.replaceChildren();
    }
  };
  const chooseCoordinates = (latitude, longitude, name) => {
    selected = { name, latitude, longitude };
    if (mapEl._brikshyaMap) {
      mapEl._brikshyaMap.setView([latitude, longitude], 8);
      if (mapEl._brikshyaSelectedPin) mapEl._brikshyaMap.removeLayer(mapEl._brikshyaSelectedPin);
      mapEl._brikshyaSelectedPin = window.L.marker([latitude, longitude]).addTo(mapEl._brikshyaMap).bindPopup(name).openPopup();
    }
    render();
  };
  if (mapEl._brikshyaMap) chooseCoordinates(selected.latitude, selected.longitude, selected.name);
  else setTimeout(() => {
    if (mapEl._brikshyaMap) {
      mapEl._brikshyaMap.on("click", event => chooseCoordinates(event.latlng.lat, event.latlng.lng, `${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`));
      chooseCoordinates(selected.latitude, selected.longitude, selected.name);
    }
  }, 100);

  $("#earth-location-search")?.addEventListener("click", () => {
    const query = String($("#earth-location")?.value || "").trim().toLowerCase();
    const match = CITY_COORDINATES.find(([name]) => name === query || query.includes(name));
    if (match) chooseCoordinates(match[1], match[2], $("#earth-location").value.trim());
    else showToast("Use a listed Nepal city/district or click the map to choose exact coordinates.", "error");
  });
  $("#earth-current-location")?.addEventListener("click", () => {
    if (!navigator.geolocation) return showToast("Location access is not available in this browser.", "error");
    navigator.geolocation.getCurrentPosition(position => chooseCoordinates(position.coords.latitude, position.coords.longitude, "My current location"), () => showToast("Location permission was not granted.", "error"), { enableHighAccuracy: true, timeout: 10000 });
  });
  render();
}

function initReportForm() {
  const form = $("#report-form");
  if (!form) return;
  const photoInput = $("#report-photo", form);
  photoInput?.addEventListener("change", () => {
    const file = photoInput.files?.[0];
    const note = $("#photo-status");
    if (note) note.textContent = file ? `${file.name} · will be compressed and kept on this device` : "No photo selected.";
  });
  form.addEventListener("reset", () => {
    currentMapPin = null;
    setTimeout(() => {
      const reportMap = $("#report-map");
      if (reportMap?._brikshyaSelectedPin) reportMap._brikshyaMap.removeLayer(reportMap._brikshyaSelectedPin);
      $("#pin-status")?.replaceChildren(document.createTextNode("No map pin selected. You can click the map to place one."));
      const photoStatus = $("#photo-status");
      if (photoStatus) photoStatus.textContent = "No photo selected.";
    }, 0);
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = $("[type=submit]", form);
    if (submit) submit.disabled = true;
    try {
      const formData = new FormData(form);
      const photo = await compressImage(photoInput?.files?.[0]);
      const record = createReportRecord({
        id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        type: formData.get("type"),
        location: formData.get("location"),
        description: formData.get("description"),
        latitude: $("#latitude", form).value,
        longitude: $("#longitude", form).value,
        photo,
      });
      const reports = getReports();
      reports.unshift(record);
      if (!safeWrite(STORAGE.reports, reports.slice(0, 100))) return;
      try {
        await apiRequest("/api/reports", { method: "POST", body: JSON.stringify(record) });
        showToast("Report saved locally and submitted to the signed-in server account.");
      } catch (error) {
        showToast(error.message === "Authentication required." ? "Report saved on this device. Sign in to submit through the account system." : `Report saved locally: ${error.message}`);
      }
      form.reset();
      currentMapPin = null;
      $("#pin-status")?.replaceChildren(document.createTextNode("No map pin selected. You can click the map to place one."));
      $("#photo-status").textContent = "No photo selected.";
      if ($("#report-map")?._brikshyaSelectedPin) $("#report-map")._brikshyaMap.removeLayer($("#report-map")._brikshyaSelectedPin);
      refreshReportViews();
      showToast("Report saved on this device. It has not been sent to an organization.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "The report could not be saved.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

function initClimate() {
  const list = $("#climate-warning-list");
  if (!list) return;
  const saved = safeRead(STORAGE.location, { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 });
  let selected = { name: saved.name || "Kathmandu", latitude: Number(saved.latitude), longitude: Number(saved.longitude) };
  $("#climate-location").value = selected.name;

  const renderWarnings = async () => {
    list.replaceChildren();
    const official = document.createElement("article");
    official.className = "tip-card";
    addText(official, "strong", "Official weather and disaster warnings");
    addText(official, "p", `Location: ${selected.name}. No live DHM/BIPAD feed is connected. Check the official channels below before acting.`);
    list.append(official);

    const community = document.createElement("article");
    community.className = "tip-card";
    const localReports = getReports().filter(report => report.location?.toLowerCase().includes(selected.name.toLowerCase()) || (report.latitude != null && Math.abs(Number(report.latitude) - selected.latitude) < 0.15 && Math.abs(Number(report.longitude) - selected.longitude) < 0.15));
    addText(community, "strong", "Community observations");
    addText(community, "p", localReports.length ? `${localReports.length} unverified local report(s) are near ${selected.name}. Verify with official sources.` : `No unverified local report matched ${selected.name}.`);
    list.append(community);

    try {
      const data = await fetchLiveAir(selected.latitude, selected.longitude);
      const aqi = Number(data.current?.us_aqi);
      if (Number.isFinite(aqi)) {
        const [category, guidance] = aqiCategory(aqi);
        const air = document.createElement("article");
        air.className = "tip-card";
        addText(air, "strong", "Modeled air-quality advisory");
        addText(air, "p", `${selected.name} · US AQI ${Math.round(aqi)} · ${category}. ${guidance}`);
        list.append(air);
      }
    } catch {
      const air = document.createElement("article");
      air.className = "tip-card";
      addText(air, "strong", "Air-quality advisory");
      addText(air, "p", "The live air-quality provider is unavailable. No AQI alert has been generated.");
      list.append(air);
    }
  };
  $("#climate-location-search")?.addEventListener("click", () => {
    const query = String($("#climate-location").value || "").trim().toLowerCase();
    const match = CITY_COORDINATES.find(([name]) => name === query || query.includes(name));
    if (match) {
      selected = { name: $("#climate-location").value.trim(), latitude: match[1], longitude: match[2] };
      safeWrite(STORAGE.location, selected);
      $("#climate-location-status").textContent = selected.name;
      renderWarnings();
    } else showToast("Use a listed Nepal city/district or enter coordinates in Earth Monitor.", "error");
  });
  $("#climate-location-status").textContent = selected.name;
  renderWarnings();
}

const wasteItems = [
  { category: "Organic", title: "Food scraps and peels", examples: "Vegetable peels, fruit scraps, tea leaves, and clean garden trimmings.", guidance: "Keep separate from plastics; compost locally where a safe program is available." },
  { category: "Organic", title: "Garden leaves", examples: "Dry leaves and small untreated plant material.", guidance: "Compost or use an approved local green-waste collection." },
  { category: "Recyclable", title: "Paper and cardboard", examples: "Clean cartons, paper, and flattened cardboard.", guidance: "Keep dry and clean; confirm accepted grades with your local recycler." },
  { category: "Recyclable", title: "Glass and metal containers", examples: "Bottles, jars, and rinsed cans.", guidance: "Separate by material and protect sharp edges before handover." },
  { category: "Recyclable", title: "Plastic packaging", examples: "Clean bottles and packaging marked recyclable.", guidance: "Rinse and check local acceptance; not every plastic type is collected." },
  { category: "Hazardous", title: "Batteries and e-waste", examples: "Household batteries, phones, cables, and small electronics.", guidance: "Keep separate and take to an authorized collection point; do not burn or put in drains." },
  { category: "Hazardous", title: "Chemical containers and sharps", examples: "Paint, solvents, pesticides, syringes, and broken sharps.", guidance: "Do not mix with household waste. Follow municipal and health-facility guidance." },
  { category: "Hazardous", title: "Used oil and fluorescent lamps", examples: "Cooking or motor oil, CFLs, and fluorescent tubes.", guidance: "Keep sealed and separate; use a dedicated hazardous-waste collection route." },
];
function initWasteGuide() {
  const list = $("#waste-guide-list");
  if (!list) return;
  let selected = "All";
  const search = $("#waste-search");
  const draw = () => {
    const query = String(search?.value || "").trim().toLowerCase();
    const matches = wasteItems.filter(item => (selected === "All" || item.category === selected) && `${item.title} ${item.examples} ${item.guidance} ${item.category}`.toLowerCase().includes(query));
    list.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement("div"); empty.className = "empty-state"; empty.textContent = "No matching waste guidance. Try another search."; list.append(empty); return;
    }
    for (const item of matches) {
      const article = document.createElement("article"); article.className = "guide-item";
      addText(article, "span", item.category, "guide-category");
      const text = document.createElement("div"); addText(text, "h3", item.title); addText(text, "p", item.examples); addText(text, "p", item.guidance); article.append(text); list.append(article);
    }
  };
  search?.addEventListener("input", draw);
  $$("[data-waste-filter]").forEach(button => button.addEventListener("click", () => {
    selected = button.dataset.wasteFilter;
    $$("[data-waste-filter]").forEach(tab => tab.setAttribute("aria-pressed", String(tab === button)));
    draw();
  }));
  draw();
}

function getSampleWeatherData() {
  const control = $("#sample-rainfall");
  const rain = Number(control?.value ?? 0);
  return { rainfallMm: rain, source: "Sample scenario only", location: "Example planning scenario" };
}
function updateWeatherAdvice() {
  const container = $("#farming-advice");
  if (!container) return;
  const sample = getSampleWeatherData();
  const advice = getAgricultureAdvice(sample.rainfallMm, Number($("#soil-moisture")?.value ?? 40));
  const lang = getLanguage();
  const translations = {
    "heavy-rain": ["Delay irrigation for 24–48 hours. Check field drainage and watch for waterlogging.", "यो नमुना अवस्थामा २४–४८ घण्टा सिँचाइ रोक्नुहोस्। निकास जाँच्नुहोस् र पानी जम्न नदिनुहोस्."],
    "some-rain": ["Check soil moisture before irrigating. Clear small channels so excess water can drain.", "सिँचाइअघि माटोको चिस्यान जाँच्नुहोस्। अतिरिक्त पानी निकास हुने साना कुलो सफा राख्नुहोस्."],
    "dry-forecast-moist-soil": ["Rain is low in this sample scenario, but the soil reading is moist. Recheck the crop root zone before adding water.", "नमुना पूर्वानुमानमा वर्षा कम छ, तर माटो चिसो छ। पानी थप्नुअघि बालीको जराको क्षेत्र फेरि जाँच्नुहोस्."],
    dry: ["If the crop root zone is dry, consider a measured morning irrigation and recheck local conditions.", "बालीको जराको माटो सुक्खा भए बिहान आवश्यक मात्रामा सिँचाइ गर्ने विचार गर्नुहोस् र स्थानीय अवस्था पुनः जाँच्नुहोस्."],
  };
  const reason = lang === "en" ? advice.reason : "यो नियममा आधारित नमुना सुझाव हो; स्थानीय मौसम, बाली र खेतको अवस्था पुष्टि गर्नुहोस्.";
  const p = $("#farming-advice-text"); if (p) p.textContent = translations[advice.level]?.[lang === "ne" ? 1 : 0] || advice.recommendation;
  const reasonEl = $("#farming-advice-reason"); if (reasonEl) reasonEl.textContent = reason;
  const rainEl = $("#rainfall-reading"); if (rainEl) rainEl.textContent = `${sample.rainfallMm} mm · ${sample.source}`;
}
function initAgriculture() {
  const mapEl = $("#agri-map");
  if (!mapEl) return;
  const saved = safeRead(STORAGE.location, { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 });
  let selected = { name: saved.name || "Kathmandu", latitude: Number(saved.latitude), longitude: Number(saved.longitude) };
  const analyze = async () => {
    $("#agri-status").textContent = "Loading";
    try {
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: String(selected.latitude), longitude: String(selected.longitude),
        daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
        forecast_days: "7", timezone: "auto",
      }).toString();
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Weather forecast unavailable");
      const data = await response.json();
      const rains = data.daily?.precipitation_sum || [];
      const probs = data.daily?.precipitation_probability_max || [];
      const highs = data.daily?.temperature_2m_max || [];
      const lows = data.daily?.temperature_2m_min || [];
      const crop = $("#agri-crop")?.value || "Vegetables";
      let bestIndex = 0;
      let bestScore = -Infinity;
      rains.forEach((rain, index) => {
        const temp = ((highs[index] || 25) + (lows[index] || 15)) / 2;
        const rainPenalty = rain >= 25 ? -40 : rain >= 12 ? -15 : 0;
        const tempPenalty = temp < 10 || temp > 35 ? -25 : temp < 15 ? -8 : 0;
        const probabilityPenalty = (probs[index] || 0) >= 70 ? -10 : 0;
        const score = 100 + rainPenalty + tempPenalty + probabilityPenalty;
        if (score > bestScore) { bestScore = score; bestIndex = index; }
      });
      const date = data.daily?.time?.[bestIndex] || "within the next 7 days";
      const rain = rains[bestIndex] ?? null;
      const high = highs[bestIndex] ?? null;
      const low = lows[bestIndex] ?? null;
      const probability = probs[bestIndex] ?? null;
      let status = "Suitable";
      if (rain >= 25 || (probability != null && probability >= 70)) status = "High Risk";
      else if (rain >= 12 || (high != null && high >= 35)) status = "Moderate Risk";
      const output = $("#agri-advice-output");
      if (output) {
        output.replaceChildren();
        addText(output, "span", status, "status-chip");
        addText(output, "h3", `Recommended review date: ${date}`);
        addText(output, "p", `${crop} in ${selected.name}. Forecast: ${rain == null ? "rain unavailable" : `${rain.toFixed(1)} mm precipitation`}, ${low == null ? "temperature unavailable" : `${low.toFixed(1)}–${high.toFixed(1)} °C`}, rain probability ${probability == null ? "unavailable" : `${probability}%`}.`);
        addText(output, "p", "This is a forecast-based screening recommendation, not a field planting order. Delay if drainage, slope, or soil conditions are poor; verify with local agricultural extension guidance.");
      }
      $("#agri-status").textContent = status;
    } catch (error) {
      $("#agri-status").textContent = "Unavailable";
      const output = $("#agri-advice-output");
      if (output) {
        output.replaceChildren();
        addText(output, "h3", "Live forecast unavailable");
        addText(output, "p", error instanceof Error ? error.message : "A planting recommendation could not be calculated.");
      }
    }
  };
  const choose = (lat, lng, name) => {
    selected = { name, latitude: lat, longitude: lng };
    safeWrite(STORAGE.location, selected);
    if (mapEl._brikshyaMap) {
      mapEl._brikshyaMap.setView([lat, lng], 8);
      if (mapEl._brikshyaSelectedPin) mapEl._brikshyaMap.removeLayer(mapEl._brikshyaSelectedPin);
      mapEl._brikshyaSelectedPin = window.L.marker([lat, lng]).addTo(mapEl._brikshyaMap).bindPopup(name).openPopup();
    }
    $("#agri-location").value = name;
    analyze();
  };
  setTimeout(() => {
    if (mapEl._brikshyaMap) mapEl._brikshyaMap.on("click", event => choose(event.latlng.lat, event.latlng.lng, `${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`));
  }, 100);
  $("#agri-location-search")?.addEventListener("click", () => {
    const query = String($("#agri-location").value || "").trim().toLowerCase();
    const match = CITY_COORDINATES.find(([name]) => name === query || query.includes(name));
    if (match) choose(match[1], match[2], $("#agri-location").value.trim());
    else showToast("Use a listed Nepal city/district or click the map.", "error");
  });
  $("#agri-current-location")?.addEventListener("click", () => navigator.geolocation?.getCurrentPosition(p => choose(p.coords.latitude, p.coords.longitude, "My current location"), () => showToast("Location permission was not granted.", "error")));
  $("#agri-crop")?.addEventListener("change", analyze);
  analyze();
}
// Real-service adapter boundary: replace the sample provider with a call to Open-Meteo
// (using supplied coordinates and an explicit fetch contract) when a trusted feed is configured.
async function fetchWeatherFromOpenMeteo(latitude, longitude) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), daily: "precipitation_sum", forecast_days: "3", timezone: "auto" }).toString();
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Weather service unavailable");
  return response.json();
}

function updateEnergyCalculator() {
  const output = $("#energy-savings");
  if (!output) return;
  try {
    const usage = Number($("#monthly-kwh")?.value ?? 0);
    const percent = Number($("#saving-percent")?.value ?? 0);
    const category = $("#energy-category")?.value || "5A";
    const tariffs = {
      "5A": { minimumCharge: 50, minimumKwh: 20, slabs: [{ from: 0, to: 20, rate: 0 }, { from: 21, to: 30, rate: 6.5 }, { from: 31, to: 50, rate: 8 }, { from: 51, to: 150, rate: 9.5 }, { from: 151, to: 250, rate: 9.5 }, { from: 251, to: 1000000, rate: 11 }] },
      "15A": { minimumCharge: 75, minimumKwh: 20, slabs: [{ from: 0, to: 20, rate: 0 }, { from: 21, to: 30, rate: 7.5 }, { from: 31, to: 50, rate: 8.5 }, { from: 51, to: 150, rate: 9.5 }, { from: 151, to: 250, rate: 9.5 }, { from: 251, to: 1000000, rate: 11 }] },
      "30A": { minimumCharge: 125, minimumKwh: 20, slabs: [{ from: 0, to: 20, rate: 0 }, { from: 21, to: 30, rate: 7.5 }, { from: 31, to: 50, rate: 8.5 }, { from: 51, to: 150, rate: 10 }, { from: 151, to: 250, rate: 10 }, { from: 251, to: 1000000, rate: 11 }] },
    };
    const result = calculateNeaDomesticBill(usage, tariffs[category]);
    const savings = calculateEnergySavings(usage, result.baseCharge / Math.max(usage, 1), percent);
    const projectedUsage = usage * (1 - percent / 100);
    const projected = calculateNeaDomesticBill(projectedUsage, tariffs[category]);
    const language = getLanguage();
    const format = value => new Intl.NumberFormat(language === "ne" ? "ne-NP" : "en", { style: "currency", currency: "NPR", maximumFractionDigits: 0 }).format(value);
    output.textContent = format(Math.max(0, result.baseCharge - projected.baseCharge));
    const before = $("#energy-before"); if (before) before.textContent = format(result.baseCharge);
    const after = $("#energy-after"); if (after) after.textContent = format(projected.baseCharge);
    const saved = $("#saved-kwh"); if (saved) saved.textContent = `${savings.savedKwh} kWh`;
    const breakdown = $("#energy-breakdown");
    if (breakdown) breakdown.textContent = result.breakdown.map(item => `${item.units} kWh at NPR ${item.rate}/kWh = NPR ${item.cost}`).join(" · ") || `Minimum charge: NPR ${result.minimumCharge}`;
  } catch (error) { output.textContent = error.message; }
}
function initEnergyCalculator() {
  ["#monthly-kwh", "#energy-category", "#saving-percent"].forEach(selector => $(selector)?.addEventListener("input", updateEnergyCalculator));
  updateEnergyCalculator();
}

function initChecklist() {
  const checkboxes = $$("[data-checklist-item]");
  if (!checkboxes.length) return;
  const saved = safeRead(STORAGE.checklist, {});
  checkboxes.forEach(input => { input.checked = Boolean(saved[input.dataset.checklistItem]); });
  const update = () => {
    const values = Object.fromEntries(checkboxes.map(input => [input.dataset.checklistItem, input.checked]));
    safeWrite(STORAGE.checklist, values);
    const done = checkboxes.filter(input => input.checked).length;
    const progress = $("#checklist-progress");
    if (progress) progress.style.width = `${checkboxes.length ? done / checkboxes.length * 100 : 0}%`;
    const count = $("#checklist-count"); if (count) count.textContent = `${done} / ${checkboxes.length}`;
  };
  checkboxes.forEach(input => input.addEventListener("change", update));
  update();
}
function initCampaigns() {
  const campaignState = safeRead(STORAGE.campaigns, {});
  $$('[data-campaign]').forEach(button => {
    const id = button.dataset.campaign;
    const updateButton = () => {
      const joined = Boolean(campaignState[id]);
      button.textContent = joined ? "Joined locally" : "Join locally";
      button.setAttribute("aria-pressed", String(joined));
    };
    updateButton();
    button.addEventListener("click", () => {
      campaignState[id] = !campaignState[id];
      safeWrite(STORAGE.campaigns, campaignState);
      updateButton();
      refreshReportViews();
      showToast(campaignState[id] ? "Participation saved on this device." : "Participation removed on this device.");
    });
  });
}
async function apiRequest(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function initAccounts() {
  const login = $("#login-form");
  const register = $("#register-form");
  if (!login && !register) return;
  $("#register-role")?.addEventListener("change", event => {
    $("#social-fields").hidden = event.target.value !== "social_worker";
  });
  login?.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const data = new FormData(login);
      const payload = await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email: data.get("email"), password: data.get("password") }) });
      showToast(`Signed in as ${payload.user.fullName}.`);
      login.reset();
      refreshAccount();
    } catch (error) { showToast(error.message, "error"); }
  });
  register?.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const data = new FormData(register);
      const role = data.get("role");
      let citizenshipDocument = "";
      const file = $("#register-document")?.files?.[0];
      if (role === "social_worker" && file) citizenshipDocument = await readAsDataURL(file);
      if (role === "social_worker" && data.get("policyAccepted") !== "on") throw new Error("Accept the Social Worker Policy before submitting.");
      await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          fullName: data.get("fullName"), email: data.get("email"), password: data.get("password"), role,
          phone: data.get("phone"), address: data.get("address"), citizenshipId: data.get("citizenshipId"),
          reason: data.get("reason"), citizenshipDocument, policyAccepted: data.get("policyAccepted") === "on",
        }),
      });
      showToast(role === "social_worker" ? "Application submitted. Await administrator verification." : "Citizen account created. You can now sign in.");
      register.reset();
      if ($("#social-fields")) $("#social-fields").hidden = true;
    } catch (error) { showToast(error.message, "error"); }
  });
  $("#logout-button")?.addEventListener("click", async () => {
    await apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
    refreshAccount();
  });
  refreshAccount();
}

async function refreshAccount() {
  if (!$("#account-status")) return;
  try {
    const payload = await apiRequest("/api/auth/me");
    const user = payload.user;
    if (!user) {
      $("#account-status").textContent = "Not signed in.";
      $("#account-role").textContent = "Guest";
      $("#account-guest").hidden = false;
      $("#account-session").hidden = true;
      return;
    }
    $("#account-status").textContent = "Signed in to the local server account.";
    $("#account-role").textContent = user.role === "social_worker" ? "Social worker" : user.role === "admin" ? "Administrator" : "Citizen";
    $("#account-name").textContent = user.fullName;
    $("#account-guest").hidden = true;
    $("#account-session").hidden = false;
    const workspace = $("#role-workspace");
    workspace.replaceChildren();
    const cards = user.role === "admin"
      ? [["Administration", "Manage social worker verification and platform reports.", "/api/admin/overview"]]
      : user.role === "social_worker"
        ? [["Issue management", "Review citizen reports and update assigned work.", "/api/reports"]]
        : [["Citizen participation", "Submit reports, track updates, and earn verified contribution points.", "/api/reports"]];
    for (const [title, text, endpoint] of cards) {
      const card = document.createElement("article");
      card.className = "tip-card";
      addText(card, "strong", title);
      addText(card, "p", text);
      workspace.append(card);
      apiRequest(endpoint).then(data => {
        if (data.reports) addText(card, "p", `${data.reports.length} report(s) visible.`);
        if (data.citizens != null) addText(card, "p", `${data.citizens} citizens · ${data.pendingApplications} pending applications · ${data.pendingReports} pending reports.`);
      }).catch(() => {});
    }
  } catch {
    $("#account-status").textContent = "Account service unavailable.";
  }
}

async function initLeaderboard() {
  const container = $("#community-leaderboard");
  if (!container) return;
  try {
    const payload = await apiRequest("/api/leaderboard");
    container.replaceChildren();
    if (!payload.leaderboard.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No approved contributions yet.";
      container.append(empty);
      return;
    }
    for (const person of payload.leaderboard) {
      const row = document.createElement("article");
      row.className = "report-card";
      addText(row, "span", `#${person.rank}`, "report-mark");
      const body = document.createElement("div");
      addText(body, "h3", person.name);
      addText(body, "p", `${person.points} contribution points · ${person.approved} approved contributions`, "report-meta");
      row.append(body);
      container.append(row);
    }
  } catch {
    container.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Leaderboard unavailable until the local account service is running.";
    container.append(empty);
  }
}

function initFeedbackForm() {
  const form = $("#feedback-form");
  if (!form) return;
  form.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(form);
    const message = String(data.get("message") || "").trim();
    if (message.length < 8) { showToast("Please add a little more detail to your feedback.", "error"); return; }
    const items = safeRead(STORAGE.feedback, []);
    items.unshift({ id: `${Date.now()}`, name: String(data.get("name") || "").trim(), email: String(data.get("email") || "").trim(), message, createdAt: new Date().toISOString() });
    if (!safeWrite(STORAGE.feedback, items.slice(0, 50))) return;
    form.reset();
    showToast("Feedback saved on this device only. No message was sent.");
  });
}

function buildChart(canvas, type, labels, label, data, color, yTitle = "") {
  if (!canvas || !window.Chart) return;
  const dark = document.documentElement.dataset.theme === "dark";
  const text = dark ? "#adbbb2" : "#65766d";
  const grid = dark ? "#34463b" : "#dfe5da";
  charts.push(new window.Chart(canvas, {
    type,
    data: { labels, datasets: [{ label, data, borderColor: color, backgroundColor: type === "doughnut" ? ["#74a95a", "#477f91", "#c48a34"] : `${color}22`, borderWidth: 2, fill: type === "line", tension: .35, pointRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: type === "doughnut", labels: { color: text } }, tooltip: { enabled: true } }, scales: type === "doughnut" ? {} : { x: { ticks: { color: text }, grid: { color: grid } }, y: { beginAtZero: true, ticks: { color: text }, grid: { color: grid }, title: { display: Boolean(yTitle), text: yTitle, color: text } } } },
  }));
}
function rebuildCharts() {
  charts.forEach(chart => chart.destroy());
  charts = [];
  const lang = getLanguage();
  const monthNames = lang === "ne" ? ["माघ", "फागुन", "चैत", "बैशाख", "जेठ", "असार"] : ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  buildChart($("#air-chart"), "line", [], "Verified air readings", [], "#477f91");
  buildChart($("#energy-chart"), "line", monthNames, "Example kWh (illustrative)", [112, 98, 105, 91, 86, 94], "#74a95a", "Illustrative kWh");
  buildChart($("#waste-chart"), "doughnut", lang === "ne" ? ["जैविक", "पुनःप्रयोग", "अन्य"] : ["Organic", "Recyclable", "Other"], "Illustrative category mix", [46, 34, 20], "#74a95a");
  buildChart($("#energy-module-chart"), "bar", lang === "ne" ? ["पहिले", "सुझावपछि"] : ["Before", "With example tips"], "Estimated monthly NPR (example)", [1200, 1020], "#74a95a", "Example NPR");
}
function initialize() {
  initTheme();
  renderSidebar();
  initControls();
  applyLanguage(getLanguage());
  initReportForm();
  initEarthMonitor();
  initClimate();
  initializeMaps();
  initWasteGuide();
  initAgriculture();
  initEnergyCalculator();
  initChecklist();
  initCampaigns();
  initFeedbackForm();
  initAccounts();
  initLeaderboard();
  refreshReportViews();
  rebuildCharts();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
else initialize();
