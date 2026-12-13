const NO_WATER_DATA = "No verified water-quality measurement is currently available for this location.";
const $ = (selector, root = document) => root.querySelector(selector);
const stationList = $("#water-station-list");
const measurementBody = $("#water-measurements-body");
let stations = [];
let selectedStationId = null;
let measurements = [];
let stationMap = null;
let markerLayer = null;
let stationsRequest = 0;
let measurementsRequest = 0;

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("The server returned an unreadable response.");
  }
  if (!response.ok) {
    throw new Error(payload.error || payload.message || `Request failed (${response.status}).`);
  }
  return payload;
}

function setStatus(id, text, kind = "") {
  const element = $(`#${id}`);
  if (!element) return;
  element.textContent = text;
  if (element.classList.contains("status-chip")) {
    element.className = `status-chip${kind ? ` ${kind}` : ""}`;
  }
}

function setWaterMessage(text, state = "warning") {
  $("#water-measurements-state").textContent = text;
  setStatus("water-measurements-status", state === "loading" ? "Loading" : state === "error" ? "Unavailable" : "No data", state === "error" ? "warning" : "");
  $("#water-measurements-content").hidden = true;
}

function validCoordinate(value, minimum, maximum) {
  const number = Number(value);
  return value !== null && value !== "" && Number.isFinite(number) && number >= minimum && number <= maximum;
}

function stationPosition(station) {
  if (!validCoordinate(station.latitude, -90, 90) || !validCoordinate(station.longitude, -180, 180)) return null;
  return [Number(station.latitude), Number(station.longitude)];
}

function isOfficialDhmStation(station) {
  return /dhm|department of hydrology and meteorology/i.test(`${station.sourceType || ""} ${station.source || ""}`);
}

function textElement(tag, value, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value == null || value === "" ? "—" : String(value);
  return element;
}

function selectedStation() {
  return stations.find(station => String(station.id) === String(selectedStationId)) || null;
}

function renderStationOptions() {
  const select = $("#water-measurement-station");
  if (!select) return;
  const current = select.value;
  select.replaceChildren(new Option("Select a station", ""));
  for (const station of stations) {
    const option = new Option(station.name || `Station ${station.id}`, String(station.id));
    select.add(option);
  }
  if (stations.some(station => String(station.id) === current)) select.value = current;
}

