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
  const slabs = tariffConfig?.slabs;
  const serviceCharges = tariffConfig?.serviceCharges;
  if (!Array.isArray(slabs) || !slabs.length || !Array.isArray(serviceCharges) || !serviceCharges.length) {
    throw new TypeError("A tariff configuration with energy and service-charge slabs is required.");
  }

  let remaining = usage;
  let energyCharge = 0;
  let previousUpper = 0;
  const breakdown = [];
  for (const slab of slabs) {
    if (remaining <= 0) break;
    const to = slab.to == null ? null : Number(slab.to);
    const from = Number(slab.from ?? previousUpper);
    if (to !== null && (!Number.isFinite(to) || to <= previousUpper)) throw new TypeError("Tariff energy slabs must have increasing usage limits.");
    const size = to === null ? remaining : to - previousUpper;
    const units = Math.min(remaining, size);
    if (units > 0) {
      const standardRate = Number(slab.rate);
      const lifelineRate = slab.lifelineRate == null ? null : Number(slab.lifelineRate);
      const rate = usage > Number(tariffConfig.lifelineThresholdKwh ?? Infinity) && lifelineRate !== null
        ? lifelineRate
        : standardRate;
      if (!Number.isFinite(rate) || rate < 0) throw new TypeError("Tariff rates must be non-negative numbers.");
      const cost = units * rate;
      energyCharge += cost;
      breakdown.push({ units: round2(units), rate, cost: round2(cost), label: `${from}-${to == null ? "above" : to} kWh` });
      remaining -= units;
    }
    if (to !== null) previousUpper = to;
  }
  if (remaining > 0) throw new TypeError("The tariff slabs do not cover the entered consumption.");
  const serviceSlab = serviceCharges.find(slab => slab.maxKwh == null || usage <= Number(slab.maxKwh));
  if (!serviceSlab || !Number.isFinite(Number(serviceSlab.amount)) || Number(serviceSlab.amount) < 0) {
    throw new TypeError("The tariff service-charge slabs do not cover the entered consumption.");
  }
  const serviceCharge = Number(serviceSlab.amount);
  const totalCharge = energyCharge + serviceCharge;
  return {
    monthlyKwh: round2(usage),
    minimumCharge: round2(serviceCharge),
    serviceCharge: round2(serviceCharge),
    energyCharge: round2(energyCharge),
    baseCharge: round2(totalCharge),
    totalCharge: round2(totalCharge),
    breakdown,
  };
}

export function calculateApplianceUsage(appliances) {
  if (!Array.isArray(appliances) || appliances.length > 30) {
    throw new TypeError("Provide up to 30 appliance estimates.");
  }
  const items = appliances.map((appliance, index) => {
    const name = String(appliance?.name ?? "").trim().slice(0, 60) || `Appliance ${index + 1}`;
    const watts = Number(appliance?.watts);
    const quantity = Number(appliance?.quantity);
    const hoursPerDay = Number(appliance?.hoursPerDay);
    if (!Number.isFinite(watts) || watts < 0 || watts > 100000) {
      throw new TypeError("Appliance watts must be between 0 and 100,000.");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      throw new TypeError("Appliance quantity must be an integer between 1 and 1,000.");
    }
    if (!Number.isFinite(hoursPerDay) || hoursPerDay < 0 || hoursPerDay > 24) {
      throw new TypeError("Appliance hours per day must be between 0 and 24.");
    }
    const dailyKwh = watts * quantity * hoursPerDay / 1000;
    return {
      name,
      watts,
      quantity,
      hoursPerDay,
      dailyKwh: round2(dailyKwh),
      weeklyKwh: round2(dailyKwh * 7),
      monthlyKwh: round2(dailyKwh * 30),
    };
  });
  const dailyKwh = items.reduce((total, item) => total + item.watts * item.quantity * item.hoursPerDay / 1000, 0);
  if (dailyKwh * 30 > 100000) throw new TypeError("Combined monthly estimate must be 100,000 kWh or less.");
  return {
    dailyKwh: round2(dailyKwh),
    weeklyKwh: round2(dailyKwh * 7),
    monthlyKwh: round2(dailyKwh * 30),
    appliances: items,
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
