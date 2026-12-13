const mongoose = require('mongoose');

const SellerSchema = new mongoose.Schema(
    {
        slug: { type: String, required: true, unique: true, trim: true, index: true },
        name: { type: String, required: true, trim: true },
        businessName: { type: String, required: true, trim: true },
        location: { type: String, required: true, trim: true },
        phone: { type: String, default: '' },
        email: { type: String, default: '' },
        verified: { type: Boolean, default: false, index: true },
        approved: { type: Boolean, default: false, index: true },
        isChemicalAuthorized: { type: Boolean, default: false },
        licenseNumber: { type: String, default: '' },
        complianceStatus: { type: String, default: 'Verified Agri-Input Dealer' },
        rating: { type: Number, default: 0, min: 0, max: 5 },
        reviewsCount: { type: Number, default: 0 },
    },
    { timestamps: true, collection: 'agrimarket_sellers' }
);

module.exports = mongoose.models.MarketplaceSeller || mongoose.model('MarketplaceSeller', SellerSchema);
