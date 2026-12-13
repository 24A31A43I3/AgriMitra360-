// AgriMitra 360° - IoT Router
const express = require('express');
const router = express.Router();
const iotController = require('../controllers/iotController');

// 1. ESP32 Gateway Endpoints
router.post('/device/telemetry', iotController.handleDeviceTelemetry);
router.get('/device/command', iotController.handleDeviceCommandPoll);
router.get('/device/status', iotController.getDeviceStatus);
router.post('/device/control', iotController.handleDeviceControl);

// 2. Direct Frontend Compatibility Endpoints (exact match with irrigation project)
router.get('/status', iotController.getDeviceStatus);
router.post('/control', iotController.handleDeviceControl);

// 3. IoT Namespaced Endpoints
router.get('/iot/status', iotController.getDeviceStatus);
router.post('/iot/control', iotController.handleDeviceControl);
router.get('/iot/history', iotController.getTelemetryHistory);

module.exports = router;
