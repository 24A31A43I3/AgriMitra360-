const mongoose = require('mongoose');

const ReviewSchema = new mongoose.Schema(
    {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceProduct', required: true, index: true },
        order: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceOrder', required: true, index: true },
        userId: { type: String, required: true, index: true },
        reviewerName: { type: String, required: true, trim: true },
        rating: { type: Number, required: true, min: 1, max: 5 },
        comment: { type: String, required: true, trim: true, maxlength: 1500 },
        images: { type: [String], default: [] },
        verifiedPurchase: { type: Boolean, default: true },
    },
    { timestamps: true, collection: 'agrimarket_reviews' }
);

ReviewSchema.index({ product: 1, userId: 1, order: 1 }, { unique: true });

module.exports = mongoose.models.MarketplaceReview || mongoose.model('MarketplaceReview', ReviewSchema);
