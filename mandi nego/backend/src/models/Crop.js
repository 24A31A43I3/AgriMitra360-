const mongoose = require('mongoose');

const cropSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', index: true },
    cropName: { type: String, required: [true, 'Crop name is required'], trim: true },
    variety: { type: String, required: [true, 'Crop variety is required'], trim: true },
    grade: { type: String, required: [true, 'Crop grade is required'], trim: true },
    quantityQtl: {
      type: Number,
      required: [true, 'Quantity in quintals is required'],
      min: [0.1, 'Quantity must be greater than zero'],
    },
    state: { type: String, required: [true, 'State is required'], trim: true },
    district: { type: String, required: [true, 'District is required'], trim: true },
    preferredMandi: { type: String, trim: true },
    expectedPricePerQtl: {
      type: Number,
      required: [true, 'Expected selling price is required'],
      min: [1, 'Expected price must be positive'],
    },
    minAcceptablePricePerQtl: {
      type: Number,
      required: [true, 'Minimum acceptable price is required'],
      min: [1, 'Minimum price must be positive'],
    },
    harvestDate: { type: Date, required: [true, 'Harvest date is required'] },
    additionalInfo: { type: String, trim: true, maxlength: 1000 },
    perishability: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      default: 'Medium',
    },
    urgency: {
      type: String,
      enum: ['Normal', 'Moderate', 'Urgent'],
      default: 'Normal',
    },
    moisturePct: { type: Number, min: 0, max: 100 },
    damagePct: { type: Number, min: 0, max: 100 },
    qualityVerified: { type: Boolean, default: false },
    storageCostPerQtlPerDay: { type: Number, default: 4, min: 0 },
    images: [
      {
        fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
        filename: { type: String, required: true },
        contentType: { type: String, required: true },
        size: { type: Number, required: true },
        uploadedAt: { type: Date, default: Date.now },
        category: { type: String, default: 'crop_quality' },
      },
    ],
    status: {
      type: String,
      enum: ['Draft', 'Analyzed', 'Negotiating', 'Sold', 'Cancelled'],
      default: 'Analyzed',
    },
  },
  { timestamps: true, collection: 'crops' }
);

cropSchema.pre('validate', function validatePrices(next) {
  if (
    typeof this.minAcceptablePricePerQtl === 'number' &&
    typeof this.expectedPricePerQtl === 'number' &&
    this.minAcceptablePricePerQtl > this.expectedPricePerQtl
  ) {
    this.invalidate(
      'minAcceptablePricePerQtl',
      'Minimum acceptable price cannot exceed expected selling price'
    );
  }
  next();
});

cropSchema.index({ cropName: 1, state: 1, createdAt: -1 });

module.exports = mongoose.model('Crop', cropSchema);
