// AgriMitra 360° — Crop Water, Temperature & Agronomy Calculation Engine
// Based on: Paddy (Rice) Field Management & Tomato Field Management specifications

const ACRE_TO_M2 = 4046.86;
const DEFAULT_FLOW_LPM = 42;

const PADDY_VARIETIES = [
    { id: 'BPT-3291', name: 'Sona Masuri (BPT-3291)', durationDays: 135, source: 'AP Seeds' },
    { id: 'BPT-5204', name: 'Samba Mashuri (BPT-5204)', durationDays: 145, source: 'AP Seeds' },
    { id: 'MTU-7029', name: 'Swarna (MTU-7029)', durationDays: 150, source: 'AP Seeds' },
    { id: 'ARIJALA', name: 'Arijala (Local Landrace)', durationDays: 130, source: 'Farmer / Local' },
    { id: 'BONDALU', name: 'Bondalu (Local Landrace)', durationDays: 135, source: 'Farmer / Local' }
];

const TOMATO_VARIETIES = [
    { id: 'ARKA-RAKSHAK', name: 'Arka Rakshak (Hybrid)', habit: 'Semi-determinate', durationDays: 120 },
    { id: 'PUSA-RUBY', name: 'Pusa Ruby', habit: 'Indeterminate', durationDays: 115 },
    { id: 'LOCAL-HYBRID', name: 'Local Hybrid / Desi', habit: 'Determinate', durationDays: 105 },
    { id: 'CHERRY', name: 'Cherry Tomato', habit: 'Indeterminate', durationDays: 130 }
];

function getPaddyStageRule(stageStr = '') {
    const s = String(stageStr).toLowerCase();
    if (s.includes('transplant') || s.includes('sowing') || s.includes('nursery')) {
        return {
            stageKey: 'establishment',
            label: 'Transplanting & Establishment',
            targetDepthMm: 15,
            targetPondCm: '1–2 cm',
            awdAllowed: false,
            criticalLock: true,
            minMoisturePct: 60,
            safeMaxMoisturePct: 85,
            kc: 1.05,
            guidance: 'Maintain shallow 1–2 cm water/mud; avoid deep submergence of young seedlings.'
        };
    }
    if (s.includes('tillering') || s.includes('vegetative')) {
        return {
            stageKey: 'tillering',
            label: 'Active Tillering',
            targetDepthMm: 25,
            targetPondCm: '2–3 cm (or Safe AWD 15 cm tube -> 5 cm refill)',
            awdAllowed: true,
            criticalLock: false,
            minMoisturePct: 55,
            safeMaxMoisturePct: 86,
            kc: 1.10,
            guidance: 'AP RARS: 2–3 cm shallow water. Safe AWD allowed (irrigate when tube drops 15 cm below surface).'
        };
    }
    if (s.includes('panicle') || s.includes('flowering') || s.includes('heading')) {
        return {
            stageKey: 'flowering',
            label: 'Panicle Initiation & Flowering (Critical)',
            targetDepthMm: 50,
            targetPondCm: '~5 cm (Protected Window)',
            awdAllowed: false,
            criticalLock: true,
            minMoisturePct: 65,
            safeMaxMoisturePct: 88,
            kc: 1.20,
            guidance: 'Critical reproductive window: keep ~5 cm shallow ponding; AWD drying is locked.'
        };
    }
    if (s.includes('milk') || s.includes('grain') || s.includes('filling')) {
        return {
            stageKey: 'grain_fill',
            label: 'Milk & Grain Filling',
            targetDepthMm: 30,
            targetPondCm: '2–5 cm',
            awdAllowed: false,
            criticalLock: false,
            minMoisturePct: 55,
            safeMaxMoisturePct: 84,
            kc: 1.05,
            guidance: 'Maintain steady moisture without drought stress during grain filling.'
        };
    }
    return {
        stageKey: 'maturity',
        label: 'Maturity & Pre-Harvest Drain',
        targetDepthMm: 0,
        targetPondCm: '0 cm (Drain 7–10 days before harvest)',
        awdAllowed: false,
        criticalLock: false,
        minMoisturePct: 30,
        safeMaxMoisturePct: 65,
        kc: 0.70,
        guidance: 'Drain field 7–10 days before harvest for uniform ripening.'
    };
}