function renderStations() {
  stationList.replaceChildren();
  markerLayer?.clearLayers();
  renderStationOptions();

  if (!stations.length) {
    stationList.append(textElement("p", NO_WATER_DATA, "muted"));
    $("#water-stations-state").textContent = NO_WATER_DATA;
    return;
  }

  $("#water-stations-state").textContent = `${stations.length} station${stations.length === 1 ? "" : "s"} available. Select one to view its measurements.`;
  const positions = [];
  for (const station of stations) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tip-card";
    button.setAttribute("aria-pressed", String(String(station.id) === String(selectedStationId)));
    button.append(textElement("strong", station.name || `Station ${station.id}`));
    const directoryLabel = isOfficialDhmStation(station)
      ? "Official DHM station directory · location metadata only; no readings feed"
      : "Station directory entry";
    button.append(textElement("span", [station.river, directoryLabel, station.sourceType ? `Source type: ${station.sourceType}` : "", station.source ? `Station source: ${station.source}` : ""].filter(Boolean).join(" · "), "field-help"));
    if (station.lastUpdatedAt) button.append(textElement("span", `Last updated: ${formatDate(station.lastUpdatedAt)}`, "field-help"));
    button.addEventListener("click", () => selectStation(station.id));
    stationList.append(button);

    const position = stationPosition(station);
    if (position && stationMap && markerLayer) {
      positions.push(position);
      const marker = window.L.marker(position);
      const popup = document.createElement("div");
      popup.append(textElement("strong", station.name || `Station ${station.id}`));
      if (station.river) popup.append(textElement("p", station.river));
      marker.bindPopup(popup);
      marker.on("click", () => selectStation(station.id));
      marker.addTo(markerLayer);
    }
  }
  if (positions.length === 1) stationMap.setView(positions[0], 10);
  else if (positions.length > 1) stationMap.fitBounds(positions, { padding: [24, 24], maxZoom: 11 });
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function validMeasurementValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function renderMeasurements() {
  const body = measurementBody;
  body.replaceChildren();
  const content = $("#water-measurements-content");
  const parameterSelect = $("#water-history-parameter");
  const station = selectedStation();

  if (!measurements.length) {
    setWaterMessage(NO_WATER_DATA);
    updateHistory([]);
    return;
  }

  $("#water-measurements-state").textContent = "";
  setStatus("water-measurements-status", "Administrator-entered");
  content.hidden = false;

  for (const measurement of measurements) {
    const row = document.createElement("tr");
    const parameterCell = document.createElement("th");
    parameterCell.scope = "row";
    parameterCell.textContent = measurement.parameter || "—";
    row.append(parameterCell);

    const numericValue = validMeasurementValue(measurement.value);
    row.append(textElement("td", numericValue === null ? "—" : `${numericValue}${measurement.unit ? ` ${measurement.unit}` : ""}`));
    row.append(textElement("td", formatDate(measurement.measuredAt)));
    const sourceCell = document.createElement("td");
    sourceCell.append(textElement("span", "Administrator-entered", "status-chip"));
    sourceCell.append(document.createElement("br"));
    sourceCell.append(textElement("span", measurement.source ? `Source: ${measurement.source}` : "Source: —"));
    row.append(sourceCell);
    row.append(textElement("td", measurement.classification));
    row.append(textElement("td", measurement.intendedUse));
    row.append(textElement("td", measurement.standard));
    body.append(row);
  }

  const parameters = [...new Set(measurements.map(item => item.parameter).filter(value => typeof value === "string" && value.trim()))];
  const oldValue = parameterSelect.value;
  parameterSelect.replaceChildren();
  for (const parameter of parameters) parameterSelect.add(new Option(parameter, parameter));
  parameterSelect.disabled = parameters.length === 0;
  if (parameters.includes(oldValue)) parameterSelect.value = oldValue;
  else if (parameters.length) parameterSelect.value = parameters[0];
  updateHistory(parameters);

  if (station) $("#water-selected-station").textContent = `${station.name || "Selected station"}${station.river ? ` · ${station.river}` : ""}`;
}

