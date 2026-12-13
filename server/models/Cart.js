const mongoose = require('mongoose');

const CartItemSchema = new mongoose.Schema(
    {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceProduct', required: true },
        sku: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1, default: 1 },
    },
    { _id: false }
);

const CartSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, unique: true, index: true },
        items: { type: [CartItemSchema], default: [] },
    },
    { timestamps: true, collection: 'agrimarket_carts' }
);

module.exports = mongoose.models.MarketplaceCart || mongoose.model('MarketplaceCart', CartSchema);