function getTomatoStageRule(stageStr = '') {
    const s = String(stageStr).toLowerCase();
    if (s.includes('sowing') || s.includes('sapling') || s.includes('establishment') || s.includes('nursery')) {
        return {
            stageKey: 'establishment',
            label: 'Sapling Establishment (0–14 DAT)',
            baseMmPerDay: 1.5,
            nhbRangeMm: '1–2 mm/day',
            kc: 0.50,
            minMoisturePct: 40,
            safeMaxMoisturePct: 72,
            criticalLock: false,
            guidance: 'Keep root ball moist, never waterlogged (NHB ref: 1–2 mm/day).'
        };
    }
    if (s.includes('vegetative') || s.includes('growth')) {
        return {
            stageKey: 'vegetative',
            label: 'Vegetative Growth (15–30 DAT)',
            baseMmPerDay: 2.5,
            nhbRangeMm: '2–3 mm/day',
            kc: 0.75,
            minMoisturePct: 42,
            safeMaxMoisturePct: 75,
            criticalLock: false,
            guidance: 'Steady drip moisture as canopy and root zone expand (2–3 mm/day).'
        };
    }
    if (s.includes('flowering') || s.includes('flower')) {
        return {
            stageKey: 'flowering',
            label: 'Flowering & Fruit Set (31–60 DAT)',
            baseMmPerDay: 3.8,
            nhbRangeMm: '3.5–4.0 mm/day',
            kc: 1.05,
            minMoisturePct: 48,
            safeMaxMoisturePct: 78,
            criticalLock: true,
            guidance: 'Sensitive flowering stage: avoid moisture stress & heat spikes >33°C.'
        };
    }
    if (s.includes('enlargement') || s.includes('fruit') || s.includes('boll') || s.includes('grain')) {
        return {
            stageKey: 'fruit_enlargement',
            label: 'Fruit Enlargement (61–80 DAT)',
            baseMmPerDay: 4.8,
            nhbRangeMm: '4.0–5.5 mm/day',
            kc: 1.15,
            minMoisturePct: 50,
            safeMaxMoisturePct: 78,
            criticalLock: true,
            guidance: 'Peak water demand (4.0–5.5 mm/day). Avoid sudden heavy watering after dry spells to prevent fruit cracking.'
        };
    }
    return {
        stageKey: 'ripening',
        label: 'Maturation & Ripening (81+ DAT)',
        baseMmPerDay: 3.2,
        nhbRangeMm: '3.0–4.0 mm/day',
        kc: 0.85,
        minMoisturePct: 38,
        safeMaxMoisturePct: 70,
        criticalLock: false,
        guidance: 'Gradually moderate watering (3.0–4.0 mm/day) for firmer fruit & better Brix.'
    };
}

/**
 * Estimates reference evapotranspiration (ETo mm/day) from live temperature & humidity
 * when weather/ETo station data is unavailable.
 */
function estimateEToFromSensors(tempC, humidityPct) {
    const hasTemp = typeof tempC === 'number' && !Number.isNaN(tempC) && tempC > 0;
    const hasHum = typeof humidityPct === 'number' && !Number.isNaN(humidityPct) && humidityPct > 0;
    if (!hasTemp) {
        return { etoMmDay: 4.2, source: 'Seasonal AP Baseline (No live DHT11)' };
    }
    // Lightweight empirical Hargreaves/VPD-inspired approximation around 25-38°C
    const humFactor = hasHum ? Math.max(0.75, Math.min(1.25, 1.35 - (humidityPct / 140))) : 1.0;
    const baseEto = Math.max(2.2, Math.min(7.5, (0.17 * tempC - 0.3) * humFactor));
    return {
        etoMmDay: Math.round(baseEto * 10) / 10,
        source: `Sensor-adjusted ETo (${tempC}°C${hasHum ? `, ${humidityPct}% RH` : ''})`
    };
}

/**
 * Computes full crop-specific water, temperature, and excess-watering safeguard intelligence.
 */