function updateHistory(parameters) {
  const select = $("#water-history-parameter");
  const target = $("#water-history-chart");
  target.replaceChildren();
  const parameter = select.value || parameters[0];
  const points = measurements
    .filter(item => item.parameter === parameter)
    .map(item => ({ value: validMeasurementValue(item.value), date: new Date(item.measuredAt) }))
    .filter(item => item.value !== null && !Number.isNaN(item.date.getTime()))
    .sort((a, b) => a.date - b.date);

  if (!points.length) {
    if (!parameters.length) {
      select.replaceChildren(new Option("No history available", ""));
      select.disabled = true;
    } else {
      select.disabled = false;
    }
    $("#water-history-state").textContent = "A history chart will appear when dated numeric measurements are available.";
    target.setAttribute("aria-label", "No parameter history available");
    return;
  }

  const chosen = select.value || parameter;
  if (chosen !== select.value) select.value = chosen;
  select.disabled = false;
  const width = 640;
  const height = 250;
  const margin = { top: 20, right: 24, bottom: 42, left: 58 };
  const min = Math.min(...points.map(point => point.value));
  const max = Math.max(...points.map(point => point.value));
  const span = max - min || 1;
  const firstTime = points[0].date.getTime();
  const lastTime = points[points.length - 1].date.getTime();
  const timeSpan = lastTime - firstTime || 1;
  const x = time => margin.left + ((time - firstTime) / timeSpan) * (width - margin.left - margin.right);
  const y = value => height - margin.bottom - ((value - min) / span) * (height - margin.top - margin.bottom);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", String(height));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${chosen} measurements over time, ${points.length} dated readings${measurements.find(item => item.parameter === chosen)?.unit ? ` in ${measurements.find(item => item.parameter === chosen).unit}` : ""}`);
  svg.style.maxWidth = "100%";
  svg.style.overflow = "visible";

  const axis = document.createElementNS(svg.namespaceURI, "path");
  axis.setAttribute("d", `M${margin.left} ${margin.top}V${height - margin.bottom}H${width - margin.right}`);
  axis.setAttribute("fill", "none");
  axis.setAttribute("stroke", "currentColor");
  axis.setAttribute("stroke-width", "1");
  svg.append(axis);

  const line = document.createElementNS(svg.namespaceURI, "polyline");
  line.setAttribute("points", points.map(point => `${x(point.date.getTime())},${y(point.value)}`).join(" "));
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#477f91");
  line.setAttribute("stroke-width", "3");
  svg.append(line);

  for (const point of points) {
    const circle = document.createElementNS(svg.namespaceURI, "circle");
    circle.setAttribute("cx", String(x(point.date.getTime())));
    circle.setAttribute("cy", String(y(point.value)));
    circle.setAttribute("r", "4");
    circle.setAttribute("fill", "#477f91");
    const title = document.createElementNS(svg.namespaceURI, "title");
    title.textContent = `${formatDate(point.date.toISOString())}: ${point.value}`;
    circle.append(title);
    svg.append(circle);
  }
  const label = document.createElementNS(svg.namespaceURI, "text");
  label.setAttribute("x", String(margin.left));
  label.setAttribute("y", String(height - 8));
  label.setAttribute("fill", "currentColor");
  label.setAttribute("font-size", "12");
  label.textContent = `${formatDate(points[0].date.toISOString())} — ${formatDate(points[points.length - 1].date.toISOString())}`;
  svg.append(label);
  target.append(svg);
  $("#water-history-state").textContent = `${points.length} dated ${chosen} reading${points.length === 1 ? "" : "s"} shown.`;
}

async function loadMeasurements(stationId) {
  const requestId = ++measurementsRequest;
  measurements = [];
  const station = selectedStation();
  $("#water-selected-station").textContent = station ? `${station.name || "Selected station"}${station.river ? ` · ${station.river}` : ""}` : "Choose a station to see recorded measurements.";
  if (!stationId) {
    setWaterMessage(NO_WATER_DATA);
    updateHistory([]);
    return;
  }
  setWaterMessage("Loading measurements…", "loading");
  try {
    const response = await requestJson(`/api/water/stations/${encodeURIComponent(stationId)}/measurements`);
    if (requestId !== measurementsRequest) return;
    measurements = Array.isArray(response.measurements) ? response.measurements : [];
    renderMeasurements();
  } catch (error) {
    if (requestId !== measurementsRequest) return;
    setWaterMessage(`Could not load measurements: ${error.message} Use Retry to try again.`, "error");
  }
}

function selectStation(id) {
  selectedStationId = id;
  renderStations();
  loadMeasurements(id);
}

async function loadStations() {
  const requestId = ++stationsRequest;
  $("#water-stations-state").textContent = "Loading station data…";
  setStatus("water-status", "Loading");
  try {
    const response = await requestJson("/api/water/stations");
    if (requestId !== stationsRequest) return;
    stations = Array.isArray(response.stations) ? response.stations : [];
    if (selectedStationId && !stations.some(station => String(station.id) === String(selectedStationId))) selectedStationId = null;
    if (!selectedStationId && stations.length) selectedStationId = stations[0].id;
    renderStations();
    setStatus("water-status", stations.length ? `${stations.length} station${stations.length === 1 ? "" : "s"}` : "No readings");
    await loadMeasurements(selectedStationId);
  } catch (error) {
    if (requestId !== stationsRequest) return;
    stations = [];
    selectedStationId = null;
    measurementsRequest++;
    measurements = [];
    renderStations();
    setStatus("water-status", "Unavailable", "warning");
    $("#water-stations-state").textContent = `Could not load stations: ${error.message} Use Retry to try again.`;
    setWaterMessage(`Could not load water-quality data: ${error.message} Use Retry to try again.`, "error");
  }
}

