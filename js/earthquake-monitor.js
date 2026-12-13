const periodControl = document.getElementById("earthquake-period");
const magnitudeControl = document.getElementById("earthquake-min-magnitude");
const refreshButton = document.getElementById("earthquake-refresh");
const statusElement = document.getElementById("earthquake-status");
const updatedElement = document.getElementById("earthquake-updated");
const eventList = document.getElementById("earthquake-event-list");
const eventDetails = document.getElementById("earthquake-event-details");
const detailPrompt = document.getElementById("earthquake-detail-prompt");
const eventCount = document.getElementById("earthquake-count");
const mapElement = document.getElementById("earthquake-map");
const mapFallback = document.getElementById("earthquake-map-fallback");

if (periodControl && magnitudeControl && refreshButton && statusElement && updatedElement && eventList && eventDetails && detailPrompt && eventCount && mapElement && mapFallback) {
  const region = {
    minlatitude: 25.5,
    maxlatitude: 31.5,
    minlongitude: 79,
    maxlongitude: 89.5,
  };
  let map;
  let eventLayer;
  let activeRequest;

  if (window.L && typeof window.L.map === "function") {
    try {
      map = window.L.map(mapElement, { scrollWheelZoom: false }).fitBounds([
        [region.minlatitude, region.minlongitude],
        [region.maxlatitude, region.maxlongitude],
      ]);
      window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      }).addTo(map);
      eventLayer = window.L.layerGroup().addTo(map);
    } catch (error) {
      map = null;
      console.error("Earthquake map could not be initialized.", error);
    }
  }

  if (!map) {
    mapElement.hidden = true;
    mapFallback.hidden = false;
  }

  const formatDate = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not reported" : date.toLocaleString();
  };

  const addDetail = (label, value, link) => {
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    if (link) {
      const anchor = document.createElement("a");
      anchor.href = link;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.textContent = value;
      description.append(anchor);
    } else {
      description.textContent = value;
    }
    eventDetails.append(term, description);
  };

  const selectEvent = (feature, button) => {
    const properties = feature.properties || {};
    const coordinates = feature.geometry && Array.isArray(feature.geometry.coordinates)
      ? feature.geometry.coordinates
      : [];
    const longitude = Number(coordinates[0]);
    const latitude = Number(coordinates[1]);
    const depth = Number(coordinates[2]);
    const magnitude = Number(properties.mag);

    eventDetails.replaceChildren();
    detailPrompt.textContent = properties.title || properties.place || "Selected USGS catalog event";
    addDetail("Magnitude", Number.isFinite(magnitude) ? magnitude.toFixed(1) : "Not reported");
    addDetail("Depth", Number.isFinite(depth) ? `${depth.toFixed(1)} km` : "Not reported");
    addDetail(
      "Coordinates",
      Number.isFinite(latitude) && Number.isFinite(longitude)
        ? `${latitude.toFixed(4)}° latitude, ${longitude.toFixed(4)}° longitude`
        : "Not reported",
    );
    addDetail("Location", properties.place || "Not reported");
    addDetail("Event time", formatDate(properties.time));
    addDetail("Source", properties.net ? `USGS FDSN catalog (network: ${properties.net})` : "USGS FDSN event catalog");
    addDetail("Publication time", formatDate(properties.updated));

    let eventUrl;
    try {
      const parsedUrl = new URL(properties.url);
      if (parsedUrl.protocol === "https:" && (parsedUrl.hostname === "usgs.gov" || parsedUrl.hostname.endsWith(".usgs.gov"))) {
        eventUrl = parsedUrl.href;
      }
    } catch {
      eventUrl = undefined;
    }
    if (eventUrl) addDetail("USGS event page", "Open event record", eventUrl);

    eventList.querySelectorAll("button[data-event-id]").forEach(item => {
      item.setAttribute("aria-pressed", String(item === button));
    });

    if (map && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      map.panTo([latitude, longitude]);
    }
  };

  const renderEvents = features => {
    eventList.replaceChildren();
    eventDetails.replaceChildren();
    detailPrompt.textContent = "Select a reported event to see its catalog details.";
    eventCount.textContent = `${features.length} event${features.length === 1 ? "" : "s"}`;
    if (eventLayer) eventLayer.clearLayers();

    if (features.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No events match these filters in the selected region and period.";
      eventList.append(empty);
      return;
    }

    features.forEach((feature, index) => {
      const properties = feature.properties || {};
      const place = properties.place || "Location not reported";
      const magnitude = Number(properties.mag);
      const item = document.createElement("li");
      const button = document.createElement("button");
      const eventId = String(feature.id || `event-${index}`);
      button.type = "button";
      button.className = "btn btn-secondary btn-small";
      button.style.width = "100%";
      button.style.justifyContent = "flex-start";
      button.style.textAlign = "left";
      button.dataset.eventId = eventId;
      button.setAttribute("aria-pressed", "false");
      button.textContent = `M${Number.isFinite(magnitude) ? magnitude.toFixed(1) : "?"} · ${place} · ${formatDate(properties.time)}`;
      button.addEventListener("click", () => selectEvent(feature, button));
      item.append(button);
      eventList.append(item);

      const coordinates = feature.geometry && Array.isArray(feature.geometry.coordinates)
        ? feature.geometry.coordinates
        : [];
      const longitude = Number(coordinates[0]);
      const latitude = Number(coordinates[1]);
      if (eventLayer && Number.isFinite(latitude) && Number.isFinite(longitude)) {
        const marker = window.L.circleMarker([latitude, longitude], {
          radius: Number.isFinite(magnitude) ? Math.max(5, Math.min(12, 4 + magnitude)) : 5,
          color: "#a33b2f",
          fillColor: "#dc735c",
          fillOpacity: 0.75,
          weight: 1.5,
        }).addTo(eventLayer);
        marker.on("click", () => selectEvent(feature, button));
        marker.bindTooltip(`M${Number.isFinite(magnitude) ? magnitude.toFixed(1) : "?"} · ${place}`);
      }
    });
  };

  const loadEvents = async () => {
    if (activeRequest) activeRequest.abort();
    const request = new AbortController();
    activeRequest = request;
    refreshButton.disabled = true;
    refreshButton.textContent = "Loading…";
    statusElement.textContent = "Loading reported events from the USGS FDSN catalog…";
    eventList.replaceChildren();
    const loading = document.createElement("li");
    loading.textContent = "Loading catalog events…";
    eventList.append(loading);
    eventCount.textContent = "Loading";
    if (eventLayer) eventLayer.clearLayers();

    const days = Number(periodControl.value);
    const minimumMagnitude = Number(magnitudeControl.value);
    const startTime = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const parameters = new URLSearchParams({
      format: "geojson",
      starttime: startTime,
      minmagnitude: String(minimumMagnitude),
      minlatitude: String(region.minlatitude),
      maxlatitude: String(region.maxlatitude),
      minlongitude: String(region.minlongitude),
      maxlongitude: String(region.maxlongitude),
      orderby: "time",
      limit: "500",
    });

    try {
      const response = await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?${parameters.toString()}`, {
        headers: { Accept: "application/geo+json, application/json" },
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`USGS catalog returned HTTP ${response.status}`);
      const data = await response.json();
      if (!data || !Array.isArray(data.features)) throw new Error("USGS catalog response was not valid GeoJSON");

      renderEvents(data.features);
      const retrievedAt = new Date();
      updatedElement.dateTime = retrievedAt.toISOString();
      updatedElement.textContent = retrievedAt.toLocaleString();
      statusElement.textContent = `USGS catalog results for ${days} days, minimum magnitude ${minimumMagnitude.toFixed(1)}. Reports are not an alert or prediction.`;
      refreshButton.textContent = "Refresh events";
    } catch (error) {
      if (error.name === "AbortError") return;
      if (activeRequest !== request) return;
      eventList.replaceChildren();
      const failure = document.createElement("li");
      failure.textContent = "Unable to load USGS earthquake events. Check your connection, then retry.";
      eventList.append(failure);
      eventCount.textContent = "Unavailable";
      eventDetails.replaceChildren();
      detailPrompt.textContent = "Event details are unavailable until the catalog can be loaded.";
      statusElement.textContent = "USGS catalog unavailable. No events or alerts are being shown; use Retry loading events to try again.";
      refreshButton.textContent = "Retry loading events";
      console.error("Unable to retrieve USGS earthquake catalog.", error);
    } finally {
      if (activeRequest === request) {
        refreshButton.disabled = false;
      }
    }
  };

  refreshButton.addEventListener("click", loadEvents);
  periodControl.addEventListener("change", loadEvents);
  magnitudeControl.addEventListener("change", loadEvents);
  loadEvents();
}
