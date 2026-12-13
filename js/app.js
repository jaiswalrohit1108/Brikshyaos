import { calculateApplianceUsage, calculateNeaDomesticBill, createReportRecord } from "./core.mjs";
import { buildAgricultureRecommendation } from "./agriculture.mjs";

const STORAGE = {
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
let serverReports = [];
let reportRefreshPromise = null;
let reportRefreshWarningShown = false;
let currentAirData = null;
let currentWeatherData = null;
let domesticTariffs = null;
let energyMaintenanceData = null;
let energyOfficeData = null;
let energyOfficeVisibleCount = 15;
const NEPAL_BOUNDS = [[26.2, 79.8], [30.5, 88.3]];
let nepalBoundary = null;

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
const NEPAL_DISTRICTS = [
  "Achham", "Arghakhanchi", "Baglung", "Baitadi", "Bajhang", "Bajura", "Banke", "Bara", "Bardiya", "Bhaktapur",
  "Bhojpur", "Chitwan", "Dadeldhura", "Dailekh", "Dang", "Darchula", "Dhading", "Dhankuta", "Dhanusha", "Dolakha",
  "Dolpa", "Doti", "Gorkha", "Gulmi", "Humla", "Ilam", "Jajarkot", "Jhapa", "Jumla", "Kailali",
  "Kalikot", "Kanchanpur", "Kapilvastu", "Kaski", "Kathmandu", "Kavrepalanchok", "Khotang", "Lalitpur", "Lamjung", "Mahottari",
  "Makwanpur", "Manang", "Morang", "Mugu", "Mustang", "Myagdi", "Nawalparasi West", "Nawalpur", "Nuwakot", "Okhaldhunga",
  "Palpa", "Panchthar", "Parbat", "Parsa", "Pyuthan", "Ramechhap", "Rasuwa", "Rautahat", "Rolpa", "Rukum East",
  "Rukum West", "Rupandehi", "Salyan", "Sankhuwasabha", "Saptari", "Sarlahi", "Sindhuli", "Sindhupalchok", "Siraha", "Solukhumbu",
  "Sunsari", "Syangja", "Tanahun", "Taplejung", "Terhathum", "Udayapur",
];
const ELECTRICITY_REPORT_TYPES = new Set([
  "Electricity outage",
  "Damaged electricity infrastructure",
  "Other electricity issue",
]);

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
      <a id="government-coordination-link" href="/government-coordination.html" hidden><span class="nav-dot" aria-hidden="true"></span><span>Government Coordination (Demo)</span></a>
      ${link("/about.html", "About & feedback", "परिचय र सुझाव")}
      ${link("/", "Home", "गृहपृष्ठ")}
    </nav>
    <section class="sidebar-profile" id="sidebar-profile" aria-label="Signed-in profile" hidden>
      <div class="nav-label">Signed in</div>
      <strong id="sidebar-profile-name"></strong>
      <span id="sidebar-profile-role"></span>
      <span class="sidebar-profile-email" id="sidebar-profile-email"></span>
      <button class="btn btn-secondary btn-small" id="sidebar-logout-button" type="button">Sign out</button>
    </section>
    <div class="sidebar-note"><strong data-en="One Platform. One Planet." data-ne="एक मञ्च। एक पृथ्वी।">One Platform. One Planet.</strong><span data-en="Information first. Local action next." data-ne="पहिले जानकारी। त्यसपछि स्थानीय काम।">Information first. Local action next.</span></div>`;
  applyLanguage(getLanguage());
}
function roleLabel(role) {
  return ({
    citizen: "Citizen",
    social_worker: "Social worker",
    admin: "Administrator",
    government: "Government representative",
  })[role] || "Member";
}
function dashboardPath(role) {
  return ({
    citizen: "/citizen-dashboard.html",
    social_worker: "/worker-dashboard.html",
    admin: "/admin-dashboard.html",
    government: "/government-dashboard.html",
  })[role] || "/dashboard.html";
}
function updateSidebarProfile(user) {
  const profile = $("#sidebar-profile");
  if (!profile) return;
  profile.hidden = !user;
  if (!user) return;
  $("#sidebar-profile-name").textContent = user.fullName;
  $("#sidebar-profile-role").textContent = roleLabel(user.role);
  $("#sidebar-profile-email").textContent = user.email;
  const coordination = $("#government-coordination-link");
  if (coordination) coordination.hidden = !["admin", "government"].includes(user.role);
}
async function refreshSidebarProfile() {
  try {
    const { user } = await apiRequest("/api/auth/me");
    updateSidebarProfile(user);
  } catch (error) {
    console.error("Could not load the signed-in profile.", error);
    updateSidebarProfile(null);
  }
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
  window.addEventListener("storage", event => {
    if (event.key !== STORAGE.location || !event.newValue) return;
    try {
      const location = JSON.parse(event.newValue);
      if (!isNepalCoordinate(location.latitude, location.longitude)) return;
      $$("[data-map-select]").forEach(mapEl => {
        const map = mapEl._brikshyaMap;
        if (!map || !window.L) return;
        if (mapEl._brikshyaLocationPin) map.removeLayer(mapEl._brikshyaLocationPin);
        mapEl._brikshyaLocationPin = window.L.marker([location.latitude, location.longitude]).addTo(map).bindPopup(location.name || "Selected Nepal location");
        map.setView([location.latitude, location.longitude], 8);
      });
      window.dispatchEvent(new CustomEvent("brikshya:locationchange", { detail: location }));
    } catch (error) {
      console.error("Could not read the shared map location.", error);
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
function isNepalCoordinate(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < NEPAL_BOUNDS[0][0] || lat > NEPAL_BOUNDS[1][0] || lng < NEPAL_BOUNDS[0][1] || lng > NEPAL_BOUNDS[1][1]) return false;
  if (!nepalBoundary) return true;
  const geometry = nepalBoundary.features?.[0]?.geometry;
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.some(rings => pointInRing(lng, lat, rings[0]) && !rings.slice(1).some(ring => pointInRing(lng, lat, ring)));
}
function pointInRing(longitude, latitude, ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    const cross = (longitude - x1) * (y2 - y1) - (latitude - y1) * (x2 - x1);
    if (Math.abs(cross) < 1e-8 && longitude >= Math.min(x1, x2) - 1e-8 && longitude <= Math.max(x1, x2) + 1e-8 && latitude >= Math.min(y1, y2) - 1e-8 && latitude <= Math.max(y1, y2) + 1e-8) return true;
    if ((y1 > latitude) !== (y2 > latitude) && longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}
async function geocodeNepal(query) {
  const search = String(query || "").trim();
  if (search.length < 2) throw new Error("Enter at least two characters to search for a place.");
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name: search, count: "20", language: "en", format: "json" }).toString();
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Place search is currently unavailable.");
  const data = await response.json();
  const match = (data.results || []).find(item => item.country_code === "NP" && isNepalCoordinate(item.latitude, item.longitude));
  if (!match) throw new Error("No matching place in Nepal was found. Try a nearby municipality or district.");
  return {
    name: [match.name, match.admin1].filter(Boolean).join(", "),
    latitude: match.latitude,
    longitude: match.longitude,
  };
}
function getAllReports() {
  return [...serverReports];
}
function getLocationCoordinates(report) {
  const latitude = report.latitude;
  const longitude = report.longitude;
  if (latitude != null && longitude != null && latitude !== "" && longitude !== "" && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))) {
    const lat = Number(report.latitude);
    const lng = Number(report.longitude);
    return isNepalCoordinate(lat, lng) ? { lat, lng, approximate: false } : null;
  }
  const location = String(report.location || "").toLowerCase();
  const match = CITY_COORDINATES.find(([name]) => location.includes(name));
  return match && isNepalCoordinate(match[1], match[2]) ? { lat: match[1], lng: match[2], approximate: true } : null;
}
function renderReportList(container, reportSet, limit = 8) {
  if (!container) return;
  container.replaceChildren();
  const reports = [...reportSet].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, limit);
  if (!reports.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No reports are visible to this account yet.";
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
  const reports = getAllReports();
  renderReportList($("#recent-reports"), reports, 5);
  renderReportList($("#submitted-reports"), reports, 50);
  const reportCount = $("#report-count");
  if (reportCount) reportCount.textContent = String(reports.length);
  const participation = $("#participation-count");
  if (participation) participation.textContent = String(reports.filter(report => report.status === "Resolved").length);
  refreshMaps();
  updateReportChart();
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
    const filter = mapEl.dataset.reportTypeFilter;
    for (const report of getAllReports()) {
      if (filter && !String(report.type || "").toLowerCase().includes(filter.toLowerCase())) continue;
      const position = getLocationCoordinates(report);
      if (!position) continue;
      const marker = window.L.marker([position.lat, position.lng]).bindPopup(makePopupContent(report, position.approximate));
      marker.addTo(reportLayer);
      points.push([position.lat, position.lng]);
    }
    if (["dashboard-map", "earth-map", "community-map", "waste-map"].includes(mapEl.id) && points.length) {
      if (points.length === 1) map.setView(points[0], 8);
      else map.fitBounds(points, { padding: [22, 22], maxZoom: 9 });
    }
  });
}
async function initializeMaps() {
  const mapEls = $$('[data-report-map], [data-energy-map]');
  if (!mapEls.length) return;
  if (!window.L) {
    mapEls.forEach(el => {
      el.textContent = el.dataset.energyMap
        ? "The interactive map needs an internet connection. NEA contacts and notices remain available below."
        : "Map tiles need an internet connection. Reports remain in the shared account database.";
    });
    return;
  }
  try {
    const response = await fetch("/assets/nepal-boundary.geojson", { headers: { Accept: "application/geo+json, application/json" } });
    if (!response.ok) throw new Error(`Nepal boundary data request failed (${response.status}).`);
    const boundary = await response.json();
    const geometry = boundary.features?.[0]?.geometry;
    if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) throw new Error("Nepal boundary data has an unsupported geometry.");
    nepalBoundary = boundary;
  } catch (error) {
    nepalBoundary = null;
    console.error("Nepal boundary data could not be loaded; map selection is using a coarse regional extent.", error);
  }
  mapEls.forEach(mapEl => {
    if (mapEl._brikshyaMap) {
      requestAnimationFrame(() => mapEl._brikshyaMap.invalidateSize());
      return;
    }
    const map = window.L.map(mapEl, {
      scrollWheelZoom: true,
      touchZoom: true,
      zoomControl: true,
      minZoom: 5,
      maxZoom: 18,
      maxBounds: window.L.latLngBounds(NEPAL_BOUNDS),
      maxBoundsViscosity: 1,
    }).setView([28.2, 84.2], 7);
    const baseMapTiles = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · Nepal boundary: <a href="https://www.geoboundaries.org/" target="_blank" rel="noopener noreferrer">geoBoundaries (CC BY 4.0)</a>',
    }).addTo(map);
    if (mapEl.id === "agri-map") {
      baseMapTiles.on("tileerror", () => {
        const mapNote = $("#agri-crop-map-note");
        if (mapNote) mapNote.textContent = "OpenStreetMap could not load one or more base tiles. Map controls remain available; retry later and do not bulk-load tiles.";
      });
    }
    if (mapEl.id === "agri-map") {
      const cropMapLayers = { Maize: "Maize", Wheat: "wheatland" };
      const updateCropMapLayer = () => {
        if (mapEl._agriCropLayer) {
          map.removeLayer(mapEl._agriCropLayer);
          mapEl._agriCropLayer = null;
        }
        const layerName = cropMapLayers[$("#agri-crop")?.value];
        const mapNote = $("#agri-crop-map-note");
        const legend = $("#agri-map-legend");
        if (legend) legend.replaceChildren();
        if (layerName) {
          mapEl._agriCropLayer = window.L.tileLayer.wms("https://soil.narc.gov.np/geoserver/dsm/wms", {
            layers: layerName,
            format: "image/png",
            transparent: true,
            version: "1.1.1",
            opacity: 0.62,
            attribution: '<a href="https://soil.narc.gov.np/crop/cropmap/" target="_blank" rel="noopener noreferrer">NARC National Soil Science Research Centre crop map</a>',
          }).addTo(map);
          mapEl._agriCropLayer.on("tileerror", () => {
            if (mapNote) mapNote.textContent = `The NARC ${$("#agri-crop").value} suitability layer could not be loaded. No crop suitability has been inferred.`;
          });
          if (mapNote) mapNote.textContent = `${$("#agri-crop").value} suitability map layer from NARC. This is a regional screening layer, not a farm-level diagnosis or yield guarantee; the service does not expose a layer publication date.`;
          if (legend) {
            const image = document.createElement("img");
            image.src = `https://soil.narc.gov.np/geoserver/dsm/wms?SERVICE=WMS&VERSION=1.0.0&REQUEST=GetLegendGraphic&FORMAT=image/png&WIDTH=220&HEIGHT=180&LAYER=${encodeURIComponent(layerName)}`;
            image.alt = `NARC ${$("#agri-crop").value} crop suitability map legend`;
            image.loading = "lazy";
            image.addEventListener("error", () => {
              if (mapNote) mapNote.textContent = `NARC ${$("#agri-crop").value} map layer is selected, but its legend image could not be loaded.`;
            }, { once: true });
            legend.append(image);
          }
        } else if (mapNote) {
          mapNote.textContent = `NARC does not publish a connected suitability overlay for ${$("#agri-crop")?.value || "this crop"} here. No substitute layer is shown.`;
        }
      };
      $("#agri-crop")?.addEventListener("change", updateCropMapLayer);
      updateCropMapLayer();
    }
    if (nepalBoundary) {
      mapEl._brikshyaBoundary = window.L.geoJSON(nepalBoundary, {
        interactive: false,
        style: { color: "#174a36", weight: 2, opacity: 0.9, fill: false },
      }).addTo(map);
    }
    mapEl._brikshyaMap = map;
    mapEl._brikshyaReports = window.L.layerGroup().addTo(map);
    if (mapEl.dataset.energyMap) mapEl._energyMarkers = window.L.layerGroup().addTo(map);
    if (mapEl.id === "report-map") {
      map.on("click", event => {
        if (!isNepalCoordinate(event.latlng.lat, event.latlng.lng)) return;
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
    if (mapEl.dataset.mapSelect) {
      map.on("click", event => {
        if (!isNepalCoordinate(event.latlng.lat, event.latlng.lng)) return;
        const location = {
          name: `${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`,
          latitude: event.latlng.lat,
          longitude: event.latlng.lng,
        };
        selectSharedLocation(location, mapEl);
      });
    }
    const savedLocation = safeRead(STORAGE.location, null);
    if (mapEl.dataset.mapSelect && savedLocation && isNepalCoordinate(savedLocation.latitude, savedLocation.longitude)) {
      map.setView([savedLocation.latitude, savedLocation.longitude], 8);
      mapEl._brikshyaLocationPin = window.L.marker([savedLocation.latitude, savedLocation.longitude]).addTo(map).bindPopup(savedLocation.name || "Selected Nepal location");
    }
    requestAnimationFrame(() => map.invalidateSize());
  });
  refreshMaps();
}

