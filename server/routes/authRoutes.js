const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const {
    sendOtp,
    verifyOtp,
    getMe,
    updateProfile,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

// Rate limiting for sending OTP (generous in development, strict in production)
const sendOtpLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: process.env.NODE_ENV === 'production' ? 5 : 30,
    message: {
        success: false,
        message: 'Too many OTP requests from this device. Please wait 10 minutes before trying again.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Rate limiting for OTP verification attempts (max 10 attempts per 10 minutes per IP)
const verifyOtpLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: 10,
    message: {
        success: false,
        message: 'Too many verification attempts. Please wait 10 minutes before trying again.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Public endpoints
router.post('/send-otp', sendOtpLimiter, sendOtp);
router.post('/verify-otp', verifyOtpLimiter, verifyOtp);

// Protected endpoints (Requires Authorization: Bearer <token>)
router.get('/me', protect, getMe);
router.post('/update-profile', protect, updateProfile);

module.exports = router;