function evaluateCropAgronomy({
    crop = 'Rice / Paddy',
    stage = 'Flowering Stage',
    acres = 1,
    soilPercent = null,
    temperature = null,
    humidity = null,
    pump = 'OFF',
    controlMode = 'MANUAL',
    todayLiters = 0,
    runtimeTodaySec = 0,
    flowLpm = DEFAULT_FLOW_LPM,
    rainShield = false,
    establishmentMethod = 'Transplanted',
    awdEnabled = false
}) {
    const isTomato = String(crop).toLowerCase().includes('tomato');
    const areaAcres = Math.max(0.1, Number(acres) || 1);
    const areaM2 = Math.round(areaAcres * ACRE_TO_M2);
    const safeFlowLpm = Math.max(5, Number(flowLpm) || DEFAULT_FLOW_LPM);

    const tempVal = (temperature !== null && temperature !== undefined && !Number.isNaN(Number(temperature)))
        ? Number(temperature)
        : null;
    const humVal = (humidity !== null && humidity !== undefined && !Number.isNaN(Number(humidity)))
        ? Number(humidity)
        : null;
    const soilVal = (soilPercent !== null && soilPercent !== undefined && !Number.isNaN(Number(soilPercent)))
        ? Number(soilPercent)
        : null;

    const { etoMmDay, source: etoSource } = estimateEToFromSensors(tempVal, humVal);

    let tempProfile;
    let waterPlan;
    let stageRule;
    let recommendedThresholdPct;

    if (isTomato) {
        stageRule = getTomatoStageRule(stage);
        const etcMmDay = Math.round(etoMmDay * stageRule.kc * 10) / 10;
        const blendedNetMm = Math.round(((etcMmDay + stageRule.baseMmPerDay) / 2) * 10) / 10;
        const efficiency = 0.9; // 90% drip irrigation efficiency
        const effectiveRainMm = rainShield ? 3.0 : 0;
        const grossDepthMm = Math.max(0, Math.round(((blendedNetMm - effectiveRainMm) / efficiency) * 10) / 10);
        const dailyTargetLiters = Math.round(grossDepthMm * areaM2);
        const dailyTargetM3 = Math.round((dailyTargetLiters / 1000) * 100) / 100;
        const estimatedRuntimeMin = Math.round(dailyTargetLiters / safeFlowLpm);

        // Temperature assessment for Tomato (Optimal: 21-28°C)
        let tempStatus = 'Waiting for sensor';
        let tempAdvisory = 'Optimal Tomato range is 21–28°C. High heat (>33°C) triggers blossom drop & higher ETc.';
        let tempAdjustmentPct = 0;
        if (tempVal !== null) {
            if (tempVal > 33) {
                tempStatus = 'Heat Stress (>33°C)';
                tempAdvisory = `Live ${tempVal}°C exceeds optimal 21–28°C: increased ETc demand (+5% moisture target) & blossom-drop risk.`;
                tempAdjustmentPct = 5;
            } else if (tempVal < 15) {
                tempStatus = 'Cold Stress (<15°C)';
                tempAdvisory = `Live ${tempVal}°C is below 15°C: reduced root uptake; avoid over-watering.`;
                tempAdjustmentPct = -5;
            } else {
                tempStatus = 'Optimal (21–28°C)';
                tempAdvisory = `Live ${tempVal}°C is ideal for Tomato root uptake and fruit set.`;
            }
        }

        recommendedThresholdPct = Math.max(25, Math.min(72, stageRule.minMoisturePct + tempAdjustmentPct));

        tempProfile = {
            crop: 'Tomato',
            optimalRangeC: '21–28°C',
            heatStressC: 33,
            coldStressC: 15,
            liveTempC: tempVal,
            status: tempStatus,
            advisory: tempAdvisory
        };

        waterPlan = {
            crop: 'Tomato',
            method: 'Drip / Root-Zone Irrigation',
            stageLabel: stageRule.label,
            nhbReferenceMmDay: stageRule.nhbRangeMm,
            etoMmDay,
            kc: stageRule.kc,
            etcMmDay,
            netDepthMm: blendedNetMm,
            grossDepthMm,
            depthCm: Math.round((grossDepthMm / 10) * 100) / 100,
            areaAcres,
            areaM2,
            dailyTargetLiters,
            dailyTargetM3,
            estimatedRuntimeMin,
            flowLpm: safeFlowLpm,
            safeMaxMoisturePct: stageRule.safeMaxMoisturePct,
            recommendedThresholdPct,
            criticalLock: stageRule.criticalLock,
            awdAllowed: false,
            etoSource,
            guidance: stageRule.guidance
        };
    } else {
        // Rice / Paddy
        stageRule = getPaddyStageRule(stage);
        const etcMmDay = Math.round(etoMmDay * stageRule.kc * 10) / 10;
        const percolationMm = 3.0; // Typical puddled paddy percolation allowance
        const effectiveRainMm = rainShield ? 5.0 : 0;
        const netFieldNeedMm = stageRule.targetDepthMm > 0
            ? Math.max(0, Math.round((etcMmDay + percolationMm - effectiveRainMm) * 10) / 10)
            : 0;
        const refillDepthMm = stageRule.targetDepthMm;
        const dailyTargetLiters = Math.round(netFieldNeedMm * areaM2);
        const stageRefillLiters = Math.round(refillDepthMm * areaM2);
        const dailyTargetM3 = Math.round((dailyTargetLiters / 1000) * 100) / 100;
        const estimatedRuntimeMin = Math.round(dailyTargetLiters / safeFlowLpm);

        // Temperature assessment for Paddy (Optimal: 20-32°C)
        let tempStatus = 'Waiting for sensor';
        let tempAdvisory = 'Optimal Paddy range is 20–32°C. Heat >35°C during flowering increases spikelet sterility risk.';
        let tempAdjustmentPct = 0;
        if (tempVal !== null) {
            if (tempVal > 35) {
                tempStatus = 'Heat Stress (>35°C)';
                tempAdvisory = `Live ${tempVal}°C exceeds 35°C: keep shallow ponding (~5 cm) to buffer canopy temperature.`;
                tempAdjustmentPct = 5;
            } else if (tempVal < 18) {
                tempStatus = 'Cool Stress (<18°C)';
                tempAdvisory = `Live ${tempVal}°C is below 18°C: slower tillering & lower evaporation.`;
                tempAdjustmentPct = -4;
            } else {
                tempStatus = 'Optimal (20–32°C)';
                tempAdvisory = `Live ${tempVal}°C is favorable for Paddy growth and tillering.`;
            }
        }

        recommendedThresholdPct = stageRule.stageKey === 'maturity'
            ? 28
            : Math.max(30, Math.min(75, stageRule.minMoisturePct + tempAdjustmentPct));

        tempProfile = {
            crop: 'Rice / Paddy',
            optimalRangeC: '20–32°C',
            heatStressC: 35,
            coldStressC: 18,
            liveTempC: tempVal,
            status: tempStatus,
            advisory: tempAdvisory
        };

        waterPlan = {
            crop: 'Rice / Paddy',
            method: awdEnabled && stageRule.awdAllowed ? 'Safe AWD (15 cm tube -> 5 cm refill)' : `${establishmentMethod} • ${stageRule.targetPondCm}`,
            stageLabel: stageRule.label,
            targetPondCm: stageRule.targetPondCm,
            etoMmDay,
            kc: stageRule.kc,
            etcMmDay,
            netDepthMm: netFieldNeedMm,
            grossDepthMm: refillDepthMm,
            depthCm: Math.round((refillDepthMm / 10) * 10) / 10,
            areaAcres,
            areaM2,
            dailyTargetLiters,
            stageRefillLiters,
            dailyTargetM3,
            estimatedRuntimeMin,
            flowLpm: safeFlowLpm,
            safeMaxMoisturePct: stageRule.safeMaxMoisturePct,
            recommendedThresholdPct,
            criticalLock: stageRule.criticalLock,
            awdAllowed: stageRule.awdAllowed,
            awdActive: Boolean(awdEnabled && stageRule.awdAllowed && !stageRule.criticalLock),
            etoSource,
            guidance: stageRule.guidance
        };
    }

    // Excess Watering & Waterlogging Safeguard Check
    const maxSafeDailyLiters = Math.max(500, Math.round(waterPlan.dailyTargetLiters * 1.25));
    const isAutoMode = controlMode === 'AUTO' || controlMode === 'AI';
    const overMoisture = soilVal !== null && soilVal > waterPlan.safeMaxMoisturePct;
    const overVolume = waterPlan.dailyTargetLiters > 0 && todayLiters > maxSafeDailyLiters;
    const maxRuntimeSec = Math.max(900, (waterPlan.estimatedRuntimeMin || 30) * 60 + 600);
    const overRuntime = pump === 'ON' && runtimeTodaySec > maxRuntimeSec;

    let excessWaterAlert = {
        active: false,
        severity: 'none',
        title: '',
        message: '',
        reason: '',
        autoStopped: false
    };

    if (overMoisture || overVolume || overRuntime) {
        const reasons = [];
        if (overMoisture) reasons.push(`soil moisture (${soilVal}%) exceeds safe limit (${waterPlan.safeMaxMoisturePct}%)`);
        if (overVolume) reasons.push(`today's water (${Math.round(todayLiters)} L) exceeds safe daily cap (${maxSafeDailyLiters} L)`);
        if (overRuntime) reasons.push(`pump runtime exceeded safe cutoff`);

        excessWaterAlert = {
            active: true,
            severity: isAutoMode ? 'critical' : 'warning',
            title: isAutoMode ? 'Excess Watering Detected — Auto-Stopped!' : 'Excess Watering Alert!',
            message: isAutoMode
                ? `AUTO Mode stopped the pump because ${reasons.join(' and ')} for ${waterPlan.crop}.`
                : `Warning: ${reasons.join(' and ')} for ${waterPlan.crop}. Stop pump to avoid root waterlogging.`,
            reason: reasons.join('; '),
            autoStopped: isAutoMode && pump === 'ON'
        };
    }

    return {
        tempProfile,
        waterPlan,
        excessWaterAlert
    };
}

module.exports = {
    ACRE_TO_M2,
    PADDY_VARIETIES,
    TOMATO_VARIETIES,
    evaluateCropAgronomy
};
