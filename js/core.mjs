export function getAgricultureAdvice(rainfallMm, soilMoisturePercent = null) {
  const rain = Number(rainfallMm);
  const moisture = soilMoisturePercent === null ? null : Number(soilMoisturePercent);
  if (!Number.isFinite(rain) || rain < 0) throw new TypeError("Rainfall must be a non-negative number.");
  if (moisture !== null && (!Number.isFinite(moisture) || moisture < 0 || moisture > 100)) {
    throw new TypeError("Soil moisture must be between 0 and 100 percent.");
  }

  if (rain >= 25) {
    return {
      level: "heavy-rain",
      recommendation: "Delay irrigation for 24–48 hours. Check field drainage and watch for waterlogging.",
      reason: "This sample scenario indicates substantial rainfall.",
    };
  }
  if (rain >= 5) {
    return {
      level: "some-rain",
      recommendation: "Check soil moisture before irrigating. Clear small channels so excess water can drain.",
      reason: "This sample scenario indicates some rainfall.",
    };
  }
  if (moisture !== null && moisture >= 60) {
    return {
      level: "dry-forecast-moist-soil",
      recommendation: "Rain is low in this sample scenario, but the soil reading is moist. Recheck the crop root zone before adding water.",
      reason: "A dry forecast does not necessarily mean the soil needs irrigation.",
    };
  }
  return {
    level: "dry",
    recommendation: "If the crop root zone is dry, consider a measured morning irrigation and recheck local conditions.",
    reason: "This sample scenario indicates little rainfall; confirm with a local forecast and field observation.",
  };
}

export function calculateEnergySavings(monthlyKwh, rateNprPerKwh, savingPercent) {
  const usage = Number(monthlyKwh);
  const rate = Number(rateNprPerKwh);
  const percent = Number(savingPercent);
  if (!Number.isFinite(usage) || usage < 0) throw new TypeError("Monthly electricity use must be zero or more.");
  if (!Number.isFinite(rate) || rate < 0) throw new TypeError("The example rate must be zero or more.");
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new TypeError("Savings must be between 0 and 100 percent.");

  const monthlyCostNpr = usage * rate;
  const savedKwh = usage * percent / 100;
  const savingsNpr = monthlyCostNpr * percent / 100;
  return {
    monthlyCostNpr: round2(monthlyCostNpr),
    savedKwh: round2(savedKwh),
    savingsNpr: round2(savingsNpr),
    projectedCostNpr: round2(monthlyCostNpr - savingsNpr),
  };
}

export function calculateNeaDomesticBill(monthlyKwh, tariffConfig) {
  const usage = Number(monthlyKwh);
  if (!Number.isFinite(usage) || usage < 0) throw new TypeError("Monthly electricity use must be zero or more.");
  const minimumCharge = Number(tariffConfig?.minimumCharge ?? 0);
  const slabs = tariffConfig?.slabs;
  if (!Array.isArray(slabs) || !slabs.length) throw new TypeError("A tariff configuration is required.");

  let remaining = usage;
  let energyCharge = 0;
  const breakdown = [];
  for (const slab of slabs) {
    if (remaining <= 0) break;
    const from = Number(slab.from);
    const to = Number(slab.to);
    const size = from === 0 ? to : Math.max(0, to - from + 1);
    const units = Math.min(remaining, size);
    if (units > 0) {
      const cost = units * Number(slab.rate);
      energyCharge += cost;
      breakdown.push({ units: round2(units), rate: Number(slab.rate), cost: round2(cost), label: `${from}-${to} kWh` });
      remaining -= units;
    }
  }
  if (remaining > 0) throw new TypeError("The tariff slabs do not cover the entered consumption.");
  const baseCharge = usage <= Number(tariffConfig.minimumKwh || 20) ? minimumCharge : energyCharge;
  return {
    monthlyKwh: round2(usage),
    minimumCharge: round2(minimumCharge),
    energyCharge: round2(energyCharge),
    baseCharge: round2(baseCharge),
    breakdown,
  };
}

export function createReportRecord(input) {
  const type = String(input?.type ?? "").trim();
  const location = String(input?.location ?? "").trim();
  const description = String(input?.description ?? "").trim();
  if (!type) throw new TypeError("Choose a report category.");
  if (location.length < 2) throw new TypeError("Enter a location.");
  if (description.length < 10) throw new TypeError("Add at least 10 characters describing the issue.");

  const latitude = input.latitude === "" || input.latitude == null ? null : Number(input.latitude);
  const longitude = input.longitude === "" || input.longitude == null ? null : Number(input.longitude);
  if ((latitude !== null && !Number.isFinite(latitude)) || (longitude !== null && !Number.isFinite(longitude))) {
    throw new TypeError("Map coordinates must be valid numbers.");
  }
  if ((latitude === null) !== (longitude === null)) throw new TypeError("Both map coordinates are required together.");
  if (latitude !== null && (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)) {
    throw new TypeError("Map coordinates are outside valid ranges.");
  }

  return {
    id: String(input.id || `${Date.now()}`),
    type,
    location,
    description,
    createdAt: String(input.createdAt || new Date().toISOString()),
    latitude,
    longitude,
    photo: typeof input.photo === "string" ? input.photo : null,
  };
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
