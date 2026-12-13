const mongoose = require('mongoose');

const negotiationOfferSchema = new mongoose.Schema(
  {
    negotiationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Negotiation',
      required: true,
      index: true,
    },
    round: { type: Number, required: true, min: 0 },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: true },
    buyerName: { type: String, required: true },
    actor: {
      type: String,
      enum: ['AI_NEGOTIATOR', 'BUYER', 'FARMER_SYSTEM'],
      required: true,
    },
    responseOrigin: {
      type: String,
      enum: ['AI_COUNTER_STRATEGY', 'DEMO_BUYER_SIMULATION', 'LIVE_BUYER_INPUT', 'PROTECTION_GUARD'],
      required: true,
    },
    offeredPricePerQtl: { type: Number, required: true, min: 0 },
    counterPricePerQtl: { type: Number, min: 0 },
    belowFarmerMin: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['Initial_Ask', 'Offer_Received', 'Counter_Sent', 'Improved', 'Held_Firm', 'Blocked_Below_Min', 'Stopped'],
      required: true,
    },
    message: { type: String, required: true },
  },
  { timestamps: true, collection: 'negotiation_offers' }
);

negotiationOfferSchema.index({ negotiationId: 1, round: 1, createdAt: 1 });

module.exports = mongoose.model('NegotiationOffer', negotiationOfferSchema);