function selectSharedLocation(location, sourceMap = null) {
  if (!isNepalCoordinate(location.latitude, location.longitude)) {
    showToast("Choose a location within Nepal.", "error");
    return;
  }
  safeWrite(STORAGE.location, location);
  $$("[data-map-select]").forEach(mapEl => {
    const map = mapEl._brikshyaMap;
    if (!map) return;
    if (mapEl._brikshyaLocationPin) map.removeLayer(mapEl._brikshyaLocationPin);
    mapEl._brikshyaLocationPin = window.L.marker([location.latitude, location.longitude]).addTo(map).bindPopup(location.name || "Selected Nepal location");
    if (mapEl !== sourceMap) map.setView([location.latitude, location.longitude], 8);
  });
  window.dispatchEvent(new CustomEvent("brikshya:locationchange", { detail: location }));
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
  let latestAirRequest = 0;
  const render = async () => {
    const requestId = ++latestAirRequest;
    safeWrite(STORAGE.location, selected);
    updateLocationStatus(selected.name);
    const locationOutput = $("#earth-location");
    if (locationOutput && document.activeElement !== locationOutput) locationOutput.value = selected.name;
    const locationTitle = $("#earth-air-location");
    if (locationTitle) locationTitle.textContent = selected.name;
    $("#earth-air-status")?.replaceChildren(document.createTextNode("Loading"));
    try {
      const data = await fetchLiveAir(selected.latitude, selected.longitude);
      if (requestId !== latestAirRequest) return;
      const current = data.current || {};
      const aqi = Number(current.us_aqi);
      if (!Number.isFinite(aqi)) throw new Error("No current US AQI value was returned.");
      currentAirData = { data, location: selected };
      const [category, guidance, severity] = aqiCategory(aqi);
      const status = $("#earth-air-status");
      status.textContent = category;
      status.className = `status-chip ${severity === "ok" ? "ok" : "warning"}`;
      $("#earth-aqi").textContent = String(Math.round(aqi));
      $("#earth-air-guidance").textContent = aqi > 100 ? `Air-quality advisory — ${selected.name}: ${guidance}` : `No AQI health warning at the selected threshold. ${guidance}`;
      $("#earth-air-time").textContent = `US AQI · Provider time: ${current.time || "unavailable"} · Open-Meteo modeled estimate, not a verified ground-station reading`;
      setChartData("air-chart", [current.time || "Now"], "Modeled US AQI", [aqi]);
      const dashboardAqi = $("#dashboard-air-value");
      if (dashboardAqi) dashboardAqi.textContent = String(Math.round(aqi));
      const dashboardStatus = $("#dashboard-air-status");
      if (dashboardStatus) dashboardStatus.textContent = `${category} · ${selected.name}`;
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
      if (requestId !== latestAirRequest) return;
      currentAirData = null;
      $("#earth-air-status").textContent = "Unavailable";
      $("#earth-air-status").className = "status-chip warning";
      $("#earth-aqi").textContent = "—";
      $("#earth-air-guidance").textContent = error instanceof Error ? error.message : "No verified air reading is available.";
      $("#earth-air-time").textContent = "No live station reading or nearest-station distance is inferred.";
      $("#earth-air-details")?.replaceChildren();
    }
  };
  const chooseCoordinates = (latitude, longitude, name) => {
    if (!isNepalCoordinate(latitude, longitude)) return showToast("Choose a location within Nepal.", "error");
    selectSharedLocation({ name, latitude, longitude });
  };
  window.addEventListener("brikshya:locationchange", event => {
    selected = event.detail;
    render();
  });
  chooseCoordinates(selected.latitude, selected.longitude, selected.name);

  $("#earth-location-search")?.addEventListener("click", async () => {
    const button = $("#earth-location-search");
    button.disabled = true;
    try {
      const location = await geocodeNepal($("#earth-location")?.value);
      chooseCoordinates(location.latitude, location.longitude, location.name);
    } catch (error) { showToast(error.message, "error"); }
    finally { button.disabled = false; }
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
  const requestedType = new URLSearchParams(window.location.search).get("type");
  const typeSelect = $("#report-type", form);
  if (requestedType && [...typeSelect.options].some(option => option.value === requestedType)) typeSelect.value = requestedType;
  const photoInput = $("#report-photo", form);
  const submitButton = $("[type=submit]", form);
  const accessStatus = $("#report-auth-status");
  async function updateAccess() {
    try {
      const { user } = await apiRequest("/api/auth/me");
      const canSubmit = user?.role === "citizen" && user.accountStatus === "Approved";
      if (submitButton) submitButton.disabled = !canSubmit;
      if (accessStatus) {
        accessStatus.textContent = canSubmit
          ? `Submitting as ${user.fullName}. Reports are saved to the shared account database.`
          : user ? "Only approved citizen accounts can submit reports." : "An approved citizen account is required to submit to the shared report queue.";
      }
    } catch (error) {
      if (submitButton) submitButton.disabled = true;
      if (accessStatus) accessStatus.textContent = `Account service unavailable: ${error.message}`;
    }
  }
  updateAccess();
  $("#report-location-search")?.addEventListener("click", async () => {
    const button = $("#report-location-search");
    button.disabled = true;
    try {
      const location = await geocodeNepal($("#report-location", form).value);
      const mapEl = $("#report-map");
      const map = mapEl?._brikshyaMap;
      if (!map || !window.L) throw new Error("The interactive map is not available.");
      currentMapPin = window.L.latLng(location.latitude, location.longitude);
      $("#latitude", form).value = location.latitude.toFixed(6);
      $("#longitude", form).value = location.longitude.toFixed(6);
      map.setView([location.latitude, location.longitude], 12);
      if (mapEl._brikshyaSelectedPin) map.removeLayer(mapEl._brikshyaSelectedPin);
      mapEl._brikshyaSelectedPin = window.L.marker([location.latitude, location.longitude]).addTo(map).bindPopup(location.name).openPopup();
      $("#pin-status").textContent = `Place found: ${location.name} · ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}.`;
    } catch (error) { showToast(error.message, "error"); }
    finally { button.disabled = false; }
  });
  photoInput?.addEventListener("change", () => {
    const file = photoInput.files?.[0];
    const note = $("#photo-status");
    if (note) note.textContent = file ? `${file.name} · will be compressed and uploaded securely` : "No photo selected.";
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
    if (submitButton) submitButton.disabled = true;
    try {
      const { user } = await apiRequest("/api/auth/me");
      if (user?.role !== "citizen" || user.accountStatus !== "Approved") throw new Error("An approved citizen account is required to submit a shared report.");
      const formData = new FormData(form);
      const photo = await compressImage(photoInput?.files?.[0]);
      const record = createReportRecord({
        type: formData.get("type"),
        location: formData.get("location"),
        description: formData.get("description"),
        latitude: $("#latitude", form).value,
        longitude: $("#longitude", form).value,
        photo,
      });
      await apiRequest("/api/reports", { method: "POST", body: JSON.stringify(record) });
      await refreshServerReports();
      form.reset();
      currentMapPin = null;
      $("#pin-status")?.replaceChildren(document.createTextNode("No map pin selected. You can click the map to place one."));
      $("#photo-status").textContent = "No photo selected.";
      if ($("#report-map")?._brikshyaSelectedPin) $("#report-map")._brikshyaMap.removeLayer($("#report-map")._brikshyaSelectedPin);
      refreshReportViews();
      showToast("Report submitted to the shared account system.");
      await updateAccess();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "The report could not be saved.", "error");
    } finally {
      await updateAccess();
    }
  });
}

function initClimate() {
  const list = $("#climate-warning-list");
  if (!list) return;
  const saved = safeRead(STORAGE.location, { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 });
  let selected = { name: saved.name || "Kathmandu", latitude: Number(saved.latitude), longitude: Number(saved.longitude) };
  $("#climate-location").value = selected.name;
  let latestWarningRequest = 0;

  const renderWarnings = async () => {
    const requestId = ++latestWarningRequest;
    list.replaceChildren();
    const official = document.createElement("article");
    official.className = "tip-card";
    addText(official, "strong", "Official weather and disaster warnings");
    addText(official, "p", `Location: ${selected.name}. No live DHM/BIPAD feed is connected. Check the official channels below before acting.`);
    list.append(official);

    const community = document.createElement("article");
    community.className = "tip-card";
    const localReports = getAllReports().filter(report => {
      const reportLocation = String(report.location || "").toLowerCase();
      const selectedName = selected.name.toLowerCase();
      return (reportLocation && (reportLocation.includes(selectedName) || selectedName.includes(reportLocation))) || (report.latitude != null && Math.abs(Number(report.latitude) - selected.latitude) < 0.15 && Math.abs(Number(report.longitude) - selected.longitude) < 0.15);
    });
    addText(community, "strong", "Community observations");
    addText(community, "p", localReports.length ? `${localReports.length} unverified local report(s) are near ${selected.name}. Verify with official sources.` : `No unverified local report matched ${selected.name}.`);
    list.append(community);

    try {
      const data = await fetchLiveAir(selected.latitude, selected.longitude);
      if (requestId !== latestWarningRequest) return;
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
      if (requestId !== latestWarningRequest) return;
      const air = document.createElement("article");
      air.className = "tip-card";
      addText(air, "strong", "Air-quality advisory");
      addText(air, "p", "The live air-quality provider is unavailable. No AQI alert has been generated.");
      list.append(air);
    }

    try {
      const weather = await fetchWeatherFromOpenMeteo(selected.latitude, selected.longitude);
      if (requestId !== latestWarningRequest) return;
      const daily = weather.daily || {};
      const rain = Number(daily.precipitation_sum?.[0]);
      const probability = Number(daily.precipitation_probability_max?.[0]);
      const high = Number(daily.temperature_2m_max?.[0]);
      const weatherCard = document.createElement("article");
      weatherCard.className = "tip-card";
      addText(weatherCard, "strong", "Forecast indicator · not an official alert");
      const rainfall = Number.isFinite(rain) ? `${rain.toFixed(1)} mm forecast rain` : "Rainfall forecast unavailable";
      const rainProbability = Number.isFinite(probability) ? `${probability}% rain probability` : "";
      const temperature = Number.isFinite(high) ? `High ${high.toFixed(1)} °C` : "";
      const advisory = Number.isFinite(rain) && rain >= 50
        ? "A high precipitation amount is forecast; check DHM and local authorities for official warnings."
        : Number.isFinite(probability) && probability >= 80
          ? "Rain is likely in the forecast. This is not a flood warning; check DHM and local authorities."
          : "No high-precipitation advisory generated from this forecast. This is not a flood or landslide risk assessment.";
      addText(weatherCard, "p", `${selected.name} · ${[rainfall, rainProbability, temperature].filter(Boolean).join(" · ")}. ${advisory}`);
      list.append(weatherCard);
    } catch {
      if (requestId !== latestWarningRequest) return;
      const weatherCard = document.createElement("article");
      weatherCard.className = "tip-card";
      addText(weatherCard, "strong", "Weather forecast");
      addText(weatherCard, "p", "The live weather provider is unavailable; no weather advisory has been generated.");
      list.append(weatherCard);
    }
  };
  window.addEventListener("brikshya:locationchange", event => {
    selected = event.detail;
    $("#climate-location").value = selected.name;
    $("#climate-location-status").textContent = selected.name;
    renderWarnings();
  });
  window.addEventListener("brikshya:reportschange", renderWarnings);
  $("#climate-location-search")?.addEventListener("click", async () => {
    const button = $("#climate-location-search");
    button.disabled = true;
    try {
      const location = await geocodeNepal($("#climate-location").value);
      selectSharedLocation(location);
    } catch (error) { showToast(error.message, "error"); }
    finally { button.disabled = false; }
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

function initAgriculture() {
  const mapEl = $("#agri-map");
  if (!mapEl) return;
  const saved = safeRead(STORAGE.location, null);
  let selected = saved && isNepalCoordinate(saved.latitude, saved.longitude)
    ? { ...saved, latitude: Number(saved.latitude), longitude: Number(saved.longitude) }
    : { name: "Kathmandu", latitude: 27.7172, longitude: 85.324, province: "Bagmati", district: "Kathmandu", municipality: "Kathmandu" };
  const locationInput = $("#agri-location");
  if (locationInput) locationInput.value = selected.municipality || selected.name;
  if ($("#agri-province") && selected.province) $("#agri-province").value = selected.province;
  if ($("#agri-district") && selected.district) $("#agri-district").value = selected.district;
  let matchingLocations = [];
  let latestAnalysis = 0;
  const formatDate = value => {
    if (!value) return "date unavailable";
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeZone: "Asia/Kathmandu" }).format(date);
  };
  const formatTimestamp = value => {
    if (!value) return "time not provided";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "time not provided"
      : `${new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kathmandu" }).format(date)} NPT`;
  };
  const requestJson = async path => {
    const response = await fetch(path, { headers: { Accept: "application/json" } });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
    return payload;
  };
  const renderWeatherTable = (title, days) => {
    const section = document.createElement("section");
    section.className = "agri-weather-section";
    addText(section, "h3", title);
    if (days.length) addText(section, "p", `${days[0].date} through ${days[days.length - 1].date}.`, "muted");
    if (!days.length) {
      addText(section, "p", "No daily values are available for this period.", "muted");
      return section;
    }
    const scroll = document.createElement("div");
    scroll.className = "agri-weather-scroll";
    const table = document.createElement("table");
    table.className = "agri-weather-table";
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    for (const label of ["Date", "Rain (mm)", "Rain chance (%)", "Min (°C)", "Max (°C)", "Average (°C)", "Max wind (km/h)", "ET0 (mm)"]) addText(headerRow, "th", label);
    head.append(headerRow);
    const body = document.createElement("tbody");
    for (const day of days) {
      const row = document.createElement("tr");
      const values = [
        formatDate(day.date),
        day.rainfallMm,
        day.rainProbabilityPercent,
        day.minimumTemperatureC,
        day.maximumTemperatureC,
        day.averageTemperatureC,
        day.maximumWindSpeedKmh,
        day.referenceEvapotranspirationMm,
      ];
      values.forEach((value, index) => addText(row, "td", index === 0 ? value : Number.isFinite(value) ? Number(value).toFixed(1) : "—"));
      body.append(row);
    }
    table.append(head, body);
    scroll.append(table);
    section.append(scroll);
    return section;
  };
  const renderDhm = (bulletin, localForecast) => {
    const output = $("#agri-dhm-bulletin");
    const status = $("#agri-dhm-status");
    if (!output || !status) return;
    output.replaceChildren();
    const nationalCurrent = bulletin?.available && bulletin.isFresh && !bulletin.stale;
    const locationCurrent = localForecast?.available && localForecast.isFresh && !localForecast.stale;
    status.textContent = locationCurrent ? "Current DHM location forecast" : nationalCurrent ? "Current national bulletin" : "Check issue time";
    status.className = locationCurrent || nationalCurrent ? "status-chip ok" : "status-chip warning";
    if (bulletin?.available) {
      if (bulletin.stale) addText(output, "p", bulletin.warning || "Showing a cached national bulletin.", "muted");
      if (!bulletin.isFresh) addText(output, "p", "The national bulletin is older than 36 hours; do not treat it as current.", "muted");
      if (bulletin.analysis) addText(output, "strong", bulletin.analysis);
      for (const [index, forecast] of (bulletin.forecasts || []).entries()) {
        const item = document.createElement("p");
        item.textContent = `National period ${index + 1}: ${forecast}`;
        output.append(item);
      }
      addText(output, "p", `Issued: ${formatTimestamp(bulletin.issuedAt)} · Updated: ${formatTimestamp(bulletin.updatedAt)} · ${bulletin.scope}.`, "muted");
      const nationalSource = document.createElement("a");
      nationalSource.href = bulletin.source;
      nationalSource.target = "_blank";
      nationalSource.rel = "noopener noreferrer";
      nationalSource.textContent = bulletin.sourceName || "DHM national source";
      output.append(nationalSource);
    } else {
      addText(output, "p", bulletin?.error || "The DHM national bulletin is unavailable; no official warning is inferred.", "muted");
      if (bulletin?.source) {
        const nationalSource = document.createElement("a");
        nationalSource.href = bulletin.source;
        nationalSource.target = "_blank";
        nationalSource.rel = "noopener noreferrer";
        nationalSource.textContent = bulletin.sourceName || "DHM national source";
        output.append(nationalSource);
      }
    }
    addText(output, "h3", "Location-specific DHM forecast");
    if (locationCurrent) {
      addText(output, "p", `${localForecast.place || selected.name} · forecast cycle ${formatTimestamp(localForecast.forecastDate)} · retrieved ${formatTimestamp(localForecast.fetchedAt)}.`);
      output.append(renderWeatherTable("DHM daily forecast", localForecast.forecast || []));
    } else if (localForecast?.available) {
      addText(output, "p", `The location-specific DHM feed is stale and has been excluded from current guidance. Its forecast cycle is ${formatTimestamp(localForecast.forecastDate)}.`, "status-chip warning");
    } else {
      addText(output, "p", localForecast?.error || "No current location-specific DHM forecast is available; see the national bulletin above.", "muted");
    }
    if (localForecast?.source) {
      const locationSource = document.createElement("a");
      locationSource.href = localForecast.source;
      locationSource.target = "_blank";
      locationSource.rel = "noopener noreferrer";
      locationSource.textContent = localForecast.sourceName || "DHM location-forecast source";
      output.append(locationSource);
    }
  };
  const renderRecommendation = (crop, weather) => {
    const result = buildAgricultureRecommendation({ crop, location: selected, weather });
    const output = $("#agri-advice-output");
    if (!output) return;
    output.replaceChildren();
    addText(output, "span", result.status, "status-chip warning");
    addText(output, "h3", `No verified local planting recommendation for ${result.crop}`);
    addText(output, "p", `${result.locationName} · ${result.suitability}`);
    addText(output, "h4", "Recommended crops");
    addText(output, "p", result.recommendedCrops.length
      ? result.recommendedCrops.join(", ")
      : "No crop is ranked for this location because the connected evidence does not establish local suitability.");
    addText(output, "h4", "Planting window");
    addText(output, "p", result.plantingWindow);
    addText(output, "h4", "Weather conditions");
    result.supportingConditions.forEach(item => addText(output, "p", item));
    addText(output, "h4", "Weather-related risks and limits");
    const risks = document.createElement("ul");
    result.weatherRisks.forEach(item => addText(risks, "li", item));
    output.append(risks);
    addText(output, "h4", "Irrigation");
    addText(output, "p", result.irrigation);
    addText(output, "h4", "Soil and altitude");
    result.soilAndAltitude.forEach(item => addText(output, "p", item));
    addText(output, "h4", "Precautions");
    const precautions = document.createElement("ul");
    result.precautions.forEach(item => addText(precautions, "li", item));
    output.append(precautions);
    addText(output, "h4", "Best planting day");
    addText(output, "p", `No suitable day determined. ${result.bestPlantingDayReason}`);
    const links = document.createElement("p");
    for (const [index, source] of [result.source, result.mapSource, result.advisorySource].entries()) {
      if (index) links.append(document.createTextNode(" · "));
      const anchor = document.createElement("a");
      anchor.href = source.url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.textContent = source.title;
      links.append(anchor);
    }
    output.append(links);
    addText(output, "p", `Recommendation checked: ${formatTimestamp(result.generatedAt)} · Weather data retrieved: ${formatTimestamp(result.lastUpdatedAt)}.`, "muted");
    addText(output, "p", "NARC crop-guidance pages do not expose a publication/update date to this integration; follow the linked source for revisions.", "muted");
  };
  const analyze = async () => {
    const analysisId = ++latestAnalysis;
    const status = $("#agri-status");
    if (status) {
      status.textContent = "Loading";
      status.className = "status-chip";
    }
    const weatherStatus = $("#agri-weather-status");
    if (weatherStatus) weatherStatus.textContent = "Loading";
    try {
      const parameters = new URLSearchParams({ latitude: String(selected.latitude), longitude: String(selected.longitude) });
      const data = await requestJson(`/api/agriculture/weather?${parameters}`);
      if (analysisId !== latestAnalysis) return;
      const crop = $("#agri-crop")?.value || "Vegetables";
      renderRecommendation(crop, data);
      renderDhm(data.dhm, data.dhmLocationForecast);
      const weatherOutput = $("#agri-weather-output");
      if (weatherOutput) {
        weatherOutput.replaceChildren();
        if (data.weather?.available) {
          const label = data.weather.stale
            ? `Showing cached model data · ${data.weather.warning || "refresh unavailable"}`
            : `${data.weather.sourceName} · retrieved ${formatTimestamp(data.weather.fetchedAt)} · elevation ${Number.isFinite(data.weather.elevation) ? `${Math.round(data.weather.elevation)} m` : "unavailable"}`;
          addText(weatherOutput, "p", label, data.weather.stale ? "status-chip warning" : "muted");
          const weatherSource = document.createElement("a");
          weatherSource.href = data.weather.source;
          weatherSource.target = "_blank";
          weatherSource.rel = "noopener noreferrer";
          weatherSource.textContent = data.weather.sourceName || "Open-Meteo weather source";
          weatherOutput.append(weatherSource);
          weatherOutput.append(renderWeatherTable("Previous 7 days · model estimates", data.weather.historical || []));
          weatherOutput.append(renderWeatherTable("Next 7 days · forecast", data.weather.forecast || []));
        } else {
          addText(weatherOutput, "p", data.weather?.error || "Weather source unavailable. No values have been filled in or inferred.", "status-chip warning");
          if (data.weather?.source) {
            const weatherSource = document.createElement("a");
            weatherSource.href = data.weather.source;
            weatherSource.target = "_blank";
            weatherSource.rel = "noopener noreferrer";
            weatherSource.textContent = "Open-Meteo source";
            weatherOutput.append(weatherSource);
          }
        }
      }
      if (weatherStatus) {
        weatherStatus.textContent = data.weather?.available ? (data.weather.stale ? "Cached model data" : "Model data available") : "Unavailable";
        weatherStatus.className = data.weather?.available && !data.weather.stale ? "status-chip ok" : "status-chip warning";
      }
      if (status) {
        status.textContent = "Insufficient information";
        status.className = "status-chip warning";
      }
    } catch (error) {
      if (analysisId !== latestAnalysis) return;
      if (status) status.textContent = "Unavailable";
      if (weatherStatus) weatherStatus.textContent = "Unavailable";
      const output = $("#agri-weather-output");
      if (output) {
        output.replaceChildren();
        addText(output, "p", error instanceof Error ? error.message : "Agriculture information could not be loaded.");
      }
      renderDhm(
        { available: false, error: "The weather service could not be reached." },
        { available: false, error: "The location-specific weather service could not be reached." },
      );
      renderRecommendation($("#agri-crop")?.value || "Vegetables", {});
    }
  };
  const choose = location => {
    selectSharedLocation({
      ...location,
      name: [location.name, location.district, location.province].filter(Boolean).join(", "),
    });
  };
  window.addEventListener("brikshya:locationchange", event => {
    selected = event.detail;
    if (locationInput) locationInput.value = selected.municipality || selected.name || `${selected.latitude}, ${selected.longitude}`;
    if ($("#agri-province")) $("#agri-province").value = selected.province || "";
    if ($("#agri-district")) $("#agri-district").value = selected.district || "";
    analyze();
  });
  $("#agri-location-search")?.addEventListener("click", async () => {
    const button = $("#agri-location-search");
    const choices = $("#agri-location-results");
    button.disabled = true;
    matchingLocations = [];
    if (choices) {
      choices.replaceChildren(new Option("Searching Nepal locations…", ""));
      choices.disabled = true;
    }
    try {
      const locationQuery = new URLSearchParams({
        q: locationInput?.value.trim() || "",
        district: $("#agri-district")?.value.trim() || "",
        province: $("#agri-province")?.value || "",
      });
      const result = await requestJson(`/api/agriculture/locations?${locationQuery}`);
      matchingLocations = result.locations || [];
      if (!matchingLocations.length) throw new Error("No matching Nepal location was found. Try a municipality, nearby town, or district.");
      const searchHelp = $("#agri-search-help");
      if (searchHelp) {
        searchHelp.replaceChildren(document.createTextNode(`Location source: ${result.sourceName || "verified Nepal geocoder"} · checked ${formatTimestamp(result.fetchedAt)} · `));
        const source = document.createElement("a");
        source.href = result.source;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        searchHelp.append(source);
        source.textContent = result.sourceName || "Geocoding source";
        if (result.sourceName === "OpenStreetMap Nominatim") {
          searchHelp.append(document.createTextNode(" · "));
          const attribution = document.createElement("a");
          attribution.href = "https://www.openstreetmap.org/copyright";
          attribution.target = "_blank";
          attribution.rel = "noopener noreferrer";
          attribution.textContent = "© OpenStreetMap contributors";
          searchHelp.append(attribution);
        }
      }
      if (choices) {
        choices.replaceChildren();
        matchingLocations.forEach((place, index) => {
          const option = document.createElement("option");
          option.value = String(index);
          option.textContent = [
            place.name,
            place.district,
            place.province,
            Number.isFinite(place.elevation) ? `${Math.round(place.elevation)} m` : "",
          ].filter(Boolean).join(" · ");
          choices.append(option);
        });
        choices.disabled = matchingLocations.length < 2;
        choices.value = "0";
      }
      choose(matchingLocations[0]);
    } catch (error) {
      if (choices) choices.replaceChildren(new Option("No matching location result", ""));
      showToast(error instanceof Error ? error.message : "Location search failed.", "error");
    }
    finally { button.disabled = false; }
  });
  $("#agri-location-results")?.addEventListener("change", event => {
    const location = matchingLocations[Number(event.currentTarget.value)];
    if (location) choose(location);
  });
  $("#agri-current-location")?.addEventListener("click", () => {
    if (!navigator.geolocation) return showToast("Location access is not available in this browser.", "error");
    navigator.geolocation.getCurrentPosition(p => {
      if (!isNepalCoordinate(p.coords.latitude, p.coords.longitude)) return showToast("Your current location is outside Nepal; select a Nepal map location instead.", "error");
      choose({ name: "My current location", latitude: p.coords.latitude, longitude: p.coords.longitude });
    }, () => showToast("Location permission was not granted.", "error"));
  });
  $("#agri-crop")?.addEventListener("change", analyze);
  analyze();
}
// Real-service adapter boundary: replace the sample provider with a call to Open-Meteo
// (using supplied coordinates and an explicit fetch contract) when a trusted feed is configured.
async function fetchWeatherFromOpenMeteo(latitude, longitude) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily: "precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min",
    forecast_days: "7",
    timezone: "auto",
  }).toString();
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Weather service unavailable");
  return response.json();
}

function formatEnergyTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "time not provided";
  return `${new Intl.DateTimeFormat("en-NP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kathmandu",
  }).format(date)} NPT`;
}
function normalizeEnergyText(value) {
  return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function populateEnergySelect(select, values) {
  if (!select) return;
  const selected = select.value;
  const label = select.options[0]?.textContent || "All";
  select.replaceChildren(new Option(label, ""));
  const options = [...new Set(values)].sort((a, b) => a.localeCompare(b));
  options.forEach(value => select.add(new Option(value, value)));
  if (options.includes(selected)) select.value = selected;
}
function noticeScheduleState(notice, now = Date.now()) {
  const start = Date.parse(notice.scheduledStart);
  const end = Date.parse(notice.scheduledEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { key: "unknown", label: "Schedule time unavailable" };
  if (now < start) return { key: "upcoming", label: "Scheduled" };
  if (now <= end) return { key: "ongoing", label: "Scheduled window in progress · supply not verified" };
  return { key: "past", label: "Scheduled window passed · supply not verified" };
}
function appendEnergyMapMarker(latitude, longitude, title, detail) {
  const mapEl = $("#energy-map");
  const map = mapEl?._brikshyaMap;
  if (!map || !window.L || !mapEl._energyMarkers) throw new Error("The interactive map is unavailable.");
  mapEl._energyMarkers.clearLayers();
  const popup = document.createElement("div");
  addText(popup, "strong", title);
  addText(popup, "p", detail);
  window.L.marker([latitude, longitude]).bindPopup(popup).addTo(mapEl._energyMarkers).openPopup();
  map.setView([latitude, longitude], 10);
}
function energyGeocodingQuery(value) {
  const parts = String(value || "").split(",");
  const place = (parts.length > 1 ? parts[parts.length - 1] : parts[0])
    .replace(/\b(distribution|center|centre|provincial|province|division|office)\b/gi, "")
    .trim();
  return `${place || String(value || "").trim()}, Nepal`;
}
async function showApproximateEnergyPlace(place, title) {
  const location = await geocodeNepal(energyGeocodingQuery(place));
  appendEnergyMapMarker(
    location.latitude,
    location.longitude,
    title,
    `Approximate town point from Open-Meteo Geocoding (${location.name}); not a verified NEA building coordinate or outage boundary.`,
  );
  const mapStatus = $("#energy-map-status");
  if (mapStatus) mapStatus.textContent = `Approximate town point shown for ${location.name}; the NEA source does not publish an exact facility coordinate.`;
}
function addEnergyDistrictOptions() {
  ["#energy-notice-district", "#energy-directory-district"].forEach(selector => {
    populateEnergySelect($(selector), NEPAL_DISTRICTS);
  });
}
function renderEnergyNoticeCard(notice) {
  const card = document.createElement("article");
  card.className = "energy-maintenance-card";
  const state = noticeScheduleState(notice);
  card.dataset.state = state.key;
  const heading = document.createElement("div");
  const title = [notice.distributionCenter, notice.feeder].filter(Boolean).join(" · ") || "NEA maintenance notice";
  addText(heading, "h3", title);
  addText(heading, "span", state.label, "status-chip");
  card.append(heading);
  addText(card, "p", `Affected area as listed by NEA: ${notice.affectedArea || "Not specified in the notice."}`);
  addText(card, "p", `Province: ${notice.province || "Not specified"} · Scheduled start: ${notice.scheduledStart ? formatEnergyTimestamp(notice.scheduledStart) : notice.scheduledStartLabel || "Not published"}`);
  addText(card, "p", `Scheduled end (not a restoration estimate): ${notice.scheduledEnd ? formatEnergyTimestamp(notice.scheduledEnd) : notice.scheduledEndLabel || "Not published"}`);
  if (notice.details) addText(card, "p", `NEA notice details: ${notice.details}`);
  if (notice.publishedDate) addText(card, "p", `Published: ${notice.publishedDate}`);
  const actions = document.createElement("div");
  actions.className = "form-actions";
  if (notice.noticeUrl) {
    const link = addText(actions, "a", "View NEA notice ↗", "btn btn-secondary btn-small");
    link.href = notice.noticeUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  if (notice.distributionCenter) {
    const button = addText(actions, "button", "Show approximate centre town");
    button.type = "button";
    button.className = "btn btn-secondary btn-small";
    button.dataset.energyMapPlace = notice.distributionCenter;
  }
  if (actions.childElementCount) card.append(actions);
  return card;
}
function renderEnergyMaintenance(data) {
  const list = $("#energy-maintenance-list");
  const meta = $("#energy-maintenance-meta");
  const state = $("#energy-maintenance-state");
  if (!list || !meta || !state) return;
  const district = normalizeEnergyText($("#energy-notice-district")?.value);
  const province = $("#energy-notice-province")?.value || "";
  const notices = [...(data.notices || [])].filter(notice => {
    const matchesDistrict = !district || normalizeEnergyText([
      notice.province, notice.distributionCenter, notice.feeder, notice.affectedArea,
    ].join(" ")).includes(district);
    return matchesDistrict && (!province || notice.province === province);
  }).sort((a, b) => {
    const stateOrder = { ongoing: 0, upcoming: 1, unknown: 2, past: 3 };
    const aState = stateOrder[noticeScheduleState(a).key];
    const bState = stateOrder[noticeScheduleState(b).key];
    return aState - bState || (Date.parse(a.scheduledStart) || 0) - (Date.parse(b.scheduledStart) || 0);
  });
  meta.textContent = `Official NEA page last fetched ${formatEnergyTimestamp(data.fetchedAt)}. This list contains scheduled maintenance notices only.${data.stale ? ` ${data.warning || "Showing a cached response."}` : ""}`;
  state.textContent = notices.length ? `${notices.length} notice${notices.length === 1 ? "" : "s"}` : "No matching notices";
  list.replaceChildren();
  if (!notices.length) {
    const message = data.notices?.length
      ? "No published schedule row matches these filters. This does not confirm that electricity is available or that there is no unplanned fault."
      : "The NEA page returned no scheduled maintenance rows. This is not confirmation of supply availability or an absence of unplanned outages.";
    addText(list, "div", message, "empty-state");
    return;
  }
  notices.forEach(notice => list.append(renderEnergyNoticeCard(notice)));
}
function renderEnergyOfficeCard(office) {
  const card = document.createElement("article");
  card.className = "energy-office-card";
  addText(card, "h3", office.officeName);
  addText(card, "p", office.province || "Province not stated");
  if (office.phone) {
    const phone = addText(card, "a", `Public NEA contact: ${office.phone}`);
    phone.href = `tel:${office.phone.replace(/[^\d+]/g, "")}`;
  } else addText(card, "p", "A phone number was not listed in this NEA row.");
  if (office.email) {
    const email = addText(card, "a", office.email);
    email.href = `mailto:${office.email}`;
  }
  addText(card, "p", "Street address and district are not published in this directory listing.");
  const mapButton = addText(card, "button", "Show approximate town on map");
  mapButton.type = "button";
  mapButton.className = "btn btn-secondary btn-small";
  mapButton.dataset.energyMapPlace = office.officeName;
  return card;
}
function renderEnergyOfficeDirectory(data) {
  const list = $("#energy-office-list");
  const meta = $("#energy-directory-meta");
  if (!list || !meta) return;
  const district = normalizeEnergyText($("#energy-directory-district")?.value);
  const province = $("#energy-directory-province")?.value || "";
  const search = normalizeEnergyText($("#energy-office-search")?.value);
  const offices = [...(data.offices || [])].filter(office => {
    const contents = normalizeEnergyText([
      office.officeName, office.province, office.district,
    ].join(" "));
    return (!district || contents.includes(district))
      && (!province || office.province === province)
      && (!search || contents.includes(search));
  }).sort((a, b) => a.officeName.localeCompare(b.officeName));
  meta.textContent = `${offices.length} matching NEA directory entr${offices.length === 1 ? "y" : "ies"} of ${data.offices.length} · checked ${formatEnergyTimestamp(data.checkedAt)}.${data.partial ? ` Some official pages could not be loaded (${data.unavailablePages?.length || 0}); results may be incomplete.` : ""}${data.stale ? ` ${data.warning || "Showing a cached response."}` : ""}`;
  list.replaceChildren();
  if (!offices.length) {
    const message = district
      ? "No exact district-name match was found. NEA does not publish a district field for these centres; try a province or office-name search."
      : "No office matches these filters.";
    addText(list, "div", message, "empty-state");
    return;
  }
  offices.slice(0, energyOfficeVisibleCount).forEach(office => list.append(renderEnergyOfficeCard(office)));
  if (offices.length > energyOfficeVisibleCount) {
    const showMore = addText(list, "button", `Show ${Math.min(15, offices.length - energyOfficeVisibleCount)} more service centres`);
    showMore.type = "button";
    showMore.className = "btn btn-secondary";
    showMore.dataset.energyOfficeMore = "true";
  }
}
function renderEnergyComplaintList(reports) {
  const list = $("#energy-complaint-list");
  if (!list) return;
  const complaints = reports.filter(report => ELECTRICITY_REPORT_TYPES.has(report.type))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  list.replaceChildren();
  if (!complaints.length) {
    addText(list, "div", "No electricity reports are visible to this account yet.", "empty-state");
    return;
  }
  complaints.forEach(report => {
    const card = document.createElement("article");
    card.className = "report-card";
    addText(card, "span", "⚡", "report-mark").setAttribute("aria-hidden", "true");
    const body = document.createElement("div");
    addText(body, "h3", report.location || "Electricity report");
    addText(body, "p", `${report.type} · ${report.status} · submitted ${relativeTime(report.createdAt)}`, "report-meta");
    addText(body, "p", report.description || "");
    const latestUpdate = report.updates?.[0];
    if (latestUpdate) addText(body, "p", `Last status update: ${latestUpdate.status} · ${relativeTime(latestUpdate.createdAt)}`, "report-meta");
    card.append(body);
    list.append(card);
  });
}
async function initEnergyComplaints() {
  const form = $("#energy-complaint-form");
  const access = $("#energy-complaint-access");
  const status = $("#energy-complaint-status");
  const submit = form?.querySelector('[type="submit"]');
  if (!form || !access || !status) return;
  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.dataset.kind = kind;
  };
  let user;
  try {
    ({ user } = await apiRequest("/api/auth/me"));
  } catch (error) {
    form.hidden = true;
    access.textContent = `Account service unavailable: ${error.message}`;
    setStatus("The electricity report queue could not be checked.");
    return;
  }
  const canSubmit = user?.role === "citizen" && user.accountStatus === "Approved";
  const canView = ["citizen", "social_worker", "admin"].includes(user?.role) && user.accountStatus === "Approved";
  const refreshComplaints = async () => {
    const { reports } = await apiRequest("/api/reports");
    renderEnergyComplaintList(reports);
  };
  form.hidden = !canSubmit;
  if (canSubmit) access.textContent = "Signed-in citizen reports are saved to the shared Brikshya OS queue; this form does not contact NEA.";
  else if (canView) access.textContent = "This role can view electricity reports allowed by the shared report workflow, but cannot submit a citizen report.";
  else {
    access.replaceChildren(document.createTextNode("Sign in as an approved citizen to submit and track a report. "));
    const login = addText(access, "a", "Sign in");
    login.href = "/login.html";
  }
  if (canView) {
    try {
      await refreshComplaints();
    } catch (error) {
      $("#energy-complaint-list").replaceChildren();
      addText($("#energy-complaint-list"), "div", `Reports could not be loaded: ${error.message}`, "empty-state");
    }
  } else {
    $("#energy-complaint-list").replaceChildren();
    addText($("#energy-complaint-list"), "div", "Sign in to view electricity reports available to your account.", "empty-state");
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!canSubmit) return setStatus("An approved citizen account is required to submit an electricity report.", "error");
    if (submit) submit.disabled = true;
    setStatus("");
    try {
      const formData = new FormData(form);
      const report = createReportRecord({
        type: formData.get("type"),
        location: formData.get("location"),
        description: formData.get("description"),
      });
      await apiRequest("/api/reports", { method: "POST", body: JSON.stringify(report) });
      form.reset();
      setStatus("Electricity report submitted to the shared Brikshya OS queue. NEA was not contacted.", "success");
      await refreshComplaints();
      await refreshServerReports();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The electricity report could not be saved.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  if (canView) {
    window.setInterval(() => refreshComplaints().catch(error => {
      setStatus(`Report history could not be refreshed: ${error.message}`, "error");
    }), 30000);
  }
}
async function initEnergyHub() {
  const maintenanceList = $("#energy-maintenance-list");
  if (!maintenanceList) return;
  addEnergyDistrictOptions();
  const refresh = async () => {
    const [maintenanceResult, officeResult] = await Promise.allSettled([
      apiRequest("/api/energy/nea/maintenance"),
      apiRequest("/api/energy/nea/offices"),
    ]);
    if (maintenanceResult.status === "fulfilled") {
      const data = maintenanceResult.value;
      energyMaintenanceData = data;
      populateEnergySelect($("#energy-notice-province"), data.notices.map(notice => notice.province).filter(Boolean));
      renderEnergyMaintenance(data);
    } else {
      $("#energy-maintenance-list").replaceChildren();
      $("#energy-maintenance-state").textContent = "Unavailable";
      $("#energy-maintenance-meta").textContent = `${maintenanceResult.reason.message} Check the official NEA source linked on this page.`;
      addText($("#energy-maintenance-list"), "div", "No verified maintenance data is available right now; no outage or restoration status is inferred.", "empty-state");
    }
    if (officeResult.status === "fulfilled") {
      const data = officeResult.value;
      energyOfficeData = data;
      populateEnergySelect($("#energy-directory-province"), data.offices.map(office => office.province).filter(Boolean));
      renderEnergyOfficeDirectory(data);
    } else {
      $("#energy-office-list").replaceChildren();
      $("#energy-directory-meta").textContent = `${officeResult.reason.message} Check the official NEA directory linked on this page.`;
      addText($("#energy-office-list"), "div", "No verified service-centre contacts are available right now.", "empty-state");
    }
  };
  $("#energy-notice-district")?.addEventListener("change", () => {
    if (energyMaintenanceData) renderEnergyMaintenance(energyMaintenanceData);
  });
  $("#energy-notice-province")?.addEventListener("change", () => {
    if (energyMaintenanceData) renderEnergyMaintenance(energyMaintenanceData);
  });
  $("#energy-directory-district")?.addEventListener("change", () => {
    energyOfficeVisibleCount = 15;
    if (energyOfficeData) renderEnergyOfficeDirectory(energyOfficeData);
    const district = $("#energy-directory-district").value;
    if (district) showApproximateEnergyPlace(district, `Approximate map search: ${district}`).catch(error => {
      $("#energy-map-status").textContent = `Could not locate this district on the map: ${error.message}`;
    });
  });
  $("#energy-directory-province")?.addEventListener("change", () => {
    energyOfficeVisibleCount = 15;
    if (energyOfficeData) renderEnergyOfficeDirectory(energyOfficeData);
  });
  $("#energy-office-search")?.addEventListener("input", () => {
    energyOfficeVisibleCount = 15;
    if (energyOfficeData) renderEnergyOfficeDirectory(energyOfficeData);
  });
  $("#energy-office-list")?.addEventListener("click", event => {
    if (!event.target.closest("[data-energy-office-more]")) return;
    energyOfficeVisibleCount += 15;
    if (energyOfficeData) renderEnergyOfficeDirectory(energyOfficeData);
  });
  ["#energy-maintenance-list", "#energy-office-list"].forEach(selector => {
    $(selector)?.addEventListener("click", async event => {
      const button = event.target.closest("[data-energy-map-place]");
      if (!button) return;
      button.disabled = true;
      try {
        await showApproximateEnergyPlace(button.dataset.energyMapPlace, "Approximate NEA service-centre town");
      } catch (error) {
        $("#energy-map-status").textContent = `Could not locate that town: ${error.message}`;
      } finally {
        button.disabled = false;
      }
    });
  });
  const complaintLoad = initEnergyComplaints();
  await refresh();
  await complaintLoad;
  $("#energy-refresh-official")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    const originalLabel = button.textContent;
    button.textContent = "Refreshing…";
    try {
      await refresh();
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  });
  window.setInterval(refresh, 5 * 60 * 1000);
}
function initEnergyApplianceEstimator() {
  const rows = $("#energy-appliance-rows");
  const addButton = $("#energy-add-appliance");
  const errorOutput = $("#energy-appliance-error");
  if (!rows || !addButton || !errorOutput) return;
  let monthlyEstimate = 0;
  const numberFormat = value => new Intl.NumberFormat(getLanguage() === "ne" ? "ne-NP" : "en", { maximumFractionDigits: 2 }).format(value);
  const update = () => {
    try {
      const appliances = [...rows.querySelectorAll(".energy-appliance-row")].map(row => ({
        name: row.querySelector('[data-energy-field="name"]').value,
        watts: row.querySelector('[data-energy-field="watts"]').value,
        quantity: Number(row.querySelector('[data-energy-field="quantity"]').value),
        hoursPerDay: row.querySelector('[data-energy-field="hours"]').value,
      }));
      const estimate = calculateApplianceUsage(appliances);
      if (estimate.monthlyKwh > 100000) throw new Error("Combined monthly estimate must be 100,000 kWh or less.");
      monthlyEstimate = estimate.monthlyKwh;
      $("#energy-daily-use").textContent = `${numberFormat(estimate.dailyKwh)} kWh`;
      $("#energy-weekly-use").textContent = `${numberFormat(estimate.weeklyKwh)} kWh`;
      $("#energy-monthly-use").textContent = `${numberFormat(estimate.monthlyKwh)} kWh`;
      errorOutput.textContent = "";
      const breakdown = $("#energy-appliance-breakdown");
      breakdown.replaceChildren();
      if (!estimate.appliances.length) addText(breakdown, "div", "Add appliances to see their estimated consumption.", "empty-state");
      estimate.appliances.forEach(item => {
        const card = document.createElement("article");
        card.className = "energy-office-card";
        addText(card, "h3", item.name);
        addText(card, "p", `${item.watts} W × ${item.quantity} × ${item.hoursPerDay} hours/day`);
        addText(card, "p", `${numberFormat(item.dailyKwh)} kWh/day · ${numberFormat(item.weeklyKwh)} kWh/week · ${numberFormat(item.monthlyKwh)} kWh/30 days`);
        breakdown.append(card);
      });
      addButton.disabled = rows.childElementCount >= 30;
    } catch (error) {
      monthlyEstimate = 0;
      $("#energy-daily-use").textContent = "—";
      $("#energy-weekly-use").textContent = "—";
      $("#energy-monthly-use").textContent = "—";
      errorOutput.textContent = error.message;
    }
  };
  const addApplianceRow = () => {
    const index = rows.childElementCount + 1;
    const row = document.createElement("div");
    row.className = "energy-appliance-row";
    const fields = [
      { key: "name", label: "Appliance", type: "text", placeholder: "e.g. LED lamp", value: "" },
      { key: "watts", label: "Rated watts", type: "number", min: "0", max: "100000", step: "1", placeholder: "0", value: "" },
      { key: "quantity", label: "Quantity", type: "number", min: "1", max: "1000", step: "1", placeholder: "1", value: "1" },
      { key: "hours", label: "Hours / day", type: "number", min: "0", max: "24", step: "0.25", placeholder: "0", value: "0" },
    ];
    fields.forEach(field => {
      const label = document.createElement("label");
      label.append(document.createTextNode(field.label));
      const input = document.createElement("input");
      input.type = field.type;
      input.placeholder = field.placeholder;
      input.value = field.value;
      input.dataset.energyField = field.key;
      input.autocomplete = "off";
      if (field.min !== undefined) input.min = field.min;
      if (field.max !== undefined) input.max = field.max;
      if (field.step !== undefined) input.step = field.step;
      if (field.key === "name") input.maxLength = 60;
      input.addEventListener("input", update);
      label.append(input);
      row.append(label);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary btn-small";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove appliance ${index}`);
    remove.addEventListener("click", () => {
      row.remove();
      update();
    });
    row.append(remove);
    rows.append(row);
    update();
  };
  addButton.addEventListener("click", addApplianceRow);
  $("#energy-use-estimate")?.addEventListener("click", () => {
    const input = $("#monthly-kwh");
    if (!input) return;
    input.value = String(monthlyEstimate);
    updateEnergyCalculator();
    input.scrollIntoView({ behavior: "smooth", block: "center" });
    input.focus({ preventScroll: true });
  });
  addApplianceRow();
}

function updateEnergyCalculator() {
  const output = $("#energy-savings");
  if (!output) return;
  if (!domesticTariffs) {
    output.textContent = "Loading NEA tariff schedule…";
    return;
  }
  try {
    const usage = Number($("#monthly-kwh")?.value ?? 0);
    if (usage > 100000) throw new Error("Monthly use must not exceed 100,000 kWh for this household estimate.");
    const percent = Number($("#saving-percent")?.value ?? 0);
    const category = $("#energy-category")?.value || "5A";
    const tariff = domesticTariffs.categories[category];
    if (!tariff) throw new Error("The selected NEA connection category is unavailable.");
    const result = calculateNeaDomesticBill(usage, tariff);
    const projectedUsage = usage * (1 - percent / 100);
    const projected = calculateNeaDomesticBill(projectedUsage, tariff);
    const language = getLanguage();
    const format = value => new Intl.NumberFormat(language === "ne" ? "ne-NP" : "en", { style: "currency", currency: "NPR", maximumFractionDigits: 2 }).format(value);
    output.textContent = format(Math.max(0, result.totalCharge - projected.totalCharge));
    const before = $("#energy-before"); if (before) before.textContent = format(result.totalCharge);
    const after = $("#energy-after"); if (after) after.textContent = format(projected.totalCharge);
    const saved = $("#saved-kwh"); if (saved) saved.textContent = `${Math.round((usage - projectedUsage) * 100) / 100} kWh`;
    const breakdown = $("#energy-breakdown");
    if (breakdown) breakdown.textContent = `${result.breakdown.map(item => `${item.units} kWh at NPR ${item.rate}/kWh = NPR ${item.cost}`).join(" · ") || "No energy charge"} · Monthly service charge: NPR ${result.serviceCharge}`;
    setChartData("energy-module-chart", ["Estimated before", "Estimated after"], "NPR · tariff estimate", [result.totalCharge, projected.totalCharge]);
  } catch (error) { output.textContent = error.message; }
}
async function initEnergyCalculator() {
  ["#monthly-kwh", "#energy-category", "#saving-percent"].forEach(selector => $(selector)?.addEventListener("input", updateEnergyCalculator));
  $("#saving-percent")?.addEventListener("input", event => {
    const output = $("#saving-label");
    if (output) output.value = `${event.target.value}%`;
  });
  try {
    const response = await fetch("/assets/nea-domestic-tariff.json", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Tariff schedule request failed (${response.status}).`);
    domesticTariffs = await response.json();
    if (!domesticTariffs?.categories || !domesticTariffs?.source?.documentUrl) {
      throw new Error("The tariff schedule is missing required data.");
    }
    const sourceDetails = $("#energy-tariff-meta");
    if (sourceDetails) {
      const effectiveDate = domesticTariffs.source.effectiveDate || "not stated in the NEA PDF";
      sourceDetails.textContent = `Tariff effective date: ${effectiveDate}. PDF metadata: created ${domesticTariffs.source.documentCreatedOn}; source file last modified ${domesticTariffs.source.documentLastModified}. ${domesticTariffs.source.note}`;
    }
  } catch (error) {
    const output = $("#energy-savings");
    if (output) output.textContent = `Tariff data unavailable: ${error.message}`;
    return;
  }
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

async function refreshServerReports() {
  if (reportRefreshPromise) return reportRefreshPromise;
  const pending = (async () => {
    try {
      const session = await apiRequest("/api/auth/me");
      if (!session.user) {
        serverReports = [];
        refreshReportViews();
        return;
      }
      const payload = await apiRequest("/api/reports");
      serverReports = Array.isArray(payload.reports) ? payload.reports : [];
      reportRefreshWarningShown = false;
      refreshReportViews();
      window.dispatchEvent(new Event("brikshya:reportschange"));
    } catch (error) {
      if (!reportRefreshWarningShown) {
        console.error("Could not refresh reports from the account service.", error);
        reportRefreshWarningShown = true;
      }
    }
  })();
  reportRefreshPromise = pending;
  try { await pending; } finally {
    if (reportRefreshPromise === pending) reportRefreshPromise = null;
  }
}

function setFormMessage(element, message, kind = "error") {
  if (!element) return;
  element.textContent = message;
  element.dataset.kind = kind;
}

function initPasswordToggles() {
  $$("[data-toggle-password]").forEach(button => button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.togglePassword);
    if (!input) return;
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    button.textContent = reveal ? "Hide" : "Show";
    button.setAttribute("aria-label", `${reveal ? "Hide" : "Show"} password`);
    button.setAttribute("aria-pressed", String(reveal));
  }));
}

function setRegistrationRole(role) {
  const social = role === "social_worker";
  const fields = $("#social-fields");
  if (fields) fields.hidden = !social;
  for (const id of ["register-citizenship", "register-document", "register-reason", "register-policy"]) {
    const field = $(`#${id}`);
    if (field) field.required = social;
  }
  const submit = $("#register-form [type=submit]");
  if (submit) submit.textContent = social ? "Submit social worker application" : "Create citizen account";
}

function renderDemoAccounts() {
  const section = $("#demo-accounts");
  const list = $("#demo-account-list");
  if (!section || !list) return;
  apiRequest("/api/config").then(config => {
    if (!config.development || !Array.isArray(config.demoAccounts) || !config.demoAccounts.length) return;
    list.replaceChildren();
    for (const account of config.demoAccounts) {
      const card = document.createElement("article");
      card.className = "demo-account";
      addText(card, "strong", account.role.replace("_", " "));
      addText(card, "code", `${account.email} · ${account.password}`);
      const button = addText(card, "button", "Use account", "btn btn-secondary btn-small");
      button.type = "button";
      button.addEventListener("click", () => {
        $("#login-email").value = account.email;
        $("#login-password").value = account.password;
        $("#login-password").focus();
      });
      list.append(card);
    }
    section.hidden = false;
  }).catch(error => console.error("Development account information is unavailable.", error));
}

function initAccounts() {
  const login = $("#login-form");
  const register = $("#register-form");
  initPasswordToggles();
  if (login) {
    renderDemoAccounts();
    login.addEventListener("submit", async event => {
      event.preventDefault();
      const message = $("#login-error");
      setFormMessage(message, "");
      if (!login.reportValidity()) return;
      const button = $("[type=submit]", login);
      if (button) button.disabled = true;
      try {
        const data = new FormData(login);
        const { user } = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
        });
        window.location.assign(dashboardPath(user?.role));
      } catch (error) {
        setFormMessage(message, error.message);
      } finally {
        if (button) button.disabled = false;
      }
    });
  }
  if (register) {
    setRegistrationRole($("#register-role")?.value || "citizen");
    $("#register-role")?.addEventListener("change", event => setRegistrationRole(event.target.value));
    register.addEventListener("submit", async event => {
      event.preventDefault();
      const message = $("#register-error");
      setFormMessage(message, "");
      if (!register.reportValidity()) return;
      const button = $("[type=submit]", register);
      if (button) button.disabled = true;
      try {
        const data = new FormData(register);
        const role = String(data.get("role"));
        let citizenshipDocument = null;
        if (role === "social_worker") {
          const file = $("#register-document")?.files?.[0];
          if (!file) throw new Error("Upload a citizenship document to submit a social worker application.");
          if (file.size > 2 * 1024 * 1024) throw new Error("The citizenship document must be no larger than 2 MB.");
          if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) throw new Error("Upload a JPEG, PNG, or PDF citizenship document.");
          citizenshipDocument = await readAsDataURL(file);
        }
        await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            fullName: data.get("fullName"), email: data.get("email"), password: data.get("password"), role,
            phone: data.get("phone"), address: data.get("address"),
            citizenshipId: data.get("citizenshipId"), citizenshipDocument,
            reason: data.get("reason"), policyAccepted: data.get("policyAccepted") === "on",
          }),
        });
        register.reset();
        setRegistrationRole("citizen");
        setFormMessage(message, role === "social_worker"
          ? "Application submitted. Sign-in is available after administrator verification."
          : "Account created. You can now sign in.", "success");
      } catch (error) {
        setFormMessage(message, error.message);
      } finally {
        if (button) button.disabled = false;
      }
    });
  }
  const signOut = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
      window.location.assign("/");
    } catch (error) { showToast(`Sign out failed: ${error.message}`, "error"); }
  };
  $("#logout-button")?.addEventListener("click", signOut);
  $("#sidebar-logout-button")?.addEventListener("click", signOut);
  if ($("#account-status")) refreshAccount();
  else if ($("#appSidebar")) refreshSidebarProfile();
}

