const mongoose = require('mongoose');

const mandiSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    district: { type: String, trim: true },
    defaultDistanceKm: { type: Number, default: 35, min: 0 },
    transportRatePerKmPerQtl: { type: Number, default: 2.2, min: 0 },
    loadingCostPerQtl: { type: Number, default: 12, min: 0 },
    unloadingCostPerQtl: { type: Number, default: 10, min: 0 },
    packagingCostPerQtl: { type: Number, default: 18, min: 0 },
    labourCostPerQtl: { type: Number, default: 15, min: 0 },
    mandiFeePct: { type: Number, default: 1.5, min: 0 },
    handlingChargePerQtl: { type: Number, default: 25, min: 0 },
    acceptedCommodities: [{ type: String, trim: true }],
    acceptedGrades: [{ type: String, trim: true }],
    maxLotQtl: { type: Number, default: 2000, min: 1 },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'mandis' }
);

mandiSchema.index({ name: 1, state: 1 }, { unique: true });

module.exports = mongoose.model('Mandi', mandiSchema);
