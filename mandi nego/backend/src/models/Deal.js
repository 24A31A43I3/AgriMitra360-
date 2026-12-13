const mongoose = require('mongoose');

const dealSchema = new mongoose.Schema(
  {
    dealCode: { type: String, required: true, unique: true, trim: true },
    negotiationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Negotiation',
      required: true,
      unique: true, // Prevents duplicate deals for the same negotiation
    },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer' },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: true },
    cropId: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    farmerSnapshot: {
      name: { type: String, default: 'Registered Farmer' },
      state: String,
      district: String,
    },
    buyerSnapshot: {
      buyerCode: String,
      businessName: String,
      category: String,
      location: String,
      paymentTerms: String,
      verificationStatus: String,
      isDemoBuyer: Boolean,
    },
    cropSnapshot: {
      commodity: String,
      variety: String,
      grade: String,
      quantityQtl: Number,
      mandi: String,
    },
    agreedPricePerQtl: { type: Number, required: true, min: 1 },
    predictedFairPricePerQtl: { type: Number, required: true },
    grossRevenue: { type: Number, required: true },
    transportationCost: { type: Number, required: true, default: 0 },
    mandiCharges: { type: Number, required: true, default: 0 },
    netRevenue: { type: Number, required: true },
    status: {
      type: String,
      enum: [
        'Negotiating',
        'Accepted',
        'Payment_Pending',
        'Payment_Completed',
        'Pickup_Scheduled',
        'In_Transit',
        'Delivered',
        'Completed',
        'Cancelled',
        'Disputed',
        'Rejected',
      ],
      required: true,
      default: 'Accepted',
    },
    idempotencyKey: { type: String, unique: true, sparse: true, trim: true },
    transportBookingStatus: {
      type: String,
      default: 'Not Booked (Optional Integration)',
    },
    transportDetails: {
      transporterName: String,
      transporterPhone: String,
      vehicleType: String,
      vehicleCapacityQtl: Number,
      pickupLocation: String,
      pickupDate: Date,
      deliveryStatus: { type: String, default: 'Not Scheduled' },
      estimatedTransportCost: { type: Number, default: 0 },
      actualTransportCost: { type: Number, default: 0 },
    },
    paymentStatus: {
      type: String,
      default: 'Payment_Pending',
    },
    paymentMethod: { type: String, default: 'Sandbox_Escrow' },
    paymentReference: { type: String },
    paymentCompletedAt: { type: Date },
    refundStatus: { type: String, default: 'None' },
    disputeReason: { type: String },
    disputeStatus: { type: String, default: 'None' },
    statusHistory: [
      {
        status: String,
        note: String,
        actorId: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    mode: { type: String, enum: ['demo', 'live'], default: 'live' },
    decisionReason: { type: String },
    acceptedAt: { type: Date },
    rejectedAt: { type: Date },
  },
  { timestamps: true, collection: 'deals' }
);

dealSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Deal', dealSchema);
