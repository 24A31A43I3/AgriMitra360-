const mongoose = require('mongoose');

const ProductSchema = new mongoose.Schema(
    {
        sku: { type: String, required: true, unique: true, trim: true, index: true },
        name: { type: String, required: true, trim: true },
        brand: { type: String, required: true, trim: true, index: true },
        manufacturer: { type: String, default: '' },
        category: {
            type: String,
            required: true,
            enum: [
                'Seeds & Saplings',
                'Fertilizers & Nutrients',
                'Pesticides & Crop Protection',
                'Agricultural Equipment',
                'Irrigation Products',
                'Organic Farming Products',
                'Farm Technology & IoT Devices',
            ],
            index: true,
        },
        categorySlug: { type: String, required: true, index: true },
        productType: { type: String, default: '', index: true },
        description: { type: String, required: true },
        price: { type: Number, required: true, min: 1 },
        originalPrice: { type: Number, default: 0 },
        packageSize: { type: String, required: true },
        stock: { type: Number, required: true, default: 0, min: 0 },
        seller: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceSeller', required: true, index: true },
        suitableCrops: { type: [String], default: [], index: true },
        isOrganic: { type: Boolean, default: false, index: true },
        specifications: { type: mongoose.Schema.Types.Mixed, default: {} },
        dosage: { type: String, default: 'N/A' },
        safetyPrecautions: { type: String, default: '' },
        complianceInfo: { type: String, default: '' },
        images: { type: [String], default: [] },
        rating: { type: Number, default: 0, min: 0, max: 5 },
        reviewsCount: { type: Number, default: 0 },
        salesCount: { type: Number, default: 0 },
        isFeatured: { type: Boolean, default: false, index: true },
        badge: { type: String, default: '' },
        deliveryEstimate: { type: String, default: '2–4 Business Days' },
    },
    { timestamps: true, collection: 'agrimarket_products' }
);

ProductSchema.index({
    name: 'text',
    brand: 'text',
    category: 'text',
    productType: 'text',
    suitableCrops: 'text',
    description: 'text',
});

module.exports = mongoose.models.MarketplaceProduct || mongoose.model('MarketplaceProduct', ProductSchema);