function initializeMap() {
  const mapElement = $("#water-station-map");
  if (!window.L) {
    mapElement.textContent = "The station map is unavailable because the map library did not load. Use the station list instead.";
    return;
  }
  stationMap = window.L.map(mapElement, { scrollWheelZoom: false }).setView([28.2, 84.2], 7);
  window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
  }).addTo(stationMap);
  markerLayer = window.L.layerGroup().addTo(stationMap);
}

async function initializeAdmin() {
  const adminPanel = $("#water-admin");
  try {
    const { user } = await requestJson("/api/auth/me");
    if (user?.role !== "admin") {
      adminPanel.hidden = true;
      return;
    }
    adminPanel.hidden = false;
    $("#water-admin-forms").hidden = false;
    $("#water-admin-state").textContent = `Administrator access confirmed${user.fullName ? ` for ${user.fullName}` : ""}.`;
  } catch (error) {
    adminPanel.hidden = false;
    $("#water-admin-state").textContent = `Administrator access could not be verified. Forms are unavailable: ${error.message}`;
  }
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function showFormMessage(form, message, isError = false) {
  let status = $("[data-form-status]", form);
  if (!status) {
    status = document.createElement("p");
    status.dataset.formStatus = "true";
    status.className = "field-help";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.append(status);
  }
  status.textContent = message;
  if (isError) status.classList.add("warning");
  else status.classList.remove("warning");
}

function initializeForms() {
  $("#water-station-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $("button[type=submit]", form);
    const fields = formValues(form);
    submit.disabled = true;
    try {
      await requestJson("/api/admin/water/stations", {
        method: "POST",
        body: JSON.stringify({
          name: fields.name.trim(),
          river: fields.river.trim(),
          latitude: Number(fields.latitude),
          longitude: Number(fields.longitude),
          source: fields.source.trim(),
        }),
      });
      form.reset();
      showFormMessage(form, "Station created.");
      await loadStations();
    } catch (error) {
      showFormMessage(form, `Station was not created: ${error.message}`, true);
    } finally {
      submit.disabled = false;
    }
  });

  $("#water-measurement-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $("button[type=submit]", form);
    const fields = formValues(form);
    const stationId = fields.stationId;
    if (!stationId) {
      showFormMessage(form, "Select a station before adding a measurement.", true);
      return;
    }
    submit.disabled = true;
    try {
      await requestJson(`/api/admin/water/stations/${encodeURIComponent(stationId)}/measurements`, {
        method: "POST",
        body: JSON.stringify({
          parameter: fields.parameter.trim(),
          value: Number(fields.value),
          unit: fields.unit.trim(),
          measuredAt: new Date(fields.measuredAt).toISOString(),
          source: fields.source.trim(),
          intendedUse: fields.intendedUse.trim(),
          standard: fields.standard.trim(),
          notes: fields.notes.trim(),
        }),
      });
      form.reset();
      $("#water-measurement-station").value = stationId;
      showFormMessage(form, "Sourced measurement added to station history; its source attribution is not independently verified here.");
      if (String(selectedStationId) === String(stationId)) await loadMeasurements(stationId);
    } catch (error) {
      showFormMessage(form, `Measurement was not added: ${error.message}`, true);
    } finally {
      submit.disabled = false;
    }
  });
}

$("#water-history-parameter").addEventListener("change", () => updateHistory([...new Set(measurements.map(item => item.parameter).filter(Boolean))]));
$("#water-retry").addEventListener("click", loadStations);
initializeMap();
initializeForms();
initializeAdmin();
loadStations();
