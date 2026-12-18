// AgriMitra 360° - IoT Irrigation Controller
const mongoose = require('mongoose');
const Telemetry = require('../models/Telemetry');
const { evaluateCropAgronomy } = require('../services/cropAgronomyEngine');

// Fast in-memory state for low-latency ESP32 polling and UI updates
// Sensor values stay null until real UNO telemetry arrives (never fabricate fake sensor values)
const memoryTelemetryHistory = [];
const deviceState = {
    hasRealTelemetry: false,
    telemetry: {
        system: 'ON',
        unoConnected: false,
        soilPercent: null,
        soilRaw: null,
        temperature: null,
        humidity: null,
        pump: 'OFF',
        mode: 'MANUAL'
    },
    device: {
        deviceId: 'irrigation-01',
        status: 'OFFLINE',
        unoConnected: false,
        lastCommunication: new Date(0).toISOString(),
        lastUnoCommunication: null
    },
    automation: {
        controlMode: 'MANUAL', // 'MANUAL' | 'AUTO' | 'AI'
        aiMode: false,
        enabled: false,
        threshold: 35,
        thresholdRaw: 753,
        rainForecast: false,
        rainShield: false,
        crop: 'Rice / Paddy',
        stage: 'Flowering Stage',
        acres: 1,
        variety: 'Sona Masuri (BPT-3291)',
        establishmentMethod: 'Transplanted',
        awdEnabled: false,
        aiDecision: 'Manual control active'
    },
    water: {
        todayLiters: 0,
        runtimeTodaySec: 0,
        flowLpm: 0,
        lastTickAt: Date.now()
    },
    commandQueue: [],
    pendingThresholdRaw: null,
    commandGraceUntil: 0
};

function pctToUnoRaw(pct) {
    const clamped = Math.max(5, Math.min(95, Number(pct) || 35));
    // Matches UNO: map(constrain(soil, 250, 1023), 1023, 250, 0, 100)
    return Math.round(1023 - ((clamped / 100) * (1023 - 250)));
}

function getAgronomySnapshot() {
    return evaluateCropAgronomy({
        crop: deviceState.automation.crop,
        stage: deviceState.automation.stage,
        acres: deviceState.automation.acres,
        soilPercent: deviceState.telemetry.soilPercent,
        temperature: deviceState.telemetry.temperature,
        humidity: deviceState.telemetry.humidity,
        pump: deviceState.telemetry.pump,
        controlMode: deviceState.automation.controlMode,
        todayLiters: deviceState.water.todayLiters,
        runtimeTodaySec: deviceState.water.runtimeTodaySec,
        flowLpm: deviceState.water.flowLpm || 42,
        rainShield: deviceState.automation.rainShield,
        establishmentMethod: deviceState.automation.establishmentMethod,
        awdEnabled: deviceState.automation.awdEnabled
    });
}

function computeAiThreshold() {
    const snap = getAgronomySnapshot();
    const recommended = snap.waterPlan.recommendedThresholdPct || 45;
    const raw = pctToUnoRaw(recommended);
    return { recommended, raw, snap };
}

function updateWaterCounters() {
    const now = Date.now();
    const dtSec = Math.max(0, Math.min(10, (now - deviceState.water.lastTickAt) / 1000));
    deviceState.water.lastTickAt = now;

    if (deviceState.telemetry.pump === 'ON') {
        deviceState.water.flowLpm = 42;
        deviceState.water.runtimeTodaySec += Math.round(dtSec);
        deviceState.water.todayLiters = Math.round((deviceState.water.todayLiters + (42 / 60) * dtSec) * 10) / 10;
    } else {
        deviceState.water.flowLpm = 0;
    }
}

/**
 * 1. ESP32 Telemetry Receiver (POST /api/device/telemetry)
 */
