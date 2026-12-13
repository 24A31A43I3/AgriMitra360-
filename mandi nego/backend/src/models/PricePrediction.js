const mongoose = require('mongoose');

const pricePredictionSchema = new mongoose.Schema(
  {
    cropId: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', index: true },
    commodity: { type: String, required: true },
    variety: { type: String, required: true },
    grade: { type: String, required: true },
    state: { type: String, required: true },
    mandi: { type: String, required: true },
    distanceKm: { type: Number, required: true },
    arrivalsQtl: { type: Number, required: true },
    buyerDemandScore: { type: Number, required: true },
    predictedModalPrice: { type: Number, required: true },
    estimatedMinPrice: { type: Number, required: true },
    estimatedMaxPrice: { type: Number, required: true },
    recommendedSellingPrice: { type: Number, required: true },
    suggestedNegotiationFloor: { type: Number, required: true },
    marketTrend: { type: String, enum: ['Increasing', 'Decreasing', 'Stable'], required: true },
    uncertaintyRange: { type: Number, required: true },
    confidenceScore: { type: Number, required: true },
    modelName: { type: String, required: true },
    dataSource: { type: String, default: 'DEMO_SYNTHETIC_APMC' },
    isDemoData: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'price_predictions' }
);

pricePredictionSchema.index({ cropId: 1, createdAt: -1 });

module.exports = mongoose.model('PricePrediction', pricePredictionSchema);
