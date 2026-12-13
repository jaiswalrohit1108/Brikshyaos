const NARC_CROP_MAP = "https://soil.narc.gov.np/crop/cropmap/";
const NARC_AGROMET_BULLETINS = "https://narc.gov.np/index.php/publication/agromet-bulletin";

const cropGuides = {
  Rice: {
    source: "https://soil.narc.gov.np/crop/bmp/ricebmp/",
    title: "Rice Best Management Practice · NARC",
    plantingWindow: "NARC describes Baisakh/Jestha nursery preparation (approximately mid-April to mid-June); local transplanting dates vary with elevation, variety, water and field conditions.",
  },
  Wheat: {
    source: "https://soil.narc.gov.np/crop/bmp/wheatbmp/",
    title: "Wheat Best Management Practice · NARC",
    plantingWindow: "A district- and elevation-specific planting window is not available from the connected sources.",
  },
  Maize: {
    source: "https://soil.narc.gov.np/crop/bmp/maizebmp/",
    title: "Maize Best Management Practice · NARC",
    plantingWindow: "A district- and elevation-specific planting window is not available from the connected sources.",
  },
  Tomato: {
    source: "https://soil.narc.gov.np/crop/bmp/tomatobmp/",
    title: "Tomato Best Management Practice · NARC",
    plantingWindow: "A district- and elevation-specific planting window is not available from the connected sources.",
  },
  Millet: { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
  Potato: { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
  Mustard: { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
  Lentils: { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
  Vegetables: { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
  "Other / locally supported crop": { source: NARC_CROP_MAP, title: "NARC crop-map directory (layer coverage varies)" },
};

function validNumber(value) {
  const number = Number(value);
  return value !== null && value !== "" && Number.isFinite(number) ? number : null;
}

export function buildAgricultureRecommendation({ crop, location, weather, now = new Date() }) {
  const guide = cropGuides[crop];
  if (!guide) throw new TypeError("Choose a supported crop.");
  if (!location || validNumber(location.latitude) === null || validNumber(location.longitude) === null) {
    throw new TypeError("Choose a Nepal location before requesting crop guidance.");
  }

  const elevation = validNumber(weather?.weather?.elevation);
  const forecast = Array.isArray(weather?.weather?.forecast) ? weather.weather.forecast : [];
  const historical = Array.isArray(weather?.weather?.historical) ? weather.weather.historical : [];
  const latestDate = weather?.weather?.fetchedAt || weather?.fetchedAt || null;
  const month = now.getMonth();
  const dayOfMonth = now.getDate();
  const withinRiceNurseryPeriod = crop === "Rice"
    && ((month === 3 && dayOfMonth >= 14) || month === 4 || (month === 5 && dayOfMonth <= 15));
  const windowStatus = crop === "Rice"
    ? (withinRiceNurseryPeriod
      ? "The national nursery-preparation period overlaps the current month; this does not confirm suitability at this elevation or field."
      : "The cited nursery-preparation period is not current; confirm local crop calendars before planning.")
    : guide.plantingWindow;
  const conditions = [];
  const weatherRisks = [
    "Forecast values are model estimates, not field measurements or official DHM warnings.",
    "Soil moisture, drainage, slope, irrigation access and crop stage are not measured here.",
  ];
  if (forecast.length) {
    const rainValues = forecast.map(day => validNumber(day.rainfallMm)).filter(value => value !== null);
    const wettestDay = forecast.reduce((wettest, day) => {
      const rainfall = validNumber(day.rainfallMm);
      return rainfall !== null && (!wettest || rainfall > wettest.rainfallMm) ? { date: day.date, rainfallMm: rainfall } : wettest;
    }, null);
    const temperatureValues = forecast.flatMap(day => [
      validNumber(day.minimumTemperatureC),
      validNumber(day.maximumTemperatureC),
    ]).filter(value => value !== null);
    if (rainValues.length) conditions.push(`7-day model rainfall range: ${Math.min(...rainValues).toFixed(1)}–${Math.max(...rainValues).toFixed(1)} mm/day.`);
    if (temperatureValues.length) conditions.push(`7-day model temperature range: ${Math.min(...temperatureValues).toFixed(1)}–${Math.max(...temperatureValues).toFixed(1)} °C.`);
    if (wettestDay) weatherRisks.push(`The model's highest daily rainfall is ${wettestDay.rainfallMm.toFixed(1)} mm on ${wettestDay.date}; runoff or waterlogging depends on local slope and drainage, so this is not an alert.`);
  }

  return {
    status: "Insufficient information",
    crop,
    locationName: location.name || "Selected Nepal location",
    elevationM: elevation,
    recommendedCrops: [],
    suitability: "The available sources do not provide a verified crop-by-crop recommendation for this exact municipality, elevation and field. The NARC crop map can be inspected for mapped layers where available.",
    plantingWindow: windowStatus,
    supportingConditions: conditions.length ? conditions : ["No current location forecast is available; weather conditions were not inferred."],
    weatherRisks,
    irrigation: "Check root-zone moisture and local water availability. Do not irrigate or delay planting from a general forecast alone.",
    soilAndAltitude: [
      elevation === null ? "Location elevation was not returned by the weather source." : `Model elevation: ${elevation.toFixed(0)} m above sea level; this is not a field survey.`,
      "No soil test, slope survey, or local crop-suitability assessment is connected.",
    ],
    precautions: [
      "Confirm the planting window and variety with the nearest Agriculture Knowledge Centre or municipal agriculture service.",
      "Check the latest DHM bulletin and actual soil moisture before field work.",
      "Treat NARC map colors as regional screening, not a guarantee of yield or farm-level suitability.",
    ],
    bestPlantingDay: null,
    bestPlantingDayReason: "No day is selected because verified crop-specific weather thresholds and field soil-moisture data are unavailable.",
    source: { title: guide.title, url: guide.source },
    mapSource: { title: "NARC crop suitability map", url: NARC_CROP_MAP },
    advisorySource: { title: "NARC Agro-met Advisory Bulletins", url: NARC_AGROMET_BULLETINS },
    historicalDaysAvailable: historical.length,
    forecastDaysAvailable: forecast.length,
    generatedAt: now.toISOString(),
    sourceUpdatedAt: null,
    lastUpdatedAt: latestDate,
    weatherDataStale: weather?.weather?.stale === true,
  };
}
