const mongoose = require('mongoose');

const negotiationOutcomeSchema = new mongoose.Schema(
  {
    negotiationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Negotiation', required: true, index: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: true, index: true },
    commodity: { type: String, required: true, index: true },
    grade: { type: String },
    quantityQtl: { type: Number, required: true },
    predictedFairPrice: { type: Number },
    farmerMinPrice: { type: Number },
    initialOfferPerQtl: { type: Number, required: true },
    finalPricePerQtl: { type: Number, required: true },
    finalNetReturn: { type: Number, default: 0 },
    roundsCount: { type: Number, default: 1 },
    avgResponseTimeMinutes: { type: Number, default: 0 },
    outcome: {
      type: String,
      enum: ['Accepted', 'Rejected', 'Expired', 'Stopped', 'Cancelled'],
      required: true,
    },
    paymentCompleted: { type: Boolean, default: false },
    disputed: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'negotiation_outcomes' }
);

negotiationOutcomeSchema.index({ buyerId: 1, commodity: 1, createdAt: -1 });

module.exports = mongoose.model('NegotiationOutcome', negotiationOutcomeSchema);
