const mongoose = require('mongoose');

const OtpSessionSchema = new mongoose.Schema(
    {
        phone: {
            type: String,
            required: true,
            index: true,
        },
        otp: {
            type: String,
            required: true,
        },
        attempts: {
            type: Number,
            default: 0,
        },
        maxAttempts: {
            type: Number,
            default: 5,
        },
        channel: {
            type: String,
            enum: ['twilio_sms', 'twilio_verify', 'dev_simulator'],
            default: 'twilio_sms',
        },
        twilioMessageSid: {
            type: String,
            default: null,
        },
        verified: {
            type: Boolean,
            default: false,
        },
        expiresAt: {
            type: Date,
            required: true,
            index: { expires: 0 }, // TTL index: MongoDB automatically deletes document when current time > expiresAt
        },
    },
    {
        timestamps: true,
    }
);

module.exports = mongoose.models.OtpSession || mongoose.model('OtpSession', OtpSessionSchema);
