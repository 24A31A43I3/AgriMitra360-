const mongoose = require('mongoose');

const WishlistSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, unique: true, index: true },
        products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceProduct' }],
    },
    { timestamps: true, collection: 'agrimarket_wishlists' }
);

module.exports = mongoose.models.MarketplaceWishlist || mongoose.model('MarketplaceWishlist', WishlistSchema);
