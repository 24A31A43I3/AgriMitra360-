const mongoose = require('mongoose');

const farmerSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    name: { type: String, required: [true, 'Farmer name is required'], trim: true },
    phone: { type: String, trim: true },
    state: { type: String, required: [true, 'State is required'], trim: true },
    district: { type: String, required: [true, 'District is required'], trim: true },
    village: { type: String, trim: true },
    preferredMandi: { type: String, trim: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'farmers' }
);

farmerSchema.index({ state: 1, district: 1 });

module.exports = mongoose.model('Farmer', farmerSchema);
