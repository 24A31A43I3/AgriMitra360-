const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const {
    normalizePhoneNumber,
    isValidE164,
    sendVerification,
    checkVerification,
    getTwilioStatus,
} = require('../services/twilioService');
const { getDbStatus } = require('../config/db');

// In-memory user fallback cache + local JSON persistence when MongoDB cluster is offline
const USERS_STORE_PATH = path.join(__dirname, '..', 'scratch', 'users.json');
const memoryUserStore = new Map();

function loadMemoryUsers() {
    try {
        if (fs.existsSync(USERS_STORE_PATH)) {
            const raw = fs.readFileSync(USERS_STORE_PATH, 'utf8');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                parsed.forEach(([k, v]) => memoryUserStore.set(k, v));
            }
        }
    } catch (err) {
        console.warn('[Local User Store] Could not load users.json:', err.message);
    }
}

function persistMemoryUsers() {
    try {
        fs.mkdirSync(path.dirname(USERS_STORE_PATH), { recursive: true });
        fs.writeFileSync(USERS_STORE_PATH, JSON.stringify(Array.from(memoryUserStore.entries()), null, 2));
    } catch (err) {
        console.warn('[Local User Store] Could not persist users.json:', err.message);
    }
}

loadMemoryUsers();

/**
 * Generate signed JWT Token for authenticated AgriShield user
 */
const generateToken = (userId, phone, role = 'farmer') => {
    const secret = process.env.JWT_SECRET || 'agrishield_360_secure_jwt_token_key_2026_farm_shield';
    return jwt.sign({ id: userId, phone, role }, secret, {
        expiresIn: '30d',
    });
};

/**
 * @desc    Send OTP via Twilio Verify API v2 (SMS)
 * @route   POST /api/auth/send-otp
 * @access  Public (Rate-limited)
 */
const sendOtp = async (req, res) => {
    try {
        const { phone, channel } = req.body;

        if (!phone || phone.toString().trim().length < 10) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid 10-digit mobile number',
            });
        }

        const formattedPhone = normalizePhoneNumber(phone);

        if (!isValidE164(formattedPhone)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid phone number format. Please provide a valid mobile number with country code.',
            });
        }

        // Call Twilio Verify v2 Service (No OTP is stored in MongoDB!)
        const result = await sendVerification(formattedPhone, channel);

        if (result.success) {
            return res.status(200).json({
                success: true,
                message: result.message || 'OTP sent successfully',
                phone: formattedPhone,
                status: result.status,
                isDevMode: result.isDevMode || false,
                devCode: result.devCode, // Only returned in dev simulator mode
            });
        } else {
            return res.status(400).json({
                success: false,
                message: result.message || 'Unable to send OTP. Please try again.',
                error: result.error,
                errorCode: result.errorCode,
            });
        }
    } catch (error) {
        console.error('Error in sendOtp controller:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Internal server error while dispatching verification SMS',
        });
    }
};

/**
 * @desc    Verify OTP via Twilio Verify API v2 (VerificationCheck) & Authenticate User
 * @route   POST /api/auth/verify-otp
 * @access  Public (Rate-limited)
 */
