const mongoose = require('mongoose');

const buyerSchema = new mongoose.Schema(
  {
    buyerCode: { type: String, required: true, unique: true, trim: true },
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
    },
    passwordHash: { type: String, required: [true, 'Password is required'], select: false },
    email: {
      type: String,
      required: [true, 'Email ID is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      unique: true,
      trim: true,
    },
    businessAddress: {
      type: String,
      required: [true, 'Business address is required'],
      trim: true,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    businessName: { type: String, required: [true, 'Buyer name is required'], trim: true },
    category: {
      type: String,
      enum: ['Exporter', 'Wholesaler', 'Processor', 'FPO', 'Mandi Trader', 'Retail Chain'],
      required: true,
    },
    state: { type: String, required: true, trim: true },
    district: { type: String, trim: true },
    location: { type: String, required: true, trim: true },
    distanceKm: { type: Number, default: 40, min: 0 },
    requiredCrops: [{ type: String, required: true, trim: true }],
    acceptedGrades: [
      {
        type: String,
        default: ['Fair Average Quality (FAQ)', 'Grade A Standard', 'Grade A+ Export Quality'],
      },
    ],
    minQuantityQtl: { type: Number, default: 5, min: 1 },
    maxPurchasingCapacityQtl: { type: Number, required: true, min: 1 },
    currentCommittedQtl: { type: Number, default: 0, min: 0 },
    initialOfferedPricePerQtl: { type: Number, default: null },
    maxBudgetPerQtl: { type: Number, default: null },
    rating: { type: Number, default: null, min: 1, max: 5 },
    isRatingVerified: { type: Boolean, default: false },
    reputationScore: { type: Number, default: 0, min: 0, max: 100 },
    verifiedDealsCount: { type: Number, default: 0, min: 0 },
    cancelledDealsCount: { type: Number, default: 0, min: 0 },
    disputesCount: { type: Number, default: 0, min: 0 },
    paymentPunctualityScore: { type: Number, default: null, min: 0, max: 1 },
    paymentReliability: { type: Number, default: 0.75, min: 0, max: 1 },
    paymentTerms: {
      type: String,
      enum: ['Instant UPI/RTGS', 'Same Day Bank Transfer', '24-Hour Escrow', '7-Day Credit'],
      default: 'Same Day Bank Transfer',
    },
    transportationAvailable: { type: Boolean, default: false },
    accountStatus: {
      type: String,
      enum: ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED'],
      default: 'PENDING_ACTIVATION',
      index: true,
    },
    registeredAt: { type: Date, default: Date.now },
    scheduledActivationAt: { type: Date, index: true },
    activatedAt: { type: Date },
    verificationStatus: {
      type: String,
      enum: ['Verified', 'Pending', 'Rejected', 'Demo'],
      default: 'Pending',
    },
    rejectionReason: { type: String, trim: true },
    isDemo: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'buyers' }
);

buyerSchema.index({ requiredCrops: 1, state: 1, isActive: 1 });
buyerSchema.index({ isDemo: 1, verificationStatus: 1 });

module.exports = mongoose.model('Buyer', buyerSchema);
