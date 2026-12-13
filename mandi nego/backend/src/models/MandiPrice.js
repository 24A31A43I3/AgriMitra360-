const mongoose = require('mongoose');

const mandiPriceSchema = new mongoose.Schema(
  {
    mandiId: { type: mongoose.Schema.Types.ObjectId, ref: 'Mandi', index: true },
    mandiName: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    commodity: { type: String, required: true, trim: true },
    variety: { type: String, trim: true },
    grade: { type: String, trim: true },
    date: { type: Date, required: true },
    arrivalsQtl: { type: Number, default: 0, min: 0 },
    minPrice: { type: Number, required: true, min: 0 },
    maxPrice: { type: Number, required: true, min: 0 },
    modalPrice: { type: Number, required: true, min: 0 },
    buyerDemandScore: { type: Number, default: 0.7, min: 0, max: 1 },
    dataSource: { type: String, default: 'DEMO_SYNTHETIC_APMC' },
    isDemoData: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'mandi_prices' }
);

mandiPriceSchema.index({ commodity: 1, state: 1, mandiName: 1, date: -1 });

module.exports = mongoose.model('MandiPrice', mandiPriceSchema);