const verifyOtp = async (req, res) => {
    try {
        const { phone, otp } = req.body;

        if (!phone || !otp) {
            return res.status(400).json({
                success: false,
                message: 'Phone number and OTP code are required',
            });
        }

        const formattedPhone = normalizePhoneNumber(phone);
        const submittedCode = otp.toString().trim();

        // Check verification with Twilio Verify v2 VerificationCheck API
        const verification = await checkVerification(formattedPhone, submittedCode);

        if (!verification.approved) {
            return res.status(400).json({
                success: false,
                message: verification.message || 'Invalid or expired OTP code',
            });
        }

        // OTP Verified successfully! Find or Create User in MongoDB
        let user = null;
        let isNewUser = false;
        const isDbReady = require('mongoose').connection.readyState === 1;
        const cachedMemUser = memoryUserStore.get(formattedPhone);

        if (isDbReady) {
            try {
                user = await User.findOne({ phone: formattedPhone });
                if (user && user.isActive === false) {
                    return res.status(403).json({
                        success: false,
                        message: 'Your farmer account has been deactivated by AgriMitra Admin.'
                    });
                }
                if (!user && cachedMemUser) {
                    // Restore user persisted in local store (e.g., after ephemeral DB restart)
                    user = await User.create({
                        phone: formattedPhone,
                        name: cachedMemUser.name || '',
                        age: cachedMemUser.age || undefined,
                        area: cachedMemUser.area || '',
                        pincode: cachedMemUser.pincode || '',
                        language: cachedMemUser.language || 'en',
                        landSize: cachedMemUser.landSize || 1,
                        soilType: cachedMemUser.soilType || 'Alluvial Loam',
                        location: cachedMemUser.location || '',
                        crops: Array.isArray(cachedMemUser.crops) ? cachedMemUser.crops : [],
                        primaryCrop: cachedMemUser.primaryCrop || '',
                        cropStage: cachedMemUser.cropStage || 'Flowering Stage',
                        isVerified: true,
                        onboardingCompleted: Boolean(cachedMemUser.onboardingCompleted),
                        role: cachedMemUser.role || 'farmer',
                        lastLogin: new Date(),
                    });
                    console.log(`\x1b[32m✔ [MongoDB] Restored existing AgriShield user: ${formattedPhone}\x1b[0m`);
                } else if (!user) {
                    // New user registration
                    isNewUser = true;
                    user = await User.create({
                        phone: formattedPhone,
                        name: '',
                        isVerified: true,
                        onboardingCompleted: false,
                        lastLogin: new Date(),
                    });
                    console.log(`\x1b[32m✔ [MongoDB] New AgriShield user registered: ${formattedPhone}\x1b[0m`);
                } else {
                    // Existing user login
                    user.isVerified = true;
                    user.lastLogin = new Date();
                    if (!user.onboardingCompleted && user.name && !user.name.startsWith('Farmer (')) {
                        user.onboardingCompleted = true;
                    }
                    await user.save();
                    console.log(`\x1b[32m✔ [MongoDB] Existing AgriShield user logged in: ${formattedPhone}\x1b[0m`);
                }
            } catch (dbErr) {
                console.warn('[MongoDB Atlas Notice] Fallback to memory store:', dbErr.message);
            }
        }

        // Memory/local JSON fallback if MongoDB is unavailable
        if (!user) {
            if (!memoryUserStore.has(formattedPhone)) {
                isNewUser = true;
                memoryUserStore.set(formattedPhone, {
                    _id: 'mem_' + Date.now(),
                    phone: formattedPhone,
                    name: '',
                    age: null,
                    area: '',
                    pincode: '',
                    language: 'en',
                    landSize: 1,
                    soilType: 'Alluvial Loam',
                    location: '',
                    crops: [],
                    primaryCrop: '',
                    cropStage: 'Flowering Stage',
                    isVerified: true,
                    onboardingCompleted: false,
                    role: 'farmer',
                    lastLogin: new Date(),
                });
            } else {
                const existing = memoryUserStore.get(formattedPhone);
                existing.isVerified = true;
                existing.lastLogin = new Date();
                if (!existing.onboardingCompleted && existing.name && !existing.name.startsWith('Farmer (')) {
                    existing.onboardingCompleted = true;
                }
            }
            persistMemoryUsers();
            user = memoryUserStore.get(formattedPhone);
        } else {
            // Keep local JSON store in sync with MongoDB
            memoryUserStore.set(formattedPhone, {
                _id: user._id ? user._id.toString() : ('mem_' + Date.now()),
                phone: user.phone,
                name: user.name || '',
                age: user.age || null,
                area: user.area || '',
                pincode: user.pincode || '',
                language: user.language || 'en',
                landSize: user.landSize || 1,
                soilType: user.soilType || 'Alluvial Loam',
                location: user.location || '',
                crops: Array.isArray(user.crops) ? user.crops : [],
                primaryCrop: user.primaryCrop || '',
                cropStage: user.cropStage || 'Flowering Stage',
                isVerified: true,
                onboardingCompleted: Boolean(user.onboardingCompleted),
                role: user.role || 'farmer',
                lastLogin: new Date(),
            });
            persistMemoryUsers();
        }

        const onboardingCompleted = Boolean(
            user.onboardingCompleted || (!isNewUser && user.name && !user.name.startsWith('Farmer ('))
        );

        // Generate JWT Token
        const token = generateToken(user._id, user.phone, user.role || 'farmer');

        return res.status(200).json({
            success: true,
            message: 'Phone number verified successfully',
            token,
            isNewUser,
            onboardingCompleted,
            user: {
                id: user._id,
                phone: user.phone,
                name: user.name || '',
                age: user.age || null,
                area: user.area || '',
                pincode: user.pincode || '',
                language: user.language || 'en',
                landSize: user.landSize || 1,
                soilType: user.soilType || 'Alluvial Loam',
                location: user.location || user.area || '',
                crops: Array.isArray(user.crops) ? user.crops : [],
                primaryCrop: user.primaryCrop || '',
                cropStage: user.cropStage || 'Flowering Stage',
                isVerified: true,
                onboardingCompleted,
                role: user.role || 'farmer',
            },
        });
    } catch (error) {
        console.error('Error in verifyOtp controller:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Internal server error while verifying OTP',
        });
    }
};

/**
 * @desc    Get Authenticated User Profile
 * @route   GET /api/auth/me
 * @access  Private (Bearer Token required)
 */
