const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
    {
        phone: {
            type: String,
            required: [true, 'Mobile number is required'],
            unique: true,
            trim: true,
            index: true,
        },
        name: {
            type: String,
            default: '',
            trim: true,
        },
        age: {
            type: Number,
            min: 18,
            max: 120,
        },
        area: {
            type: String,
            default: '',
            trim: true,
        },
        pincode: {
            type: String,
            default: '',
            trim: true,
        },
        language: {
            type: String,
            enum: ['en', 'te', 'hi'],
            default: 'en',
        },
        landSize: {
            type: Number,
            default: 1,
        },
        soilType: {
            type: String,
            default: 'Alluvial Loam',
        },
        location: {
            type: String,
            default: '',
        },
        crops: {
            type: [String],
            default: [],
        },
        primaryCrop: {
            type: String,
            default: '',
        },
        cropStage: {
            type: String,
            default: 'Flowering Stage',
        },
        isVerified: {
            type: Boolean,
            default: false,
        },
        onboardingCompleted: {
            type: Boolean,
            default: false,
        },
        role: {
            type: String,
            enum: ['farmer', 'buyer', 'transporter', 'admin'],
            default: 'farmer',
        },
        lastLogin: {
            type: Date,
            default: Date.now,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        deactivatedReason: {
            type: String,
            default: '',
        },
        photoUrl: {
            type: String,
            default: '',
        },
        approvalStatus: {
            type: String,
            enum: ['PENDING', 'APPROVED', 'REJECTED'],
            default: 'PENDING',
        },
        rejectionReason: {
            type: String,
            default: '',
        },
        metadata: {
            device: String,
            ip: String,
            authChannel: {
                type: String,
                default: 'twilio_verify_v2',
            }
        }
    },
    {
        timestamps: true,
    }
);

// Format user JSON output
UserSchema.methods.toJSON = function () {
    const obj = this.toObject();
    return obj;
};

module.exports = mongoose.models.User || mongoose.model('User', UserSchema);