function createRoleSection(container, title, description = "") {
  const section = document.createElement("section");
  section.className = "role-dashboard-section";
  addText(section, "h3", title);
  if (description) addText(section, "p", description, "field-help");
  const content = document.createElement("div");
  content.className = "reports-list";
  section.append(content);
  container.append(section);
  return content;
}

function renderRoleMetrics(container, metrics) {
  const grid = document.createElement("div");
  grid.className = "role-dashboard-grid";
  for (const [label, value] of metrics) {
    const card = document.createElement("article");
    card.className = "metric-card";
    addText(card, "span", label, "metric-label");
    addText(card, "strong", String(value));
    grid.append(card);
  }
  container.append(grid);
}

function createRoleReportCard(report, includePhoto = true) {
  const card = document.createElement("article");
  card.className = "role-report-card";
  const heading = document.createElement("div");
  heading.className = "role-report-heading";
  const title = document.createElement("div");
  addText(title, "h4", `${report.type} · ${report.location}`);
  addText(title, "p", `Submitted ${relativeTime(report.createdAt)}${report.priority ? ` · ${report.priority} priority` : ""}`, "report-meta");
  heading.append(title);
  addText(heading, "span", report.status, `status-chip ${report.status === "Resolved" ? "ok" : ""}`);
  card.append(heading);
  addText(card, "p", report.description, "role-report-body");
  if (report.latitude != null && report.longitude != null) addText(card, "p", `Location pin: ${Number(report.latitude).toFixed(4)}, ${Number(report.longitude).toFixed(4)}`, "report-meta");
  if (includePhoto && report.photo) {
    const image = document.createElement("img");
    image.className = "role-report-photo";
    image.src = report.photo;
    image.alt = `Uploaded photo for report at ${report.location}`;
    card.append(image);
  }
  if (Array.isArray(report.updates) && report.updates.length) {
    const updates = document.createElement("ul");
    updates.className = "objective-checks";
    for (const update of report.updates.slice(0, 4)) {
      addText(updates, "li", `${update.status} · ${update.updaterName || "Report manager"} · ${new Date(update.createdAt).toLocaleString()}${update.notes ? ` — ${update.notes}` : ""}`);
    }
    card.append(updates);
  }
  return card;
}

