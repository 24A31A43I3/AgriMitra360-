const mongoose = require('mongoose');

const participantSchema = new mongoose.Schema(
  {
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: true },
    buyerCode: { type: String, required: true },
    buyerName: { type: String, required: true },
    category: { type: String },
    location: { type: String },
    distanceKm: { type: Number, default: 30 },
    initialOfferPerQtl: { type: Number, required: true },
    currentOfferPerQtl: { type: Number, required: true },
    latestCounterPerQtl: { type: Number, required: true },
    maxBudgetPerQtl: { type: Number, select: false },
    rating: { type: Number, default: 4.2 },
    paymentReliability: { type: Number, default: 0.9 },
    paymentTerms: { type: String, default: 'Same Day Bank Transfer' },
    transportationAvailable: { type: Boolean, default: false },
    estimatedTransportCost: { type: Number, default: 0 },
    verificationStatus: { type: String, default: 'Demo' },
    isDemoBuyer: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['Active', 'Improved', 'Accepted_Candidate', 'Walked_Away', 'Below_Min_Blocked', 'Stopped'],
      default: 'Active',
    },
  },
  { _id: false }
);

const negotiationSchema = new mongoose.Schema(
  {
    negotiationCode: { type: String, required: true, unique: true, trim: true },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', index: true },
    cropId: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true, index: true },
    predictionId: { type: mongoose.Schema.Types.ObjectId, ref: 'PricePrediction' },
    commodity: { type: String, required: true },
    variety: { type: String, required: true },
    grade: { type: String, required: true },
    quantityQtl: { type: Number, required: true, min: 0.1 },
    selectedMandi: { type: String, required: true },
    predictedFairPrice: { type: Number, required: true },
    farmerExpectedPrice: { type: Number, required: true },
    farmerMinPrice: { type: Number, required: true },
    marketTrend: { type: String, enum: ['Increasing', 'Decreasing', 'Stable'], default: 'Stable' },
    mode: { type: String, enum: ['demo', 'live'], required: true, default: 'demo' },
    strategy: {
      type: String,
      enum: ['balanced', 'firm', 'fast_close'],
      default: 'balanced',
    },
    currentRound: { type: Number, default: 0, min: 0 },
    maxRounds: { type: Number, default: 5, min: 1, max: 10 },
    status: {
      type: String,
      enum: ['Initialized', 'In_Progress', 'Completed', 'Stopped', 'Accepted', 'Rejected'],
      default: 'Initialized',
    },
    participants: [participantSchema],
    bestOfferBuyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer' },
    bestOfferPerQtl: { type: Number, default: 0 },
    bestNetRevenue: { type: Number, default: 0 },
    acceptedDealId: { type: mongoose.Schema.Types.ObjectId, ref: 'Deal' },
    stoppedReason: { type: String },
    isArchived: { type: Boolean, default: false, index: true },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    lastActionRecommendation: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true, collection: 'negotiations' }
);

negotiationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Negotiation', negotiationSchema);
