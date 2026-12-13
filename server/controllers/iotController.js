// AgriMitra 360° - IoT Irrigation Controller
const mongoose = require('mongoose');
const Telemetry = require('../models/Telemetry');

// Fast in-memory state for low-latency ESP32 polling and UI updates
const memoryTelemetryHistory = [];
const deviceState = {
    telemetry: {
        system: "ON",
        soilPercent: 35,
        soilRaw: 480,
        temperature: 29.0,
        humidity: 65.0,
        pump: "OFF",
        mode: "AUTO"
    },
    device: {
        deviceId: "irrigation-01",
        status: "OFFLINE",
        lastCommunication: new Date(Date.now() - 30000).toISOString()
    },
    pendingCommand: "NONE"
};

/**
 * 1. ESP32 Telemetry Receiver (POST /api/device/telemetry)
 * Receives JSON telemetry from ESP32 gateway and updates in-memory + database
 */
exports.handleDeviceTelemetry = async (req, res) => {
    try {
        const { deviceId, system, soilRaw, soilPercent, temperature, humidity, pump, mode } = req.body;

        // Update in-memory state
        deviceState.telemetry = {
            system: system || deviceState.telemetry.system,
            soilRaw: typeof soilRaw === 'number' ? soilRaw : parseInt(soilRaw) || 0,
            soilPercent: typeof soilPercent === 'number' ? soilPercent : parseInt(soilPercent) || 0,
            temperature: typeof temperature === 'number' ? temperature : parseFloat(temperature) || 0,
            humidity: typeof humidity === 'number' ? humidity : parseFloat(humidity) || 0,
            pump: pump || (deviceState.telemetry.pump || "OFF"),
            mode: mode || (deviceState.telemetry.mode || "AUTO")
        };

        deviceState.device.deviceId = deviceId || "irrigation-01";
        deviceState.device.status = "ONLINE";
        deviceState.device.lastCommunication = new Date().toISOString();

        console.log(`\x1b[32m[ESP32 Telemetry]\x1b[0m Device: ${deviceId || 'irrigation-01'} | Moisture: ${deviceState.telemetry.soilPercent}% (Raw: ${deviceState.telemetry.soilRaw}) | Temp: ${deviceState.telemetry.temperature}°C | Hum: ${deviceState.telemetry.humidity}% | Pump: ${deviceState.telemetry.pump} | Mode: ${deviceState.telemetry.mode}`);

        const entry = {
            deviceId: deviceId || 'irrigation-01',
            system: system || 'ON',
            soilRaw: deviceState.telemetry.soilRaw,
            soilPercent: deviceState.telemetry.soilPercent,
            temperature: deviceState.telemetry.temperature,
            humidity: deviceState.telemetry.humidity,
            pump: deviceState.telemetry.pump,
            mode: deviceState.telemetry.mode,
            createdAt: new Date()
        };
        memoryTelemetryHistory.push(entry);
        if (memoryTelemetryHistory.length > 200) memoryTelemetryHistory.shift();

        // Async save to MongoDB when connected (non-blocking)
        if (mongoose.connection.readyState === 1) {
            Telemetry.create(entry).catch(err => console.warn('[Telemetry DB Notice]', err.message));
        }

        return res.status(200).send("OK");
    } catch (error) {
        console.error('[Telemetry Error]', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * 2. ESP32 Command Fetcher (GET /api/device/command)
 * ESP32 polls this endpoint every 5 seconds to receive queued user commands
 */
exports.handleDeviceCommandPoll = (req, res) => {
    deviceState.device.status = "ONLINE";
    deviceState.device.lastCommunication = new Date().toISOString();

    const cmd = deviceState.pendingCommand;
    deviceState.pendingCommand = "NONE"; // Clear once consumed
    if (cmd !== "NONE") {
        console.log(`\x1b[36m[ESP32 Command Dispatched]\x1b[0m -> ${cmd}`);
    }
    return res.json({ command: cmd });
};

/**
 * 3. Status & Telemetry Query (GET /api/status or /api/device/status or /api/iot/status)
 * Used by AgriMitra dashboard to update live moisture, temp, humidity, and pump status
 */
exports.getDeviceStatus = (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const now = new Date();
    const lastComm = new Date(deviceState.device.lastCommunication);
    const isHardwareOnline = (now - lastComm) < 60000; // 60 seconds threshold for stable Wi-Fi connectivity

    deviceState.device.status = isHardwareOnline ? "ONLINE" : "OFFLINE";

    return res.json({
        success: true,
        isHardwareConnected: isHardwareOnline,
        telemetry: deviceState.telemetry,
        device: deviceState.device
    });
};

/**
 * 4. Control Pump / Mode (POST /api/control or /api/device/control or /api/iot/control)
 * Receives PUMP_ON, PUMP_OFF, or AUTO commands from the AgriMitra Dashboard
 */
exports.handleDeviceControl = (req, res) => {
    try {
        const { command } = req.body;
        if (!command || !['PUMP_ON', 'PUMP_OFF', 'AUTO'].includes(command.toUpperCase())) {
            return res.status(400).json({
                success: false,
                message: 'Invalid command. Must be PUMP_ON, PUMP_OFF, or AUTO.'
            });
        }

        const normalizedCmd = command.toUpperCase();
        deviceState.pendingCommand = normalizedCmd;

        // Optimistically update in-memory state
        if (normalizedCmd === 'PUMP_ON') {
            deviceState.telemetry.pump = 'ON';
            deviceState.telemetry.mode = 'MANUAL';
        } else if (normalizedCmd === 'PUMP_OFF') {
            deviceState.telemetry.pump = 'OFF';
            deviceState.telemetry.mode = 'MANUAL';
        } else if (normalizedCmd === 'AUTO') {
            deviceState.telemetry.mode = 'AUTO';
        }

        console.log(`\x1b[35m[Dashboard Command Queued]\x1b[0m -> ${normalizedCmd}`);

        return res.json({
            success: true,
            status: "Command Queued",
            command: normalizedCmd,
            telemetry: deviceState.telemetry
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * 5. Telemetry History (GET /api/iot/history)
 * Fetches recent sensor logs for graphs and analytics
 */
exports.getTelemetryHistory = async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        if (mongoose.connection.readyState === 1) {
            const records = await Telemetry.find().sort({ createdAt: -1 }).limit(limit);
            return res.json({
                success: true,
                count: records.length,
                records: records.reverse()
            });
        }
        const records = memoryTelemetryHistory.slice(-limit);
        return res.json({
            success: true,
            count: records.length,
            records
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