function renderWorkerControls(card, report, onSaved) {
  const controls = document.createElement("form");
  controls.className = "role-report-controls";
  const nextStatus = {
    Submitted: ["Under Review"],
    "Under Review": ["In Progress"],
    Verified: ["In Progress"],
    Assigned: ["In Progress"],
    "In Progress": ["Resolved"],
    "Referred to Government": ["In Progress", "Resolved"],
    Resolved: [],
    Rejected: [],
  }[report.status] || [];
  if (!nextStatus.length) return;
  const statusLabel = document.createElement("label");
  statusLabel.append(document.createTextNode("Update status"));
  const status = document.createElement("select");
  for (const value of nextStatus) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    status.append(option);
  }
  statusLabel.append(status);
  const noteLabel = document.createElement("label");
  noteLabel.append(document.createTextNode("Progress note"));
  const notes = document.createElement("textarea");
  notes.maxLength = 2000;
  notes.placeholder = "Optional update visible to the citizen and administrator";
  noteLabel.append(notes);
  const submit = addText(controls, "button", "Save report update", "btn btn-primary btn-small");
  submit.type = "submit";
  controls.append(statusLabel, noteLabel);
  controls.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await apiRequest(`/api/reports/${encodeURIComponent(report.id)}`, {
        method: "PATCH", body: JSON.stringify({ status: status.value, notes: notes.value }),
      });
      showToast("Report status and progress were saved.");
      await onSaved();
    } catch (error) {
      showToast(`Report update failed: ${error.message}`, "error");
    } finally { submit.disabled = false; }
  });
  card.append(controls);
}

