const mongoose = require('mongoose');

const telemetrySchema = new mongoose.Schema({
    deviceId: { type: String, required: true, default: 'irrigation-01' },
    system: { type: String, enum: ['ON', 'OFF'], default: 'ON' },
    soilRaw: { type: Number, required: true },
    soilPercent: { type: Number, required: true },
    temperature: { type: Number, required: true },
    humidity: { type: Number, required: true },
    pump: { type: String, enum: ['ON', 'OFF'], default: 'OFF' },
    mode: { type: String, enum: ['AUTO', 'MANUAL'], default: 'AUTO' }
}, { timestamps: true });

module.exports = mongoose.models.Telemetry || mongoose.model('Telemetry', telemetrySchema);
