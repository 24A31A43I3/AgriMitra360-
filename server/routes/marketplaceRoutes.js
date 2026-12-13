const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const ctrl = require('../controllers/marketplaceController');

// Public catalog, search, comparison & AI shopping assistant
router.get('/categories', ctrl.getCategories);
router.get('/sellers', ctrl.getSellers);
router.get('/products', ctrl.getProducts);
router.get('/products/:id', ctrl.getProductById);
router.post('/compare', ctrl.compareProducts);
router.post('/assistant', ctrl.assistantSearch);

// Authenticated Cart & Wishlist
router.get('/cart', protect, ctrl.getCart);
router.post('/cart/add', protect, ctrl.addToCart);
router.patch('/cart/item', protect, ctrl.updateCartItem);
router.delete('/cart/item/:productId', protect, ctrl.removeCartItem);
router.post('/cart/sync', protect, ctrl.syncCart);

router.get('/wishlist', protect, ctrl.getWishlist);
router.post('/wishlist/toggle', protect, ctrl.toggleWishlist);
router.post('/wishlist/move-to-cart', protect, ctrl.moveWishlistToCart);

// Authenticated Checkout, Razorpay Test Mode & Order Tracking
router.post('/checkout/create-razorpay-order', protect, ctrl.createRazorpayTestOrder);
router.post('/orders', protect, ctrl.placeOrder);
router.get('/orders', protect, ctrl.getOrders);
router.post('/orders/:id/cancel', protect, ctrl.cancelOrder);
router.post('/orders/:id/reorder', protect, ctrl.reorder);

// Verified Purchaser Reviews & Approved Seller Publishing
router.post('/products/:id/reviews', protect, ctrl.createReview);
router.post('/seller/products', protect, ctrl.publishSellerProduct);

module.exports = router;