function renderAdminReportControls(card, report, workers, onSaved) {
  const form = document.createElement("form");
  form.className = "role-report-controls";
  const addSelect = (labelText, values, selected) => {
    const label = document.createElement("label");
    label.append(document.createTextNode(labelText));
    const select = document.createElement("select");
    for (const [value, text] of values) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      option.selected = value === selected;
      select.append(option);
    }
    label.append(select);
    form.append(label);
    return select;
  };
  const status = addSelect("Report status", ["Submitted", "Under Review", "Verified", "Assigned", "In Progress", "Referred to Government", "Resolved", "Rejected"].map(value => [value, value]), report.status);
  const priority = addSelect("Priority", ["Low", "Normal", "High", "Urgent"].map(value => [value, value]), report.priority || "Normal");
  const workerOptions = [["", "Unassigned"], ...workers.map(worker => [worker.id, worker.fullName])];
  const assigned = addSelect("Assigned social worker", workerOptions, report.assignedWorkerId || "");
  const notesLabel = document.createElement("label");
  notesLabel.append(document.createTextNode("Progress note"));
  const notes = document.createElement("textarea");
  notes.maxLength = 2000;
  notes.placeholder = "Optional report activity note";
  notesLabel.append(notes);
  form.append(notesLabel);
  const submit = addText(form, "button", "Save management changes", "btn btn-primary btn-small");
  submit.type = "submit";
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await apiRequest(`/api/reports/${encodeURIComponent(report.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: status.value, priority: priority.value, assignedWorkerId: assigned.value || null, notes: notes.value }),
      });
      showToast("Report management changes were saved.");
      await onSaved();
    } catch (error) {
      showToast(`Report update failed: ${error.message}`, "error");
    } finally { submit.disabled = false; }
  });
  card.append(form);
}

async function renderCitizenDashboard(container, user) {
  const contributions = await apiRequest("/api/contributions");
  const reports = serverReports.filter(report => report.citizenId === user.id);
  renderRoleMetrics(container, [
    ["My reports", reports.length],
    ["Open reports", reports.filter(report => !["Resolved", "Rejected"].includes(report.status)).length],
    ["Verified points", contributions.points],
  ]);
  const list = createRoleSection(container, "My Reports", "Track report status and administrator or worker progress notes.");
  if (!reports.length) addText(list, "div", "You have not submitted a report yet.", "empty-state");
  for (const report of [...reports].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))) list.append(createRoleReportCard(report, false));
  const actions = document.createElement("div");
  actions.className = "form-actions";
  const link = addText(actions, "a", "Submit a report", "btn btn-primary btn-small");
  link.href = "/reports.html";
  const community = addText(actions, "a", "Contribution leaderboard", "btn btn-secondary btn-small");
  community.href = "/modules/community-hub.html";
  container.append(actions);
}

async function renderWorkerDashboard(container, user, reload) {
  const { reports } = await apiRequest("/api/reports");
  const incoming = reports.filter(report => !report.assignedWorkerId && !["Resolved", "Rejected"].includes(report.status));
  const assigned = reports.filter(report => report.assignedWorkerId === user.id);
  renderRoleMetrics(container, [
    ["Incoming reports", incoming.length],
    ["Assigned to me", assigned.length],
    ["In progress", assigned.filter(report => report.status === "In Progress").length],
    ["Resolved", assigned.filter(report => report.status === "Resolved").length],
  ]);
  const incomingList = createRoleSection(container, "Incoming Reports", "The shared queue is visible to approved social workers. An administrator assigns reports before they can be updated.");
  if (!incoming.length) addText(incomingList, "div", "No unassigned reports are waiting.", "empty-state");
  for (const report of incoming) incomingList.append(createRoleReportCard(report));
  const assignedList = createRoleSection(container, "Assigned Reports", "Add progress notes and advance your assigned work.");
  if (!assigned.length) addText(assignedList, "div", "No reports are assigned to your account.", "empty-state");
  for (const report of assigned) {
    const card = createRoleReportCard(report);
    renderWorkerControls(card, report, reload);
    assignedList.append(card);
  }
}

async function renderGovernmentDashboard(container) {
  const { referrals } = await apiRequest("/api/government/referrals");
  renderRoleMetrics(container, [
    ["Active referrals", referrals.filter(item => !["Resolved (Demo)", "Closed (Demo)"].includes(item.status)).length],
    ["Action planned", referrals.filter(item => item.status === "Action Planned (Demo)").length],
    ["Resolved (demo)", referrals.filter(item => item.status === "Resolved (Demo)").length],
  ]);
  const list = createRoleSection(container, "Government Demo Referrals", "Demonstration records only; no official government system is connected.");
  if (!referrals.length) addText(list, "div", "No demo referrals are waiting for review.", "empty-state");
  for (const referral of referrals.slice(0, 10)) {
    const card = document.createElement("article");
    card.className = "role-report-card";
    addText(card, "strong", `${referral.referralId} · ${referral.status}`);
    addText(card, "p", `${referral.authority} · ${referral.category} · ${referral.location}`, "report-meta");
    addText(card, "p", `Updated ${relativeTime(referral.lastUpdatedAt)}`, "report-meta");
    list.append(card);
  }
  const link = addText(container, "a", "Open Government Coordination (Demo)", "btn btn-primary btn-small");
  link.href = "/government-coordination.html";
}

async function renderAdminContributionManagement(container, reload) {
  const [contributionPayload, rulePayload] = await Promise.all([
    apiRequest("/api/admin/contributions"),
    apiRequest("/api/admin/point-rules"),
  ]);
  const section = createRoleSection(container, "Contribution & points management", "Review community activities, configure award values, and record auditable point changes.");
  const rulesForm = document.createElement("form");
  rulesForm.className = "role-inline-form";
  for (const rule of rulePayload.rules) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = addText(field, "label", `${rule.activityType} points`);
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "1000";
    input.step = "1";
    input.required = true;
    input.value = String(rule.points);
    input.dataset.activityType = rule.activityType;
    label.append(input);
    rulesForm.append(field);
  }
  const saveRules = addText(rulesForm, "button", "Save point rules", "btn btn-secondary btn-small");
  saveRules.type = "submit";
  rulesForm.addEventListener("submit", async event => {
    event.preventDefault();
    saveRules.disabled = true;
    try {
      const rules = $$("input[data-activity-type]", rulesForm).map(input => ({
        activityType: input.dataset.activityType,
        points: Number(input.value),
      }));
      await apiRequest("/api/admin/point-rules", { method: "PATCH", body: JSON.stringify({ rules }) });
      showToast("Contribution point rules saved.");
      await reload();
    } catch (error) {
      showToast(`Point rules were not saved: ${error.message}`, "error");
      saveRules.disabled = false;
    }
  });
  section.append(rulesForm);

  const activityList = document.createElement("div");
  activityList.className = "reports-list";
  const activities = contributionPayload.contributions.filter(item => !item.reportId);
  if (!activities.length) addText(activityList, "div", "No community activities have been submitted.", "empty-state");
  for (const contribution of activities) {
    const card = document.createElement("article");
    card.className = "role-report-card";
    addText(card, "strong", `${contribution.activityType} · ${contribution.userName}`);
    addText(card, "p", `${contribution.verificationStatus} · ${contribution.points} points · ${relativeTime(contribution.createdAt)}`, "report-meta");
    addText(card, "p", contribution.description, "role-report-body");
    const evidence = addText(card, "button", "Load evidence photo", "btn btn-secondary btn-small");
    evidence.type = "button";
    evidence.addEventListener("click", async () => {
      evidence.disabled = true;
      try {
        const { proof } = await apiRequest(`/api/admin/contributions/${encodeURIComponent(contribution.id)}/proof`);
        if (!proof) {
          evidence.textContent = "No evidence attached";
          return;
        }
        const link = addText(card, "a", "Open evidence photo", "text-link");
        link.href = proof;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        evidence.hidden = true;
      } catch (error) {
        showToast(`Evidence could not be loaded: ${error.message}`, "error");
        evidence.disabled = false;
      }
    });

    const reviewForm = document.createElement("form");
    reviewForm.className = "role-inline-form";
    const statusField = document.createElement("div");
    statusField.className = "form-field";
    const statusLabel = addText(statusField, "label", "Review decision");
    const statusSelect = document.createElement("select");
    for (const value of ["Pending", "Approved", "Rejected"]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      option.selected = value === contribution.verificationStatus;
      statusSelect.append(option);
    }
    statusLabel.append(statusSelect);
    const reviewButton = addText(reviewForm, "button", "Save review", "btn btn-primary btn-small");
    reviewButton.type = "submit";
    reviewForm.append(statusField);
    reviewForm.addEventListener("submit", async event => {
      event.preventDefault();
      reviewButton.disabled = true;
      try {
        await apiRequest(`/api/admin/contributions/${encodeURIComponent(contribution.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ verificationStatus: statusSelect.value }),
        });
        showToast("Contribution review saved.");
        await reload();
      } catch (error) {
        showToast(`Contribution review failed: ${error.message}`, "error");
        reviewButton.disabled = false;
      }
    });
    card.append(reviewForm);

    if (contribution.verificationStatus === "Approved") {
      const adjustmentForm = document.createElement("form");
      adjustmentForm.className = "role-inline-form";
      const pointsField = document.createElement("div");
      pointsField.className = "form-field";
      const pointsLabel = addText(pointsField, "label", "Adjusted points");
      const pointsInput = document.createElement("input");
      pointsInput.type = "number";
      pointsInput.min = "0";
      pointsInput.max = "5000";
      pointsInput.step = "1";
      pointsInput.required = true;
      pointsInput.value = String(contribution.points);
      pointsLabel.append(pointsInput);
      const noteField = document.createElement("div");
      noteField.className = "form-field";
      const noteLabel = addText(noteField, "label", "Audit note (minimum 10 characters)");
      const noteInput = document.createElement("input");
      noteInput.type = "text";
      noteInput.minLength = 10;
      noteInput.maxLength = 500;
      noteInput.required = true;
      noteLabel.append(noteInput);
      const adjustButton = addText(adjustmentForm, "button", "Adjust points", "btn btn-secondary btn-small");
      adjustButton.type = "submit";
      adjustmentForm.append(pointsField, noteField);
      adjustmentForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (!adjustmentForm.reportValidity()) return;
        adjustButton.disabled = true;
        try {
          await apiRequest(`/api/admin/contributions/${encodeURIComponent(contribution.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ points: Number(pointsInput.value), notes: noteInput.value }),
          });
          showToast("Audited point adjustment saved.");
          await reload();
        } catch (error) {
          showToast(`Point adjustment failed: ${error.message}`, "error");
          adjustButton.disabled = false;
        }
      });
      card.append(adjustmentForm);
    }
    activityList.append(card);
  }
  section.append(activityList);
}

async function renderAdminWaterManagement(container, reload) {
  const { stations } = await apiRequest("/api/admin/water/stations");
  const section = createRoleSection(container, "Water measurement management", "The DHM directory lists monitoring locations but supplies no readings feed. Record sourced measurements here; entries are administrator-entered, not automatically verified.");
  const addField = (form, title, input) => {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = addText(field, "label", title);
    label.append(input);
    form.append(field);
    return input;
  };
  const createInput = (type, name, value = "") => {
    const input = document.createElement("input");
    input.type = type;
    input.name = name;
    if (value !== "") input.value = value;
    return input;
  };
  const stationForm = document.createElement("form");
  stationForm.className = "role-inline-form";
  const stationName = addField(stationForm, "Station name", createInput("text", "name"));
  stationName.minLength = 2;
  stationName.maxLength = 120;
  stationName.required = true;
  const waterBody = addField(stationForm, "Water body", createInput("text", "river"));
  waterBody.minLength = 2;
  waterBody.maxLength = 120;
  waterBody.required = true;
  const stationLatitude = addField(stationForm, "Latitude", createInput("number", "latitude"));
  stationLatitude.min = "26";
  stationLatitude.max = "31";
  stationLatitude.step = "any";
  stationLatitude.required = true;
  const stationLongitude = addField(stationForm, "Longitude", createInput("number", "longitude"));
  stationLongitude.min = "80";
  stationLongitude.max = "89";
  stationLongitude.step = "any";
  stationLongitude.required = true;
  const stationSource = addField(stationForm, "Station source", createInput("text", "source"));
  stationSource.minLength = 3;
  stationSource.maxLength = 300;
  stationSource.required = true;
  const addStation = addText(stationForm, "button", "Add station", "btn btn-secondary btn-small");
  addStation.type = "submit";
  stationForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!stationForm.reportValidity()) return;
    addStation.disabled = true;
    const data = new FormData(stationForm);
    try {
      await apiRequest("/api/admin/water/stations", {
        method: "POST",
        body: JSON.stringify({
          name: data.get("name"), river: data.get("river"), latitude: Number(data.get("latitude")),
          longitude: Number(data.get("longitude")), source: data.get("source"),
        }),
      });
      showToast("Water monitoring station added.");
      await reload();
    } catch (error) {
      showToast(`Station was not added: ${error.message}`, "error");
      addStation.disabled = false;
    }
  });
  addText(section, "h4", "Add a monitoring station");
  section.append(stationForm);

  const stationSelect = document.createElement("select");
  stationSelect.name = "stationId";
  stationSelect.required = true;
  const chooseStation = document.createElement("option");
  chooseStation.value = "";
  chooseStation.textContent = "Choose a station";
  stationSelect.append(chooseStation);
  for (const station of stations) {
    const option = document.createElement("option");
    option.value = station.id;
    option.textContent = `${station.name} · ${station.river}`;
    stationSelect.append(option);
  }
  const measurementForm = document.createElement("form");
  measurementForm.className = "role-inline-form";
  addField(measurementForm, "Station", stationSelect);
  const parameter = document.createElement("select");
  parameter.name = "parameter";
  parameter.required = true;
  for (const value of ["pH", "Turbidity", "Dissolved Oxygen", "Total Dissolved Solids", "Electrical Conductivity", "Temperature", "E. coli", "Biological Oxygen Demand", "Chemical Oxygen Demand", "Nitrate", "Other"]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    parameter.append(option);
  }
  addField(measurementForm, "Parameter", parameter);
  const value = addField(measurementForm, "Measured value", createInput("number", "value"));
  value.step = "any";
  value.required = true;
  const unit = addField(measurementForm, "Unit", createInput("text", "unit"));
  unit.maxLength = 32;
  unit.required = true;
  const measuredAt = addField(measurementForm, "Measurement date and time", createInput("datetime-local", "measuredAt"));
  measuredAt.required = true;
  measuredAt.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const source = addField(measurementForm, "Measurement source", createInput("text", "source"));
  source.minLength = 3;
  source.maxLength = 300;
  source.required = true;
  const intendedUse = addField(measurementForm, "Intended use / context", createInput("text", "intendedUse"));
  intendedUse.maxLength = 80;
  intendedUse.required = true;
  const standard = addField(measurementForm, "Assessment standard (optional)", createInput("text", "standard"));
  standard.maxLength = 300;
  const notes = addField(measurementForm, "Notes (optional)", document.createElement("textarea"));
  notes.name = "notes";
  notes.maxLength = 1000;
  const supportingReport = addField(measurementForm, "Supporting report (optional)", createInput("file", "supportingReport"));
  supportingReport.accept = "image/jpeg,image/png,image/webp,application/pdf";
  const saveMeasurement = addText(measurementForm, "button", "Save sourced measurement", "btn btn-primary btn-small");
  saveMeasurement.type = "submit";
  measurementForm.append(addText(measurementForm, "p", "Attach source/date and intended use. These entries are not a guarantee of drinking-water safety.", "field-help"));
  section.append(measurementForm);
  const measurementList = document.createElement("div");
  measurementList.className = "reports-list";
  const measurementStatus = addText(section, "p", "Choose a station to view recorded measurements.", "field-help");
  section.append(measurementList);

  const localDateTime = value => {
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const loadMeasurements = async () => {
    measurementList.replaceChildren();
    if (!stationSelect.value) {
      measurementStatus.textContent = "Choose a station to view recorded measurements.";
      return;
    }
    measurementStatus.textContent = "Loading station measurements…";
    try {
      const { measurements } = await apiRequest(`/api/admin/water/stations/${encodeURIComponent(stationSelect.value)}/measurements`);
      measurementStatus.textContent = `${measurements.length} administrator-entered measurement${measurements.length === 1 ? "" : "s"}.`;
      if (!measurements.length) addText(measurementList, "div", "No measurements have been entered for this station.", "empty-state");
      for (const item of measurements) {
        const card = document.createElement("article");
        card.className = "role-report-card";
        addText(card, "strong", `${item.parameter}: ${item.value} ${item.unit}`);
        addText(card, "p", `${item.classification} · ${item.source} · ${new Date(item.measuredAt).toLocaleString()}`, "report-meta");
        addText(card, "p", `Intended use: ${item.intendedUse}${item.standard ? ` · Standard: ${item.standard}` : ""}`, "report-meta");
        if (item.notes) addText(card, "p", item.notes, "role-report-body");
        if (item.hasSupportingReport) {
          const evidence = addText(card, "button", "Load supporting report", "btn btn-secondary btn-small");
          evidence.type = "button";
          evidence.addEventListener("click", async () => {
            evidence.disabled = true;
            try {
              const { document: report } = await apiRequest(`/api/admin/water/measurements/${encodeURIComponent(item.id)}/supporting-report`);
              if (!report) {
                evidence.textContent = "No supporting report attached";
                return;
              }
              const link = addText(card, "a", "Open supporting report", "text-link");
              link.href = report;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              evidence.hidden = true;
            } catch (error) {
              showToast(`Supporting report could not be loaded: ${error.message}`, "error");
              evidence.disabled = false;
            }
          });
        }
        if (item.corrections?.length) {
          addText(card, "h4", `Correction history (${item.corrections.length})`);
          for (const correction of item.corrections) {
            addText(card, "p", `${correction.changedByName} · ${correction.note} · ${relativeTime(correction.changedAt)}`, "report-meta");
          }
        }
        const correctionForm = document.createElement("form");
        correctionForm.className = "role-inline-form";
        const correctedValue = addField(correctionForm, "Corrected value", createInput("number", "value", item.value));
        correctedValue.step = "any";
        correctedValue.required = true;
        const correctedSource = addField(correctionForm, "Corrected source", createInput("text", "source", item.source));
        correctedSource.minLength = 3;
        correctedSource.maxLength = 300;
        correctedSource.required = true;
        const correctionNote = addField(correctionForm, "Correction reason (minimum 10 characters)", createInput("text", "correctionNote"));
        correctionNote.minLength = 10;
        correctionNote.maxLength = 500;
        correctionNote.required = true;
        const correctButton = addText(correctionForm, "button", "Save correction", "btn btn-secondary btn-small");
        correctButton.type = "submit";
        correctionForm.addEventListener("submit", async event => {
          event.preventDefault();
          if (!correctionForm.reportValidity()) return;
          correctButton.disabled = true;
          try {
            const body = {
              parameter: item.parameter, value: Number(correctedValue.value), unit: item.unit,
              measuredAt: item.measuredAt, source: correctedSource.value, intendedUse: item.intendedUse,
              standard: item.standard || "", notes: item.notes || "", correctionNote: correctionNote.value,
            };
            await apiRequest(`/api/admin/water/measurements/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify(body) });
            showToast("Water measurement correction saved with an audit record.");
            await loadMeasurements();
          } catch (error) {
            showToast(`Measurement correction failed: ${error.message}`, "error");
            correctButton.disabled = false;
          }
        });
        card.append(correctionForm);
        measurementList.append(card);
      }
    } catch (error) {
      measurementStatus.textContent = `Measurements unavailable: ${error.message}`;
    }
  };
  stationSelect.addEventListener("change", loadMeasurements);
  measurementForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!measurementForm.reportValidity()) return;
    if (!stationSelect.value) {
      stationSelect.focus();
      return;
    }
    saveMeasurement.disabled = true;
    try {
      const data = new FormData(measurementForm);
      const file = supportingReport.files[0];
      let document = null;
      if (file) {
        if (file.size > 2 * 1024 * 1024) throw new Error("Supporting reports must be no larger than 2 MB.");
        if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) throw new Error("Upload a JPEG, PNG, WebP, or PDF supporting report.");
        document = await readAsDataURL(file);
      }
      const selectedStation = stationSelect.value;
      await apiRequest(`/api/admin/water/stations/${encodeURIComponent(selectedStation)}/measurements`, {
        method: "POST",
        body: JSON.stringify({
          parameter: data.get("parameter"), value: Number(data.get("value")), unit: data.get("unit"),
          measuredAt: new Date(data.get("measuredAt")).toISOString(), source: data.get("source"),
          intendedUse: data.get("intendedUse"), standard: data.get("standard"), notes: data.get("notes"),
          supportingReport: document,
        }),
      });
      showToast("Sourced measurement saved.");
      measurementForm.reset();
      stationSelect.value = selectedStation;
      measuredAt.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      await loadMeasurements();
    } catch (error) {
      showToast(`Measurement was not saved: ${error.message}`, "error");
    } finally {
      saveMeasurement.disabled = false;
    }
  });
  if (stations.length) {
    stationSelect.value = stations[0].id;
    await loadMeasurements();
  }
}

