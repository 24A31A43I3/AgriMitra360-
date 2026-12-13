const mongoose = require('mongoose');

const CategorySchema = new mongoose.Schema(
    {
        slug: { type: String, required: true, unique: true, trim: true, index: true },
        name: { type: String, required: true, trim: true },
        icon: { type: String, default: 'category' },
        description: { type: String, default: '' },
        displayOrder: { type: Number, default: 0 },
    },
    { timestamps: true, collection: 'agrimarket_categories' }
);

module.exports = mongoose.models.MarketplaceCategory || mongoose.model('MarketplaceCategory', CategorySchema);