exports.handleDeviceTelemetry = async (req, res) => {
    try {
        const {
            deviceId,
            system,
            unoConnected,
            soilRaw,
            soilPercent,
            temperature,
            humidity,
            pump,
            mode
        } = req.body;

        const nowMs = Date.now();
        const isUnoLive = Boolean(unoConnected);
        const inGrace = nowMs < deviceState.commandGraceUntil;

        deviceState.device.deviceId = deviceId || 'irrigation-01';
        deviceState.device.status = 'ONLINE';
        deviceState.device.lastCommunication = new Date(nowMs).toISOString();
        deviceState.device.unoConnected = isUnoLive;
        deviceState.telemetry.unoConnected = isUnoLive;
        deviceState.telemetry.system = system || deviceState.telemetry.system;

        if (isUnoLive) {
            deviceState.hasRealTelemetry = true;
            deviceState.device.lastUnoCommunication = new Date(nowMs).toISOString();

            const parsedRaw = typeof soilRaw === 'number' ? soilRaw : parseInt(soilRaw, 10);
            const parsedPct = typeof soilPercent === 'number' ? soilPercent : parseInt(soilPercent, 10);
            const parsedTemp = typeof temperature === 'number' ? temperature : parseFloat(temperature);
            const parsedHum = typeof humidity === 'number' ? humidity : parseFloat(humidity);

            if (!Number.isNaN(parsedRaw) && parsedRaw >= 0 && parsedRaw <= 1023) {
                deviceState.telemetry.soilRaw = parsedRaw;
            }
            if (!Number.isNaN(parsedPct) && parsedPct >= 0 && parsedPct <= 100) {
                deviceState.telemetry.soilPercent = parsedPct;
            }
            if (!Number.isNaN(parsedTemp) && parsedTemp > 0 && parsedTemp < 80) {
                deviceState.telemetry.temperature = parsedTemp;
            }
            if (!Number.isNaN(parsedHum) && parsedHum > 0 && parsedHum <= 100) {
                deviceState.telemetry.humidity = parsedHum;
            }

            if (!inGrace) {
                if (pump === 'ON' || pump === 'OFF') {
                    deviceState.telemetry.pump = pump;
                }
                if (mode === 'AUTO' || mode === 'MANUAL' || mode === 'AI') {
                    const effectiveMode = deviceState.automation.aiMode && mode === 'AUTO' ? 'AI' : mode;
                    deviceState.telemetry.mode = effectiveMode;
                    deviceState.automation.controlMode = effectiveMode;
                    deviceState.automation.enabled = effectiveMode === 'AUTO' || effectiveMode === 'AI';
                }
            }

            // AI Mode dynamic threshold + Rain Shield enforcement
            if (deviceState.automation.aiMode) {
                if (deviceState.automation.rainForecast) {
                    deviceState.automation.rainShield = true;
                    deviceState.automation.aiDecision = 'Rain Forecast Shield active — watering deferred';
                    if (deviceState.telemetry.pump === 'ON' && !inGrace) {
                        deviceState.commandQueue.push('PUMP_OFF');
                        deviceState.telemetry.pump = 'OFF';
                    }
                } else {
                    deviceState.automation.rainShield = false;
                    const { recommended, raw } = computeAiThreshold();
                    if (raw !== deviceState.automation.thresholdRaw) {
                        deviceState.automation.threshold = recommended;
                        deviceState.automation.thresholdRaw = raw;
                        deviceState.pendingThresholdRaw = raw;
                        deviceState.commandQueue.push(`THRESH:${raw}`);
                    }
                    deviceState.automation.aiDecision = `AI Target: ${recommended}% (Raw <= ${raw}) for ${deviceState.automation.crop}`;
                }
            }

            updateWaterCounters();

            // Excess Watering & Waterlogging Safeguard in AUTO / AI Mode
            const agronomySnap = getAgronomySnapshot();
            if (
                agronomySnap.excessWaterAlert.active &&
                (deviceState.automation.controlMode === 'AUTO' || deviceState.automation.controlMode === 'AI') &&
                deviceState.telemetry.pump === 'ON' &&
                !inGrace
            ) {
                deviceState.commandQueue.push('PUMP_OFF');
                deviceState.telemetry.pump = 'OFF';
                deviceState.automation.aiDecision = agronomySnap.excessWaterAlert.message;
                console.log(`\x1b[33m[AUTO Safeguard]\x1b[0m ${agronomySnap.excessWaterAlert.message}`);
            }

            console.log(
                `\x1b[32m[ESP32 Telemetry]\x1b[0m Device: ${deviceState.device.deviceId} | Moisture: ${deviceState.telemetry.soilPercent}% (Raw: ${deviceState.telemetry.soilRaw}) | Temp: ${deviceState.telemetry.temperature}°C | Hum: ${deviceState.telemetry.humidity}% | Pump: ${deviceState.telemetry.pump} | Mode: ${deviceState.telemetry.mode}`
            );

            const entry = {
                deviceId: deviceState.device.deviceId,
                system: deviceState.telemetry.system,
                unoConnected: true,
                soilRaw: deviceState.telemetry.soilRaw ?? 0,
                soilPercent: deviceState.telemetry.soilPercent ?? 0,
                temperature: deviceState.telemetry.temperature ?? 0,
                humidity: deviceState.telemetry.humidity ?? 0,
                pump: deviceState.telemetry.pump,
                mode: deviceState.telemetry.mode,
                createdAt: new Date()
            };
            memoryTelemetryHistory.push(entry);
            if (memoryTelemetryHistory.length > 200) memoryTelemetryHistory.shift();

            if (mongoose.connection.readyState === 1) {
                Telemetry.create(entry).catch(err => console.warn('[Telemetry DB Notice]', err.message));
            }
        }

        return res.status(200).send('OK');
    } catch (error) {
        console.error('[Telemetry Error]', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * 2. ESP32 Command Fetcher (GET /api/device/command)
 */
exports.handleDeviceCommandPoll = (req, res) => {
    deviceState.device.status = 'ONLINE';
    deviceState.device.lastCommunication = new Date().toISOString();

    const cmd = deviceState.commandQueue.length > 0 ? deviceState.commandQueue.shift() : 'NONE';
    const response = { command: cmd };

    if (deviceState.pendingThresholdRaw !== null) {
        response.thresholdRaw = deviceState.pendingThresholdRaw;
        deviceState.pendingThresholdRaw = null;
    }

    if (cmd !== 'NONE' || response.thresholdRaw !== undefined) {
        console.log(`\x1b[36m[ESP32 Command Dispatched]\x1b[0m -> ${JSON.stringify(response)}`);
    }
    return res.json(response);
};

/**
 * 3. Status & Telemetry Query (GET /api/status, /api/device/status, /api/iot/status)
 */
exports.getDeviceStatus = (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const nowMs = Date.now();
    const lastCommMs = new Date(deviceState.device.lastCommunication).getTime();
    const isHardwareOnline = !Number.isNaN(lastCommMs) && (nowMs - lastCommMs) < 60000;

    const lastUnoMs = deviceState.device.lastUnoCommunication
        ? new Date(deviceState.device.lastUnoCommunication).getTime()
        : 0;
    const isUnoOnline = isHardwareOnline && lastUnoMs > 0 && (nowMs - lastUnoMs) < 15000;

    deviceState.device.status = isHardwareOnline ? 'ONLINE' : 'OFFLINE';
    deviceState.device.unoConnected = isUnoOnline;
    deviceState.telemetry.unoConnected = isUnoOnline;

    updateWaterCounters();
    const agronomy = getAgronomySnapshot();

    return res.json({
        success: true,
        isHardwareConnected: isHardwareOnline,
        unoConnected: isUnoOnline,
        hasRealTelemetry: deviceState.hasRealTelemetry,
        telemetry: deviceState.telemetry,
        device: deviceState.device,
        automation: deviceState.automation,
        water: deviceState.water,
        agronomy,
        config: {
            autoThreshold: deviceState.automation.threshold,
            rainShield: deviceState.automation.rainShield,
            mode: deviceState.automation.controlMode
        }
    });
};

/**
 * 4. Control Pump / Mode (POST /api/control, /api/device/control, /api/iot/control)
 */
exports.handleDeviceControl = (req, res) => {
    try {
        const { command, threshold, thresholdRaw, thresholdPercent, crop, stage, rainForecast } = req.body || {};
        if (!command || typeof command !== 'string') {
            return res.status(400).json({ success: false, message: 'Command is required.' });
        }

        if (crop) deviceState.automation.crop = String(crop);
        if (stage) deviceState.automation.stage = String(stage);
        if (typeof rainForecast === 'boolean') {
            deviceState.automation.rainForecast = rainForecast;
            deviceState.automation.rainShield = rainForecast;
        }

        const normalizedCmd = command.trim().toUpperCase();
        const isThreshCmd = /^THRESH:\d+$/.test(normalizedCmd);
        const allowed = ['PUMP_ON', 'PUMP_OFF', 'AUTO', 'AI_MODE', 'MANUAL', 'SET_THRESHOLD'];

        if (!allowed.includes(normalizedCmd) && !isThreshCmd) {
            return res.status(400).json({
                success: false,
                message: 'Invalid command. Must be PUMP_ON, PUMP_OFF, AUTO, AI_MODE, MANUAL, SET_THRESHOLD, or THRESH:<250..1000>.'
            });
        }

        deviceState.commandGraceUntil = Date.now() + 3000;

        if (normalizedCmd === 'PUMP_ON') {
            deviceState.commandQueue.push('PUMP_ON');
            deviceState.telemetry.pump = 'ON';
            deviceState.telemetry.mode = 'MANUAL';
            deviceState.automation.controlMode = 'MANUAL';
            deviceState.automation.aiMode = false;
            deviceState.automation.enabled = false;
            deviceState.automation.aiDecision = 'Manual pump override ON';
        } else if (normalizedCmd === 'PUMP_OFF') {
            deviceState.commandQueue.push('PUMP_OFF');
            deviceState.telemetry.pump = 'OFF';
            deviceState.telemetry.mode = 'MANUAL';
            deviceState.automation.controlMode = 'MANUAL';
            deviceState.automation.aiMode = false;
            deviceState.automation.enabled = false;
            deviceState.automation.aiDecision = 'Manual pump override OFF';
        } else if (normalizedCmd === 'AUTO') {
            deviceState.commandQueue.push('AUTO');
            deviceState.telemetry.mode = 'AUTO';
            deviceState.automation.controlMode = 'AUTO';
            deviceState.automation.aiMode = false;
            deviceState.automation.enabled = true;
            deviceState.automation.aiDecision = `Auto threshold active (${deviceState.automation.threshold}%)`;
        } else if (normalizedCmd === 'AI_MODE') {
            const { recommended, raw } = computeAiThreshold();
            deviceState.automation.controlMode = 'AI';
            deviceState.automation.aiMode = true;
            deviceState.automation.enabled = true;
            deviceState.automation.threshold = recommended;
            deviceState.automation.thresholdRaw = raw;
            deviceState.pendingThresholdRaw = raw;
            deviceState.telemetry.mode = 'AI';
            if (deviceState.automation.rainForecast) {
                deviceState.automation.rainShield = true;
                deviceState.automation.aiDecision = 'Rain Forecast Shield active — watering deferred';
                deviceState.commandQueue.push('PUMP_OFF');
                deviceState.telemetry.pump = 'OFF';
            } else {
                deviceState.automation.rainShield = false;
                deviceState.automation.aiDecision = `AI Mode: ${recommended}% target for ${deviceState.automation.crop}`;
                deviceState.commandQueue.push(`THRESH:${raw}`);
                deviceState.commandQueue.push('AUTO');
            }
        } else if (normalizedCmd === 'MANUAL') {
            deviceState.commandQueue.push('MANUAL');
            deviceState.telemetry.mode = 'MANUAL';
            deviceState.automation.controlMode = 'MANUAL';
            deviceState.automation.aiMode = false;
            deviceState.automation.enabled = false;
            deviceState.automation.aiDecision = 'Manual control active';
        } else if (normalizedCmd === 'SET_THRESHOLD') {
            const pct = threshold !== undefined ? Number(threshold) : (thresholdPercent !== undefined ? Number(thresholdPercent) : deviceState.automation.threshold);
            const raw = thresholdRaw !== undefined ? Number(thresholdRaw) : pctToUnoRaw(pct);
            const clampedRaw = Math.max(250, Math.min(1000, Math.round(raw)));
            deviceState.automation.threshold = Math.max(5, Math.min(95, Math.round(pct)));
            deviceState.automation.thresholdRaw = clampedRaw;
            deviceState.pendingThresholdRaw = clampedRaw;
            deviceState.commandQueue.push(`THRESH:${clampedRaw}`);
        } else if (isThreshCmd) {
            const raw = Math.max(250, Math.min(1000, parseInt(normalizedCmd.split(':')[1], 10)));
            deviceState.automation.thresholdRaw = raw;
            deviceState.pendingThresholdRaw = raw;
            deviceState.commandQueue.push(`THRESH:${raw}`);
        }

        console.log(`\x1b[35m[Dashboard Command Queued]\x1b[0m -> ${normalizedCmd}`);

        return res.json({
            success: true,
            status: 'Command Queued',
            command: normalizedCmd,
            telemetry: deviceState.telemetry,
            automation: deviceState.automation,
            water: deviceState.water
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * 5. Update IoT Config (POST /api/device/config, /api/config, /api/iot/config)
 */
exports.handleDeviceConfig = (req, res) => {
    try {
        const { controlMode, threshold, autoThreshold, thresholdRaw, rainForecast, rainShield, crop, stage, mode, acres, variety, establishmentMethod, awdEnabled } = req.body || {};
        deviceState.commandGraceUntil = Date.now() + 3000;

        if (crop) deviceState.automation.crop = String(crop);
        if (stage) deviceState.automation.stage = String(stage);
        if (acres !== undefined && !Number.isNaN(Number(acres)) && Number(acres) > 0) {
            deviceState.automation.acres = Number(acres);
        }
        if (variety) deviceState.automation.variety = String(variety);
        if (establishmentMethod) deviceState.automation.establishmentMethod = String(establishmentMethod);
        if (typeof awdEnabled === 'boolean') deviceState.automation.awdEnabled = awdEnabled;

        if (typeof rainForecast === 'boolean' || typeof rainShield === 'boolean') {
            const rain = typeof rainForecast === 'boolean' ? rainForecast : rainShield;
            deviceState.automation.rainForecast = rain;
            deviceState.automation.rainShield = rain;
            if (rain && deviceState.automation.enabled) {
                deviceState.commandQueue.push('PUMP_OFF');
                deviceState.telemetry.pump = 'OFF';
            }
        }

        const pctVal = threshold !== undefined ? threshold : autoThreshold;
        if (pctVal !== undefined && !Number.isNaN(Number(pctVal))) {
            const pct = Math.max(5, Math.min(95, Number(pctVal)));
            const raw = thresholdRaw !== undefined ? Number(thresholdRaw) : pctToUnoRaw(pct);
            const clampedRaw = Math.max(250, Math.min(1000, Math.round(raw)));
            deviceState.automation.threshold = pct;
            deviceState.automation.thresholdRaw = clampedRaw;
            deviceState.pendingThresholdRaw = clampedRaw;
            deviceState.commandQueue.push(`THRESH:${clampedRaw}`);
        }

        const nextMode = controlMode || mode;
        if (nextMode && ['AUTO', 'MANUAL', 'AI'].includes(String(nextMode).toUpperCase())) {
            const upper = String(nextMode).toUpperCase();
            deviceState.automation.controlMode = upper;
            deviceState.automation.aiMode = upper === 'AI';
            deviceState.automation.enabled = upper === 'AUTO' || upper === 'AI';
            deviceState.telemetry.mode = upper;
            deviceState.commandQueue.push(upper === 'MANUAL' ? 'MANUAL' : 'AUTO');
        }

        return res.json({
            success: true,
            automation: deviceState.automation,
            telemetry: deviceState.telemetry,
            water: deviceState.water
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * 6. Fetch Historical Telemetry Logs (GET /api/iot/history)
 */
exports.getTelemetryHistory = async (req, res) => {
    try {
        const range = String(req.query.range || '7d').toLowerCase();
        const reqLimit = parseInt(req.query.limit, 10);
        const limit = Number.isFinite(reqLimit) && reqLimit > 0 ? Math.min(reqLimit, 500) : (range === 'today' ? 120 : 200);

        const now = Date.now();
        let sinceMs = now - 7 * 24 * 60 * 60 * 1000;
        if (range === 'today') {
            const startOfDay = new Date();
            startOfDay.setHours(0, 0, 0, 0);
            sinceMs = startOfDay.getTime();
        } else if (range === '30d') {
            sinceMs = now - 30 * 24 * 60 * 60 * 1000;
        }
        const sinceDate = new Date(sinceMs);

        let history = [];
        if (mongoose.connection.readyState === 1) {
            history = await Telemetry.find({
                deviceId: 'irrigation-01',
                createdAt: { $gte: sinceDate }
            })
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean();
            history.reverse(); // chronological order (oldest -> newest)
        }
        if (!history || history.length === 0) {
            history = memoryTelemetryHistory
                .filter((entry) => new Date(entry.createdAt).getTime() >= sinceMs)
                .slice(-limit);
        }
        return res.json({
            success: true,
            range,
            flowLpm: deviceState.water.flowLpm || 12,
            history
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