async function renderAdminDashboard(container, user, reload) {
  const [overview, reportPayload, userPayload, workerPayload, feedbackPayload] = await Promise.all([
    apiRequest("/api/admin/overview"), apiRequest("/api/admin/reports"),
    apiRequest("/api/admin/users"), apiRequest("/api/admin/social-workers"),
    apiRequest("/api/admin/feedback"),
  ]);
  renderRoleMetrics(container, [
    ["Total users", overview.users], ["Total reports", overview.reports],
    ["Pending reports", overview.pendingReports], ["Active social workers", overview.activeSocialWorkers],
    ["Resolved issues", overview.resolvedReports], ["Feedback to review", overview.feedback],
  ]);

  const approvedWorkers = userPayload.users.filter(item => item.role === "social_worker" && item.accountStatus === "Approved");
  const reportList = createRoleSection(container, "Report Management", "Assign work, set priority, review evidence, and monitor report activity.");
  if (!reportPayload.reports.length) addText(reportList, "div", "No reports have been submitted.", "empty-state");
  for (const report of reportPayload.reports) {
    const card = createRoleReportCard(report);
    renderAdminReportControls(card, report, approvedWorkers, reload);
    reportList.append(card);
  }

  await renderAdminContributionManagement(container, reload);
  await renderAdminWaterManagement(container, reload);

  const userList = createRoleSection(container, "User Management", "Suspend accounts or restore access. Personal identity documents are not included in this user list.");
  for (const person of userPayload.users) {
    const card = document.createElement("article");
    card.className = "role-report-card";
    addText(card, "strong", `${person.fullName} · ${person.role.replace("_", " ")}`);
    addText(card, "p", `${person.email} · ${person.accountStatus}${person.phone ? ` · ${person.phone}` : ""}`, "report-meta");
    if (person.address) addText(card, "p", person.address, "report-meta");
    const form = document.createElement("form");
    form.className = "role-inline-form";
    const field = document.createElement("div");
    field.className = "form-field";
    const label = addText(field, "label", "Account status");
    const select = document.createElement("select");
    for (const value of ["Approved", "Suspended", "Pending Verification"]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      option.selected = value === person.accountStatus;
      select.append(option);
    }
    label.append(select);
    const save = addText(form, "button", "Save status", "btn btn-secondary btn-small");
    save.type = "submit";
    save.disabled = person.id === user.id;
    form.append(field);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        await apiRequest(`/api/admin/users/${encodeURIComponent(person.id)}`, { method: "PATCH", body: JSON.stringify({ accountStatus: select.value }) });
        showToast("Account status updated.");
        await reload();
      } catch (error) { showToast(`User update failed: ${error.message}`, "error"); }
      finally { save.disabled = person.id === user.id; }
    });
    card.append(form);
    userList.append(card);
  }

  const applicationList = createRoleSection(container, "Social Worker Applications", `${overview.pendingApplications} applications pending administrator review. Citizenship details and documents are shown only in this administrator view.`);
  if (!workerPayload.applications.length) addText(applicationList, "div", "No social worker applications.", "empty-state");
  for (const application of workerPayload.applications) {
    const card = document.createElement("article");
    card.className = "role-report-card";
    addText(card, "strong", application.fullName);
    addText(card, "p", `${application.email} · ${application.phone} · ${application.address}`, "report-meta");
    addText(card, "p", `Citizenship ID: ${application.citizenshipId} · ${application.verificationStatus}`);
    addText(card, "p", application.reason, "role-report-body");
    if (application.citizenshipDocument) {
      if (application.citizenshipDocument.startsWith("data:application/pdf")) {
        const documentLink = addText(card, "a", "Open encrypted identity document", "text-link");
        documentLink.href = application.citizenshipDocument;
        documentLink.target = "_blank";
        documentLink.rel = "noopener noreferrer";
      } else {
        const image = document.createElement("img");
        image.className = "role-report-photo";
        image.src = application.citizenshipDocument;
        image.alt = `Private identity document for ${application.fullName}`;
        card.append(image);
      }
    }
    const controls = document.createElement("div");
    controls.className = "form-actions";
    for (const [status, label] of [["Approved", "Approve"], ["Rejected", "Reject"]]) {
      const button = addText(controls, "button", label, status === "Approved" ? "btn btn-primary btn-small" : "btn btn-secondary btn-small");
      button.type = "button";
      button.disabled = application.verificationStatus === status;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await apiRequest(`/api/admin/social-workers/${encodeURIComponent(application.id)}`, { method: "PATCH", body: JSON.stringify({ verificationStatus: status }) });
          showToast(`Application ${status.toLowerCase()}.`);
          await reload();
        } catch (error) { showToast(`Application review failed: ${error.message}`, "error"); button.disabled = false; }
      });
    }
    card.append(controls);
    applicationList.append(card);
  }

  const feedbackList = createRoleSection(container, "Feedback Management", "Review community feedback submitted through approved accounts.");
  if (!feedbackPayload.feedback.length) addText(feedbackList, "div", "No feedback has been submitted.", "empty-state");
  for (const item of feedbackPayload.feedback) {
    const card = document.createElement("article");
    card.className = "role-report-card";
    addText(card, "strong", `${item.category} · ${item.userName}`);
    addText(card, "p", item.message, "role-report-body");
    const form = document.createElement("form");
    form.className = "role-inline-form";
    const field = document.createElement("div");
    field.className = "form-field";
    const label = addText(field, "label", "Feedback status");
    const select = document.createElement("select");
    for (const status of ["Submitted", "Under Review", "Resolved", "Rejected"]) {
      const option = document.createElement("option");
      option.value = status;
      option.textContent = status;
      option.selected = status === item.status;
      select.append(option);
    }
    label.append(select);
    const save = addText(form, "button", "Save feedback status", "btn btn-secondary btn-small");
    save.type = "submit";
    form.append(field);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        await apiRequest(`/api/admin/feedback/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
        showToast("Feedback status updated.");
        await reload();
      } catch (error) { showToast(`Feedback update failed: ${error.message}`, "error"); }
      finally { save.disabled = false; }
    });
    card.append(form);
    feedbackList.append(card);
  }

  const coordination = addText(container, "a", "Open Government Coordination (Demo)", "btn btn-secondary btn-small");
  coordination.href = "/government-coordination.html";
}

async function refreshAccount() {
  const status = $("#account-status");
  if (!status) return;
  try {
    const { user } = await apiRequest("/api/auth/me");
    const session = $("#account-session");
    if (!user) {
      serverReports = [];
      updateSidebarProfile(null);
      window.location.replace("/login.html");
      return;
    }
    updateSidebarProfile(user);
    status.textContent = "Connected to the shared Brikshya OS account database.";
    $("#account-role").textContent = roleLabel(user.role);
    $("#account-name").textContent = user.fullName;
    session.hidden = false;
    await refreshServerReports();
    const workspace = $("#role-workspace");
    workspace.replaceChildren();
    const reload = async () => {
      await refreshServerReports();
      await refreshAccount();
    };
    if (user.role === "admin") await renderAdminDashboard(workspace, user, reload);
    else if (user.role === "social_worker") await renderWorkerDashboard(workspace, user, reload);
    else if (user.role === "government") await renderGovernmentDashboard(workspace);
    else await renderCitizenDashboard(workspace, user);
  } catch (error) {
    console.error("Could not load the signed-in account workspace.", error);
    status.textContent = `Account service unavailable: ${error.message}`;
  }
}

async function initLeaderboard() {
  const container = $("#community-leaderboard");
  const history = $("#contribution-history");
  if (!container && !history) return;
  try {
    const { user } = await apiRequest("/api/auth/me");
    if (!user) {
      if (container) {
        container.replaceChildren();
        addText(container, "div", "Verified contribution totals are shown for signed-in community members.", "empty-state");
      }
      if (history) {
        history.replaceChildren();
        addText(history, "div", "Contribution history is available in the signed-in citizen workspace.", "empty-state");
      }
      return;
    }
    if (container) {
      const payload = await apiRequest("/api/leaderboard");
      container.replaceChildren();
      if (!payload.leaderboard.length) addText(container, "div", "No verified contributions yet.", "empty-state");
      for (const person of payload.leaderboard) {
        const row = document.createElement("article");
        row.className = "report-card";
        addText(row, "span", `#${person.rank}`, "report-mark");
        const body = document.createElement("div");
        addText(body, "h3", person.name);
        addText(body, "p", `${person.points} verified points · ${person.approved} resolved reports`, "report-meta");
        row.append(body);
        container.append(row);
      }
    }
    if (history) {
      history.replaceChildren();
      if (user.role !== "citizen") {
        addText(history, "div", "Contribution history is available to citizen accounts.", "empty-state");
      } else {
        const payload = await apiRequest("/api/contributions");
        $("#contribution-total").textContent = `${payload.points} points`;
        if (!payload.contributions.length) addText(history, "div", "No report contributions yet.", "empty-state");
        for (const item of payload.contributions) {
          const card = document.createElement("article");
          card.className = "report-card";
          addText(card, "span", item.verificationStatus === "Approved" ? `+${item.points}` : "…", "report-mark");
          const body = document.createElement("div");
          addText(body, "h3", item.reportLocation);
          addText(body, "p", `${item.activityType} · ${item.verificationStatus}${item.verifiedAt ? ` · verified ${relativeTime(item.verifiedAt)}` : ""}`, "report-meta");
          card.append(body);
          history.append(card);
        }
        if (payload.transactions.length) {
          addText(history, "h3", "Points ledger");
          for (const transaction of payload.transactions) {
            const card = document.createElement("article");
            card.className = "report-card";
            addText(card, "span", `${transaction.delta > 0 ? "+" : ""}${transaction.delta}`, "report-mark");
            const body = document.createElement("div");
            addText(body, "h3", transaction.reason);
            addText(body, "p", `${transaction.actorName} · ${relativeTime(transaction.createdAt)}`, "report-meta");
            card.append(body);
            history.append(card);
          }
        }
      }
    }
    const total = $("#participation-count");
    if (total && user.role === "citizen") {
      const contributionData = await apiRequest("/api/contributions");
      total.textContent = String(contributionData.contributions.filter(item => item.verificationStatus === "Approved").length);
    }
  } catch (error) {
    console.error("Could not load community contributions.", error);
    if (container) {
      container.replaceChildren();
      addText(container, "div", `Leaderboard unavailable: ${error.message}`, "empty-state");
    }
  }
}