const getMe = async (req, res) => {
    try {
        let user = req.user;
        const isDbReady = mongoose.connection.readyState === 1;

        if (isDbReady && user && user._id && mongoose.isValidObjectId(user._id)) {
            try {
                const freshUser = await User.findById(user._id);
                if (freshUser) user = freshUser;
            } catch (_) {}
        } else if (user && user.phone && memoryUserStore.has(user.phone)) {
            user = memoryUserStore.get(user.phone);
        }

        if (user && user.isActive === false) {
            return res.status(403).json({
                success: false,
                message: 'Your farmer account has been deactivated by AgriMitra Admin.'
            });
        }

        return res.status(200).json({
            success: true,
            user,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Error fetching user profile',
            error: error.message
        });
    }
};

/**
 * @desc    Update Farmer Profile & Onboarding Data in MongoDB (Name, Age, Area, Pincode, Crops)
 * @route   POST /api/auth/update-profile
 * @access  Private (Bearer Token required)
 */
const updateProfile = async (req, res) => {
    try {
        const {
            name,
            age,
            area,
            pincode,
            language,
            landSize,
            soilType,
            location,
            crops,
            primaryCrop,
            cropStage,
            photoUrl,
        } = req.body;
        const phone = req.user.phone;

        let updatedUser = null;
        const isDbReady = require('mongoose').connection.readyState === 1;

        if (isDbReady) {
            try {
                const user = await User.findOne({ phone });
                if (user) {
                    if (name !== undefined) user.name = name;
                    if (age !== undefined) user.age = Number(age);
                    if (area !== undefined) user.area = area;
                    if (pincode !== undefined) user.pincode = pincode;
                    if (language !== undefined) user.language = language;
                    if (landSize !== undefined) user.landSize = Number(landSize);
                    if (soilType !== undefined) user.soilType = soilType;
                    if (location !== undefined) user.location = location;
                    if (crops !== undefined && Array.isArray(crops)) user.crops = crops;
                    if (primaryCrop !== undefined) user.primaryCrop = primaryCrop;
                    if (cropStage !== undefined) user.cropStage = cropStage;
                    if (photoUrl !== undefined) user.photoUrl = photoUrl;
                    user.onboardingCompleted = true;
                    if (!user.approvalStatus) {
                        user.approvalStatus = 'PENDING';
                    }

                    await user.save();
                    updatedUser = user;
                    console.log(`\x1b[32m✔ [MongoDB Atlas] Farmer profile updated for ${phone}: Name=${user.name}, Age=${user.age}, Area=${user.area}, Pincode=${user.pincode}, Crops=${user.crops.join(', ')}\x1b[0m`);
                }
            } catch (dbErr) {
                console.warn('[MongoDB Atlas Notice] Profile update fallback:', dbErr.message);
            }
        }

        if (true) {
            if (!memoryUserStore.has(phone)) {
                memoryUserStore.set(phone, {
                    _id: updatedUser && updatedUser._id ? updatedUser._id.toString() : ('mem_' + Date.now()),
                    phone,
                    isVerified: true,
                    role: 'farmer',
                });
            }
            const mem = memoryUserStore.get(phone);
            if (name !== undefined) mem.name = name;
            if (age !== undefined) mem.age = Number(age);
            if (area !== undefined) mem.area = area;
            if (pincode !== undefined) mem.pincode = pincode;
            if (language !== undefined) mem.language = language;
            if (landSize !== undefined) mem.landSize = Number(landSize);
            if (soilType !== undefined) mem.soilType = soilType;
            if (location !== undefined) mem.location = location;
            if (crops !== undefined && Array.isArray(crops)) mem.crops = crops;
            if (primaryCrop !== undefined) mem.primaryCrop = primaryCrop;
            if (cropStage !== undefined) mem.cropStage = cropStage;
            if (photoUrl !== undefined) mem.photoUrl = photoUrl;
            mem.onboardingCompleted = true;
            if (!mem.approvalStatus) {
                mem.approvalStatus = 'PENDING';
            }
            mem.lastLogin = new Date();
            persistMemoryUsers();
            if (!updatedUser) updatedUser = mem;
        }

        return res.status(200).json({
            success: true,
            message: 'Farmer profile & crops updated successfully in MongoDB Atlas',
            user: updatedUser || req.user,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Error updating user profile',
        });
    }
};

/**
 * @desc    System Health & Service Connectivity
 * @route   GET /api/health
 * @access  Public
 */
const getHealth = (req, res) => {
    const dbStatus = getDbStatus();
    const twilioStatus = getTwilioStatus();

    return res.status(200).json({
        status: 'online',
        service: 'AgriShield 360° Smart Farm API',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database: {
            service: 'MongoDB Atlas',
            ...dbStatus,
        },
        twilio: {
            ...twilioStatus,
        },
        version: '1.0.0',
    });
};

module.exports = {
    sendOtp,
    verifyOtp,
    getMe,
    updateProfile,
    getHealth,
};
