// AgriMitra 360° - IoT Router
const express = require('express');
const router = express.Router();
const iotController = require('../controllers/iotController');

// 1. ESP32 Gateway Endpoints
router.post('/device/telemetry', iotController.handleDeviceTelemetry);
router.get('/device/command', iotController.handleDeviceCommandPoll);
router.get('/device/status', iotController.getDeviceStatus);
router.post('/device/control', iotController.handleDeviceControl);
router.post('/device/config', iotController.handleDeviceConfig);

// 2. Direct Frontend Compatibility Endpoints (exact match with irrigation project)
router.get('/status', iotController.getDeviceStatus);
router.post('/control', iotController.handleDeviceControl);
router.post('/config', iotController.handleDeviceConfig);

// 3. IoT Namespaced Endpoints
router.get('/iot/status', iotController.getDeviceStatus);
router.post('/iot/control', iotController.handleDeviceControl);
router.post('/iot/config', iotController.handleDeviceConfig);
router.get('/iot/history', iotController.getTelemetryHistory);

module.exports = router;