function initContributionForm() {
  const form = $("#community-contribution-form");
  if (!form) return;
  const submit = $("[type=submit]", form);
  const status = $("#community-contribution-status");
  form.hidden = true;
  apiRequest("/api/auth/me").then(({ user }) => {
    if (user?.role === "citizen" && user.accountStatus === "Approved") {
      form.hidden = false;
      return;
    }
    if (status) status.textContent = "An approved citizen account is required to submit community contributions.";
  }).catch(error => {
    if (status) status.textContent = `Account service unavailable: ${error.message}`;
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    setFormMessage(status, "");
    if (submit) submit.disabled = true;
    try {
      const data = new FormData(form);
      const file = $("#community-activity-proof")?.files?.[0];
      let proof = null;
      if (file) {
        if (file.size > 2 * 1024 * 1024) throw new Error("Contribution evidence must be no larger than 2 MB.");
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Upload a JPEG, PNG, or WebP evidence photo.");
        proof = await readAsDataURL(file);
      }
      await apiRequest("/api/contributions/activities", {
        method: "POST",
        body: JSON.stringify({ activityType: data.get("activityType"), description: data.get("description"), proof }),
      });
      form.reset();
      setFormMessage(status, "Submitted for administrator verification. Points are awarded only after approval.", "success");
      await initLeaderboard();
    } catch (error) {
      setFormMessage(status, error.message);
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

function initFeedbackForm() {
  const form = $("#feedback-form");
  if (!form) return;
  const button = $("[type=submit]", form);
  const status = $("#feedback-auth-status");
  apiRequest("/api/auth/me").then(({ user }) => {
    const allowed = ["citizen", "social_worker", "admin"].includes(user?.role) && user.accountStatus === "Approved";
    if (button) button.disabled = !allowed;
    if (status)     status.textContent = allowed ? `Submitting feedback as ${user.fullName}.` : "An approved account is required to submit feedback.";
  }).catch(error => {
    if (button) button.disabled = true;
    if (status) status.textContent = `Account service unavailable: ${error.message}`;
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const message = String(new FormData(form).get("message") || "").trim();
    if (button) button.disabled = true;
    try {
      await apiRequest("/api/feedback", { method: "POST", body: JSON.stringify({ message, category: "Suggestion" }) });
      form.reset();
      showToast("Feedback submitted for administrator review.");
    } catch (error) {
      showToast(`Feedback was not submitted: ${error.message}`, "error");
    } finally {
      if (button) button.disabled = false;
    }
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
function setChartData(canvasId, labels, label, data) {
  const chart = charts.find(item => item.canvas.id === canvasId);
  if (!chart) return;
  chart.data.labels = labels;
  chart.data.datasets[0].label = label;
  chart.data.datasets[0].data = data;
  chart.update();
  const empty = $(`#${canvasId}-empty`);
  if (empty) empty.hidden = data.length > 0;
}
function updateReportChart() {
  const reports = getAllReports();
  const counts = new Map();
  for (const report of reports) {
    const category = String(report.type || "Other");
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  const labels = [...counts.keys()];
  const values = labels.map(label => counts.get(label));
  setChartData("waste-chart", labels, "Visible reports by category", values);
}
function initDashboardLive() {
  if (!$("#dashboard-weather-summary")) return;
  const defaultLocation = { name: "Kathmandu", latitude: 27.7172, longitude: 85.324 };
  let latestRefresh = 0;
  const refresh = async location => {
    const requestId = ++latestRefresh;
    const selected = isNepalCoordinate(location.latitude, location.longitude) ? location : defaultLocation;
    $("#dashboard-weather-location").textContent = selected.name;
    $("#dashboard-weather-status").textContent = "Loading";
    $("#dashboard-weather-chip").textContent = "Loading";
    try {
      const forecast = await fetchWeatherFromOpenMeteo(selected.latitude, selected.longitude);
      if (requestId !== latestRefresh) return;
      currentWeatherData = forecast;
      const daily = forecast.daily || {};
      const rain = Number(daily.precipitation_sum?.[0]);
      const rainProbability = Number(daily.precipitation_probability_max?.[0]);
      const high = Number(daily.temperature_2m_max?.[0]);
      const low = Number(daily.temperature_2m_min?.[0]);
      $("#dashboard-weather-value").textContent = Number.isFinite(high) ? `${high.toFixed(0)}°` : "—";
      $("#dashboard-weather-status").textContent = "Open-Meteo forecast";
      $("#dashboard-weather-chip").textContent = Number.isFinite(rainProbability) && rainProbability >= 70 ? "Rain likely" : "Forecast available";
      $("#dashboard-weather-summary").textContent = `${selected.name} · ${Number.isFinite(low) && Number.isFinite(high) ? `${low.toFixed(1)}–${high.toFixed(1)} °C` : "Temperature unavailable"} · ${Number.isFinite(rain) ? `${rain.toFixed(1)} mm forecast rain` : "Rainfall unavailable"} · ${Number.isFinite(rainProbability) ? `${rainProbability}% rain probability` : "Probability unavailable"}.`;
      $("#dashboard-weather-time").textContent = `${daily.time?.[0] || "Forecast date unavailable"} · Weather model forecast, not an official DHM warning.`;
    } catch (error) {
      if (requestId !== latestRefresh) return;
      $("#dashboard-weather-value").textContent = "—";
      $("#dashboard-weather-status").textContent = "Unavailable";
      $("#dashboard-weather-chip").textContent = "Forecast unavailable";
      $("#dashboard-weather-summary").textContent = error instanceof Error ? error.message : "The forecast provider is unavailable.";
      $("#dashboard-weather-time").textContent = "";
    }

    try {
      const air = await fetchLiveAir(selected.latitude, selected.longitude);
      if (requestId !== latestRefresh) return;
      const current = air.current || {};
      const aqi = Number(current.us_aqi);
      if (!Number.isFinite(aqi)) throw new Error("No current air-quality estimate returned.");
      currentAirData = { data: air, location: selected };
      const [category, guidance, severity] = aqiCategory(aqi);
      $("#dashboard-air-value").textContent = String(Math.round(aqi));
      $("#dashboard-air-status").textContent = `${category} · ${selected.name}`;
      $("#dashboard-air-chip").textContent = category;
      $("#dashboard-air-chip").className = `status-chip ${severity === "ok" ? "ok" : "warning"}`;
      $("#dashboard-air-guidance").textContent = aqi > 100 ? `Air-quality advisory for ${selected.name}: ${guidance}` : `No AQI health warning at the selected threshold. ${guidance}`;
      $("#dashboard-air-empty").hidden = true;
      setChartData("air-chart", [current.time || "Now"], "Modeled US AQI", [aqi]);
    } catch (error) {
      if (requestId !== latestRefresh) return;
      $("#dashboard-air-value").textContent = "—";
      $("#dashboard-air-status").textContent = error instanceof Error ? error.message : "Air-quality data unavailable";
      $("#dashboard-air-chip").textContent = "Unavailable";
      $("#dashboard-air-guidance").textContent = "No modeled AQI available; no air-quality advisory was generated.";
      $("#dashboard-air-empty").hidden = false;
    }
  };
  window.addEventListener("brikshya:locationchange", event => refresh(event.detail));
  refresh(safeRead(STORAGE.location, defaultLocation));
}
function rebuildCharts() {
  charts.forEach(chart => chart.destroy());
  charts = [];
  const lang = getLanguage();
  buildChart($("#air-chart"), "line", [], "Modeled US AQI", [], "#477f91", "US AQI");
  buildChart($("#waste-chart"), "doughnut", [], "Visible reports by category", [], "#74a95a");
  buildChart($("#energy-module-chart"), "bar", [], "Estimated bill from entered consumption", [], "#74a95a", "NPR (estimate)");
  updateReportChart();
  if (currentAirData?.data?.current) {
    const current = currentAirData.data.current;
    const aqi = Number(current.us_aqi);
    if (Number.isFinite(aqi)) {
      setChartData("air-chart", [current.time || "Now"], "Modeled US AQI", [aqi]);
      if ($("#dashboard-air-empty")) $("#dashboard-air-empty").hidden = true;
    }
  }
  updateEnergyCalculator();
}
async function initialize() {
  initTheme();
  renderSidebar();
  initControls();
  applyLanguage(getLanguage());
  if (document.body.dataset.page === "dashboard") {
    const { user } = await apiRequest("/api/auth/me");
    if (!user) {
      window.location.replace("/login.html");
      return;
    }
    updateSidebarProfile(user);
  }
  await initializeMaps();
  initReportForm();
  initEarthMonitor();
  initClimate();
  initWasteGuide();
  initAgriculture();
  initEnergyCalculator();
  initEnergyApplianceEstimator();
  initEnergyHub();
  initChecklist();
  initCampaigns();
  initFeedbackForm();
  initAccounts();
  initLeaderboard();
  initContributionForm();
  refreshReportViews();
  rebuildCharts();
  initDashboardLive();
  refreshServerReports();
  if ($$("[data-report-map]").length) window.setInterval(refreshServerReports, 30000);
  if ($("#account-status")) {
    window.setInterval(() => {
      if ($("#role-workspace")?.contains(document.activeElement)) return;
      refreshAccount();
    }, 30000);
  }
  if ($("#community-leaderboard")) window.setInterval(initLeaderboard, 30000);
}
const startApplication = () => initialize().catch(error => {
  console.error("Brikshya OS could not initialize.", error);
  showToast(error instanceof Error ? error.message : "The application could not start.", "error");
});
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startApplication, { once: true });
else startApplication();
