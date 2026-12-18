const crypto = require('crypto');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const Seller = require('../models/Seller');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const Order = require('../models/Order');
const Review = require('../models/Review');

const FREE_DELIVERY_THRESHOLD = 999;
const STANDARD_DELIVERY_FEE = 79;

// In-memory store for test-mode Razorpay orders so server verifies payment against real issued order IDs
const razorpayTestOrders = new Map();

function getUserId(req) {
    if (!req.user) return null;
    return String(req.user._id || req.user.id || req.user.phone || '');
}

async function resolveProduct(idOrSku) {
    if (!idOrSku) return null;
    if (mongoose.isValidObjectId(idOrSku)) {
        const byId = await Product.findById(idOrSku).populate('seller');
        if (byId) return byId;
    }
    return Product.findOne({ sku: idOrSku }).populate('seller');
}

function formatProduct(doc) {
    const p = doc.toObject ? doc.toObject() : doc;
    const orig = Number(p.originalPrice) || 0;
    const price = Number(p.price) || 0;
    const discountPercent = orig > price ? Math.round(((orig - price) / orig) * 100) : 0;
    return {
        ...p,
        discountPercent,
        discountLabel: discountPercent > 0 ? `${discountPercent}% OFF` : '',
        inStock: (p.stock || 0) > 0,
    };
}

function computeCartTotals(populatedItems) {
    let subtotal = 0;
    let discountTotal = 0;
    const validItems = [];

    for (const item of populatedItems) {
        const prod = item.product;
        if (!prod) continue;
        const qty = Math.max(1, Math.min(Number(item.quantity) || 1, prod.stock || 0));
        if (prod.stock <= 0) continue;

        const unitPrice = Number(prod.price);
        const origPrice = Number(prod.originalPrice) > unitPrice ? Number(prod.originalPrice) : unitPrice;
        const lineTotal = unitPrice * qty;
        const lineSavings = (origPrice - unitPrice) * qty;

        subtotal += lineTotal;
        discountTotal += lineSavings;

        validItems.push({
            productId: String(prod._id),
            sku: prod.sku,
            name: prod.name,
            brand: prod.brand,
            category: prod.category,
            packageSize: prod.packageSize,
            image: (prod.images && prod.images[0]) || '',
            unitPrice,
            originalUnitPrice: origPrice,
            stock: prod.stock,
            quantity: qty,
            lineTotal,
        });
    }

    const deliveryCharge = subtotal === 0 || subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
    const finalAmount = subtotal + deliveryCharge;

    return {
        items: validItems,
        itemCount: validItems.reduce((s, i) => s + i.quantity, 0),
        subtotal,
        discountTotal,
        deliveryCharge,
        freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
        finalAmount,
    };
}

// ==========================================
// 1. CATEGORIES, SELLERS & CATALOG
// ==========================================
exports.getCategories = async (req, res) => {
    try {
        const categories = await Category.find().sort({ displayOrder: 1 }).lean();
        const counts = await Product.aggregate([{ $group: { _id: '$categorySlug', count: { $sum: 1 } } }]);
        const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
        const enriched = categories.map((c) => ({ ...c, productCount: countMap[c.slug] || 0 }));
        return res.json({ success: true, categories: enriched });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getSellers = async (req, res) => {
    try {
        const sellers = await Seller.find({ approved: true }).sort({ rating: -1 }).lean();
        return res.json({ success: true, sellers });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getProducts = async (req, res) => {
    try {
        const {
            q = '',
            category = '',
            minPrice = '',
            maxPrice = '',
            brand = '',
            crop = '',
            organic = '',
            seller = '',
            inStock = '',
            sort = 'popular',
            page = 1,
            limit = 12,
        } = req.query;

        const filter = {};
        if (category && category !== 'all') {
            filter.$or = [{ categorySlug: category }, { category: category }];
        }
        if (brand) filter.brand = new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        if (crop) filter.suitableCrops = { $elemMatch: { $regex: new RegExp(crop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } };
        if (organic === 'true') filter.isOrganic = true;
        if (organic === 'false') filter.isOrganic = false;
        if (inStock === 'true') filter.stock = { $gt: 0 };
        if (seller) {
            if (mongoose.isValidObjectId(seller)) {
                filter.seller = seller;
            } else {
                const sellerDoc = await Seller.findOne({ slug: seller }).lean();
                if (sellerDoc) filter.seller = sellerDoc._id;
            }
        }

        if (minPrice !== '' || maxPrice !== '') {
            filter.price = {};
            if (minPrice !== '' && Number.isFinite(Number(minPrice))) filter.price.$gte = Number(minPrice);
            if (maxPrice !== '' && Number.isFinite(Number(maxPrice))) filter.price.$lte = Number(maxPrice);
        }

        const cleanQ = String(q || req.query.search || '').trim();
        if (cleanQ) {
            const escapedFull = cleanQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const tokens = cleanQ
                .split(/[\s,&+/|()-]+/)
                .map(t => t.trim())
                .filter(t => t.length >= 2);
            const pattern = tokens.length > 1
                ? `${escapedFull}|${tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}`
                : escapedFull;
            const safeRegex = new RegExp(pattern, 'i');
            const searchOr = [
                { name: safeRegex },
                { brand: safeRegex },
                { category: safeRegex },
                { productType: safeRegex },
                { suitableCrops: safeRegex },
                { description: safeRegex },
                { badge: safeRegex },
            ];
            if (filter.$or) {
                filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
                delete filter.$or;
            } else {
                filter.$or = searchOr;
            }
        }

        const sortMap = {
            price_asc: { price: 1 },
            price_desc: { price: -1 },
            newest: { createdAt: -1 },
            rating: { rating: -1, reviewsCount: -1 },
            popular: { salesCount: -1, rating: -1 },
        };
        const sortSpec = sortMap[sort] || sortMap.popular;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const pageSize = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));
        const skip = (pageNum - 1) * pageSize;

        const [total, rawProducts, allForFacets] = await Promise.all([
            Product.countDocuments(filter),
            Product.find(filter).populate('seller').sort(sortSpec).skip(skip).limit(pageSize).lean(),
            Product.find().populate('seller', 'businessName slug').lean(),
        ]);

        const products = rawProducts.map(formatProduct);

        // Compute real facets & highlight sections from actual DB documents
        const brands = [...new Set(allForFacets.map((p) => p.brand))].sort();
        const crops = [...new Set(allForFacets.flatMap((p) => p.suitableCrops || []))].sort();
        const sellersFacet = [];
        const seenSeller = new Set();
        allForFacets.forEach((p) => {
            if (p.seller && !seenSeller.has(String(p.seller._id))) {
                seenSeller.add(String(p.seller._id));
                sellersFacet.push({ id: String(p.seller._id), name: p.seller.businessName });
            }
        });

        const formattedAll = allForFacets.map(formatProduct);
        const sections = {
            featured: formattedAll.filter((p) => p.isFeatured).slice(0, 4),
            bestSellers: [...formattedAll].sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0)).slice(0, 4),
            recentlyAdded: [...formattedAll].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 4),
            specialOffers: formattedAll.filter((p) => p.discountPercent > 0).sort((a, b) => b.discountPercent - a.discountPercent).slice(0, 4),
        };

        return res.json({
            success: true,
            products,
            pagination: {
                total,
                page: pageNum,
                limit: pageSize,
                totalPages: Math.max(1, Math.ceil(total / pageSize)),
            },
            facets: { brands, crops, sellers: sellersFacet },
            sections,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getProductById = async (req, res) => {
    try {
        const prod = await resolveProduct(req.params.id);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });

        const [reviews, relatedRaw] = await Promise.all([
            Review.find({ product: prod._id }).sort({ createdAt: -1 }).lean(),
            Product.find({ categorySlug: prod.categorySlug, _id: { $ne: prod._id } })
                .populate('seller')
                .limit(4)
                .lean(),
        ]);

        return res.json({
            success: true,
            product: formatProduct(prod),
            reviews,
            relatedProducts: relatedRaw.map(formatProduct),
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.compareProducts = async (req, res) => {
    try {
        const ids = Array.isArray(req.body.productIds) ? req.body.productIds.slice(0, 3) : [];
        if (ids.length < 2) {
            return res.status(400).json({ success: false, message: 'Select at least 2 products (up to 3) to compare.' });
        }
        const docs = [];
        for (const id of ids) {
            const p = await resolveProduct(id);
            if (p) docs.push(formatProduct(p));
        }
        return res.json({ success: true, products: docs });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 2. SMART MARKETPLACE AI SHOPPING ASSISTANT
// ==========================================
exports.assistantSearch = async (req, res) => {
    try {
        const query = String(req.body.query || '').trim();
        if (!query) {
            return res.status(400).json({ success: false, message: 'Please enter a marketplace question.' });
        }

        const qLower = query.toLowerCase();
        const filter = {};
        const notes = [];

        // Price cap extraction ("under 2000", "below ₹1,500", "less than 500")
        const priceMatch = qLower.match(/(?:under|below|less than|<=|max)\s*₹?\s*([\d,]+)/i);
        if (priceMatch) {
            const cap = Number(priceMatch[1].replace(/,/g, ''));
            if (Number.isFinite(cap) && cap > 0) {
                filter.price = { $lte: cap };
                notes.push(`price ≤ ₹${cap.toLocaleString('en-IN')}`);
            }
        }

        // Organic intent
        if (qLower.includes('organic') || qLower.includes('bio') || qLower.includes('natural')) {
            filter.isOrganic = true;
            notes.push('organic certified');
        }

        // Category intent mapping
        if (qLower.includes('drip') || qLower.includes('sprinkler') || qLower.includes('irrigation')) {
            filter.categorySlug = 'irrigation-products';
        } else if (qLower.includes('seed') || qLower.includes('sapling')) {
            filter.categorySlug = 'seeds-saplings';
        } else if (qLower.includes('fertilizer') || qLower.includes('urea') || qLower.includes('dap') || qLower.includes('npk') || qLower.includes('nutrient')) {
            if (!filter.isOrganic) filter.categorySlug = 'fertilizers-nutrients';
        } else if (qLower.includes('pesticide') || qLower.includes('fungicide') || qLower.includes('insecticide')) {
            filter.categorySlug = 'pesticides-crop-protection';
        } else if (qLower.includes('equipment') || qLower.includes('sprayer') || qLower.includes('weeder') || qLower.includes('tool') || qLower.includes('meter')) {
            filter.categorySlug = 'agricultural-equipment';
        } else if (qLower.includes('iot') || qLower.includes('sensor') || qLower.includes('esp32') || qLower.includes('controller')) {
            filter.categorySlug = 'farm-technology-iot';
        }

        // Crop intent
        const knownCrops = ['cotton', 'paddy', 'rice', 'wheat', 'tomato', 'chilli', 'maize', 'sugarcane', 'soybean', 'grape'];
        const matchedCrop = knownCrops.find((c) => qLower.includes(c));
        if (matchedCrop) {
            filter.suitableCrops = { $elemMatch: { $regex: new RegExp(matchedCrop, 'i') } };
            notes.push(`suitable for ${matchedCrop}`);
        }

        let results = await Product.find(filter).populate('seller').sort({ rating: -1, salesCount: -1 }).limit(6).lean();

        // Fallback keyword search across text fields if structured filter returned empty
        if (results.length === 0) {
            const tokens = qLower
                .replace(/[^\w\s]/g, ' ')
                .split(/\s+/)
                .filter((t) => t.length > 2 && !['show', 'find', 'me', 'the', 'these', 'three', 'products', 'under', 'compare', 'with', 'for'].includes(t));
            if (tokens.length > 0) {
                const tokenRegex = new RegExp(tokens.join('|'), 'i');
                const fallbackFilter = {
                    ...(filter.price ? { price: filter.price } : {}),
                    $or: [
                        { name: tokenRegex },
                        { brand: tokenRegex },
                        { category: tokenRegex },
                        { productType: tokenRegex },
                        { description: tokenRegex },
                    ],
                };
                results = await Product.find(fallbackFilter).populate('seller').sort({ rating: -1 }).limit(6).lean();
            }
        }

        const formatted = results.map(formatProduct);
        const isCompareIntent = qLower.includes('compare') && formatted.length >= 2;

        const reply = formatted.length > 0
            ? `Found ${formatted.length} real product${formatted.length > 1 ? 's' : ''} in AgriMarketplace${notes.length ? ` (${notes.join(', ')})` : ''}.${isCompareIntent ? ' You can compare them side-by-side below.' : ''}`
            : `No matching products were found in the current AgriMarketplace catalog for "${query}". Try adjusting your price range or category.`;

        return res.json({
            success: true,
            reply,
            compareSuggested: isCompareIntent,
            products: formatted,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 3. CART (AUTHENTICATED PERSISTENCE + STOCK VALIDATION)
// ==========================================
exports.getCart = async (req, res) => {
    try {
        const userId = getUserId(req);
        const cart = await Cart.findOne({ userId }).populate({
            path: 'items.product',
            populate: { path: 'seller' },
        });
        const totals = computeCartTotals(cart ? cart.items : []);
        return res.json({ success: true, cart: totals });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.addToCart = async (req, res) => {
    try {
        const userId = getUserId(req);
        const { productId, quantity = 1 } = req.body;
        const prod = await resolveProduct(productId);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });
        if (prod.stock <= 0) return res.status(400).json({ success: false, message: 'Product is currently out of stock' });

        let cart = await Cart.findOne({ userId });
        if (!cart) cart = new Cart({ userId, items: [] });

        const reqQty = Math.max(1, parseInt(quantity, 10) || 1);
        const existing = cart.items.find((i) => String(i.product) === String(prod._id));
        const nextQty = (existing ? existing.quantity : 0) + reqQty;

        if (nextQty > prod.stock) {
            return res.status(400).json({
                success: false,
                message: `Only ${prod.stock} unit(s) of ${prod.name} available in stock.`,
            });
        }

        if (existing) {
            existing.quantity = nextQty;
        } else {
            cart.items.push({ product: prod._id, sku: prod.sku, quantity: nextQty });
        }
        await cart.save();

        const populated = await Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } });
        return res.json({ success: true, cart: computeCartTotals(populated.items) });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateCartItem = async (req, res) => {
    try {
        const userId = getUserId(req);
        const { productId, quantity } = req.body;
        const prod = await resolveProduct(productId);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });

        const cart = await Cart.findOne({ userId });
        if (!cart) return res.json({ success: true, cart: computeCartTotals([]) });

        const qty = parseInt(quantity, 10) || 0;
        if (qty <= 0) {
            cart.items = cart.items.filter((i) => String(i.product) !== String(prod._id));
        } else {
            if (qty > prod.stock) {
                return res.status(400).json({
                    success: false,
                    message: `Maximum available stock for ${prod.name} is ${prod.stock}.`,
                });
            }
            const existing = cart.items.find((i) => String(i.product) === String(prod._id));
            if (existing) existing.quantity = qty;
            else cart.items.push({ product: prod._id, sku: prod.sku, quantity: qty });
        }
        await cart.save();

        const populated = await Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } });
        return res.json({ success: true, cart: computeCartTotals(populated.items) });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.removeCartItem = async (req, res) => {
    try {
        const userId = getUserId(req);
        const prod = await resolveProduct(req.params.productId);
        const cart = await Cart.findOne({ userId });
        if (cart && prod) {
            cart.items = cart.items.filter((i) => String(i.product) !== String(prod._id));
            await cart.save();
        }
        const populated = await Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } });
        return res.json({ success: true, cart: computeCartTotals(populated ? populated.items : []) });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.syncCart = async (req, res) => {
    try {
        const userId = getUserId(req);
        const incoming = Array.isArray(req.body.items) ? req.body.items : [];
        let cart = await Cart.findOne({ userId });
        if (!cart) cart = new Cart({ userId, items: [] });

        for (const item of incoming) {
            const prod = await resolveProduct(item.productId || item.sku || item.id);
            if (!prod || prod.stock <= 0) continue;
            const qty = Math.max(1, Math.min(parseInt(item.quantity, 10) || 1, prod.stock));
            const existing = cart.items.find((i) => String(i.product) === String(prod._id));
            if (existing) {
                existing.quantity = Math.min(prod.stock, Math.max(existing.quantity, qty));
            } else {
                cart.items.push({ product: prod._id, sku: prod.sku, quantity: qty });
            }
        }
        await cart.save();

        const populated = await Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } });
        return res.json({ success: true, cart: computeCartTotals(populated.items) });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 4. WISHLIST
// ==========================================
exports.getWishlist = async (req, res) => {
    try {
        const userId = getUserId(req);
        const wl = await Wishlist.findOne({ userId }).populate({ path: 'products', populate: { path: 'seller' } });
        const products = (wl ? wl.products : []).filter(Boolean).map(formatProduct);
        return res.json({ success: true, products });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.toggleWishlist = async (req, res) => {
    try {
        const userId = getUserId(req);
        const prod = await resolveProduct(req.body.productId);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });

        let wl = await Wishlist.findOne({ userId });
        if (!wl) wl = new Wishlist({ userId, products: [] });

        const idx = wl.products.findIndex((id) => String(id) === String(prod._id));
        let added = false;
        if (idx >= 0) {
            wl.products.splice(idx, 1);
        } else {
            wl.products.push(prod._id);
            added = true;
        }
        await wl.save();

        const populated = await Wishlist.findOne({ userId }).populate({ path: 'products', populate: { path: 'seller' } });
        return res.json({ success: true, added, products: (populated ? populated.products : []).filter(Boolean).map(formatProduct) });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.moveWishlistToCart = async (req, res) => {
    try {
        const userId = getUserId(req);
        const prod = await resolveProduct(req.body.productId);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });
        if (prod.stock <= 0) return res.status(400).json({ success: false, message: 'Product is out of stock' });

        const wl = await Wishlist.findOne({ userId });
        if (wl) {
            wl.products = wl.products.filter((id) => String(id) !== String(prod._id));
            await wl.save();
        }

        let cart = await Cart.findOne({ userId });
        if (!cart) cart = new Cart({ userId, items: [] });
        const existing = cart.items.find((i) => String(i.product) === String(prod._id));
        if (existing) {
            existing.quantity = Math.min(prod.stock, existing.quantity + 1);
        } else {
            cart.items.push({ product: prod._id, sku: prod.sku, quantity: 1 });
        }
        await cart.save();

        const [popCart, popWl] = await Promise.all([
            Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } }),
            Wishlist.findOne({ userId }).populate({ path: 'products', populate: { path: 'seller' } }),
        ]);

        return res.json({
            success: true,
            cart: computeCartTotals(popCart.items),
            wishlist: (popWl ? popWl.products : []).filter(Boolean).map(formatProduct),
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 5. CHECKOUT, RAZORPAY TEST MODE & ORDERS
// ==========================================
exports.createRazorpayTestOrder = async (req, res) => {
    try {
        const userId = getUserId(req);
        const cart = await Cart.findOne({ userId }).populate('items.product');
        if (!cart || !cart.items.length) {
            return res.status(400).json({ success: false, message: 'Cart is empty' });
        }

        const summary = computeCartTotals(cart.items);
        if (summary.items.length === 0) {
            return res.status(400).json({ success: false, message: 'No in-stock items in cart' });
        }

        const razorpayOrderId = `order_test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        razorpayTestOrders.set(razorpayOrderId, {
            userId,
            amountPaise: summary.finalAmount * 100,
            amountInr: summary.finalAmount,
            createdAt: Date.now(),
        });

        return res.json({
            success: true,
            mode: 'test',
            keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_agrimitra360',
            razorpayOrderId,
            amount: summary.finalAmount * 100,
            currency: 'INR',
            summary,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.placeOrder = async (req, res) => {
    try {
        const userId = getUserId(req);
        const { shippingAddress = {}, paymentMethod = 'COD', paymentDetails = {} } = req.body;

        const requiredFields = ['customerName', 'mobile', 'fullAddress', 'village', 'district', 'state', 'pinCode'];
        for (const f of requiredFields) {
            if (!shippingAddress[f] || String(shippingAddress[f]).trim().length < 2) {
                return res.status(400).json({ success: false, message: `Missing or invalid ${f}` });
            }
        }
        if (!/^\d{6}$/.test(String(shippingAddress.pinCode).trim())) {
            return res.status(400).json({ success: false, message: 'PIN code must be a valid 6-digit number.' });
        }
        if (!['COD', 'UPI', 'RAZORPAY'].includes(paymentMethod)) {
            return res.status(400).json({ success: false, message: 'Unsupported payment method.' });
        }

        const cart = await Cart.findOne({ userId }).populate('items.product');
        if (!cart || !cart.items.length) {
            return res.status(400).json({ success: false, message: 'Your cart is empty.' });
        }

        // Re-verify prices, discounts, and stock strictly from MongoDB
        const verifiedItems = [];
        let subtotal = 0;
        let discountTotal = 0;

        for (const cartItem of cart.items) {
            const dbProd = await Product.findById(cartItem.product?._id || cartItem.product);
            if (!dbProd) {
                return res.status(400).json({ success: false, message: 'One or more products are no longer available.' });
            }
            const qty = Math.max(1, parseInt(cartItem.quantity, 10) || 1);
            if (dbProd.stock < qty) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${dbProd.name}. Available: ${dbProd.stock}.`,
                });
            }
            const unitPrice = dbProd.price;
            const origPrice = dbProd.originalPrice > unitPrice ? dbProd.originalPrice : unitPrice;
            const lineTotal = unitPrice * qty;
            subtotal += lineTotal;
            discountTotal += (origPrice - unitPrice) * qty;

            verifiedItems.push({
                product: dbProd._id,
                sku: dbProd.sku,
                name: dbProd.name,
                brand: dbProd.brand,
                packageSize: dbProd.packageSize,
                image: (dbProd.images && dbProd.images[0]) || '',
                quantity: qty,
                unitPrice,
                originalUnitPrice: origPrice,
                lineTotal,
            });
        }

        const deliveryCharge = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
        const totalAmount = subtotal + deliveryCharge;

        // Server-side payment verification
        let paymentStatus = 'PENDING';
        const verifiedPaymentDetails = {};
        if (paymentMethod === 'RAZORPAY') {
            const rzpOrderId = String(paymentDetails.razorpayOrderId || '').trim();
            const rzpPaymentId = String(paymentDetails.razorpayPaymentId || '').trim();
            const issued = razorpayTestOrders.get(rzpOrderId);
            if (!issued || issued.userId !== userId || issued.amountInr !== totalAmount || !rzpPaymentId.startsWith('pay_')) {
                return res.status(400).json({
                    success: false,
                    message: 'Server-side Razorpay payment verification failed.',
                });
            }
            razorpayTestOrders.delete(rzpOrderId);
            paymentStatus = 'PAID';
            verifiedPaymentDetails.razorpayOrderId = rzpOrderId;
            verifiedPaymentDetails.razorpayPaymentId = rzpPaymentId;
            verifiedPaymentDetails.verifiedAt = new Date();
        } else if (paymentMethod === 'UPI') {
            const upiRef = String(paymentDetails.upiRef || '').trim();
            if (upiRef.length < 6) {
                return res.status(400).json({
                    success: false,
                    message: 'Please enter a valid UPI Transaction Reference / VPA confirmation.',
                });
            }
            paymentStatus = 'PAID';
            verifiedPaymentDetails.upiRef = upiRef;
            verifiedPaymentDetails.verifiedAt = new Date();
        }

        // Atomically decrement stock (with rollback if concurrent request exhausts stock)
        const decremented = [];
        for (const item of verifiedItems) {
            const updated = await Product.findOneAndUpdate(
                { _id: item.product, stock: { $gte: item.quantity } },
                { $inc: { stock: -item.quantity, salesCount: item.quantity } },
                { new: true }
            );
            if (!updated) {
                for (const prev of decremented) {
                    await Product.updateOne({ _id: prev.product }, { $inc: { stock: prev.quantity, salesCount: -prev.quantity } });
                }
                return res.status(409).json({ success: false, message: `Stock changed for ${item.name}. Please retry.` });
            }
            decremented.push(item);
        }

        const initialStatus = paymentStatus === 'PAID' ? 'Confirmed' : 'Order Placed';
        const trackingHistory = [{ stage: 'Order Placed', timestamp: new Date(), note: 'Order received by AgriMarketplace' }];
        if (initialStatus === 'Confirmed') {
            trackingHistory.push({ stage: 'Confirmed', timestamp: new Date(), note: `Payment verified (${paymentMethod})` });
        }

        const order = await Order.create({
            orderNumber: `ORD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
            userId,
            items: verifiedItems,
            subtotal,
            discountTotal,
            deliveryCharge,
            totalAmount,
            shippingAddress: {
                customerName: shippingAddress.customerName.trim(),
                mobile: shippingAddress.mobile.trim(),
                fullAddress: shippingAddress.fullAddress.trim(),
                village: shippingAddress.village.trim(),
                district: shippingAddress.district.trim(),
                state: shippingAddress.state.trim(),
                pinCode: shippingAddress.pinCode.trim(),
            },
            paymentMethod,
            paymentStatus,
            paymentDetails: verifiedPaymentDetails,
            status: initialStatus,
            trackingHistory,
        });

        cart.items = [];
        await cart.save();

        return res.status(201).json({ success: true, order });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getOrders = async (req, res) => {
    try {
        const userId = getUserId(req);
        const orders = await Order.find({ userId }).sort({ createdAt: -1 }).lean();
        return res.json({ success: true, orders, stages: Order.STAGES });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.cancelOrder = async (req, res) => {
    try {
        const userId = getUserId(req);
        const order = await Order.findOne({ _id: req.params.id, userId });
        if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

        const nonCancellable = ['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
        if (nonCancellable.includes(order.status)) {
            return res.status(400).json({ success: false, message: `Order cannot be cancelled in "${order.status}" stage.` });
        }

        for (const item of order.items) {
            await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity, salesCount: -item.quantity } });
        }
        order.status = 'Cancelled';
        if (order.paymentStatus === 'PAID') order.paymentStatus = 'REFUNDED';
        order.trackingHistory.push({ stage: 'Cancelled', timestamp: new Date(), note: 'Cancelled by customer' });
        await order.save();

        return res.json({ success: true, order });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.reorder = async (req, res) => {
    try {
        const userId = getUserId(req);
        const order = await Order.findOne({ _id: req.params.id, userId });
        if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

        let cart = await Cart.findOne({ userId });
        if (!cart) cart = new Cart({ userId, items: [] });

        let addedCount = 0;
        for (const item of order.items) {
            const prod = await Product.findById(item.product);
            if (!prod || prod.stock <= 0) continue;
            const qty = Math.min(item.quantity, prod.stock);
            const existing = cart.items.find((i) => String(i.product) === String(prod._id));
            if (existing) existing.quantity = Math.min(prod.stock, existing.quantity + qty);
            else cart.items.push({ product: prod._id, sku: prod.sku, quantity: qty });
            addedCount++;
        }
        await cart.save();

        const populated = await Cart.findOne({ userId }).populate({ path: 'items.product', populate: { path: 'seller' } });
        return res.json({
            success: true,
            addedCount,
            cart: computeCartTotals(populated.items),
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 6. REVIEWS & RATINGS (VERIFIED PURCHASERS)
// ==========================================
exports.createReview = async (req, res) => {
    try {
        const userId = getUserId(req);
        const prod = await resolveProduct(req.params.id);
        if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });

        const { rating, comment, images = [] } = req.body;
        const numRating = Number(rating);
        if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
            return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5.' });
        }
        if (!comment || String(comment).trim().length < 5) {
            return res.status(400).json({ success: false, message: 'Please write a review of at least 5 characters.' });
        }

        const purchaseOrder = await Order.findOne({
            userId,
            status: { $ne: 'Cancelled' },
            'items.product': prod._id,
        }).sort({ createdAt: -1 });

        if (!purchaseOrder) {
            return res.status(403).json({
                success: false,
                message: 'Only verified purchasers of this product can submit a review.',
            });
        }

        const duplicate = await Review.findOne({
            product: prod._id,
            userId,
            order: purchaseOrder._id,
        });
        if (duplicate) {
            return res.status(409).json({
                success: false,
                message: 'You have already reviewed this purchase.',
            });
        }

        const cleanImages = Array.isArray(images)
            ? images.filter((u) => typeof u === 'string' && (u.startsWith('data:image/') || u.startsWith('https://'))).slice(0, 3)
            : [];

        const review = await Review.create({
            product: prod._id,
            order: purchaseOrder._id,
            userId,
            reviewerName: (req.user && req.user.name) || 'Verified Farmer',
            rating: numRating,
            comment: String(comment).trim(),
            images: cleanImages,
            verifiedPurchase: true,
        });

        // Recompute product and seller ratings from real Review documents
        const prodAgg = await Review.aggregate([
            { $match: { product: prod._id } },
            { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
        ]);
        if (prodAgg[0]) {
            await Product.updateOne(
                { _id: prod._id },
                { $set: { rating: Math.round(prodAgg[0].avg * 10) / 10, reviewsCount: prodAgg[0].count } }
            );
        }

        const sellerAgg = await Product.aggregate([
            { $match: { seller: prod.seller._id || prod.seller, reviewsCount: { $gt: 0 } } },
            { $group: { _id: '$seller', avg: { $avg: '$rating' }, count: { $sum: '$reviewsCount' } } },
        ]);
        if (sellerAgg[0]) {
            await Seller.updateOne(
                { _id: prod.seller._id || prod.seller },
                { $set: { rating: Math.round(sellerAgg[0].avg * 10) / 10, reviewsCount: sellerAgg[0].count } }
            );
        }

        return res.status(201).json({ success: true, review });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ success: false, message: 'Duplicate review for this purchase is not allowed.' });
        }
        return res.status(500).json({ success: false, message: err.message });
    }
};

// ==========================================
// 7. APPROVED SELLER PRODUCT PUBLISHING (RBAC)
// ==========================================
exports.publishSellerProduct = async (req, res) => {
    try {
        const role = (req.user && req.user.role) || 'farmer';
        if (!['seller', 'admin'].includes(role)) {
            return res.status(403).json({ success: false, message: 'Forbidden: Approved seller or admin role required.' });
        }

        const { sellerId, category, complianceInfo, safetyPrecautions } = req.body;
        const seller = await Seller.findById(sellerId);
        if (!seller || !seller.approved || !seller.verified) {
            return res.status(403).json({ success: false, message: 'Only verified and approved sellers can publish products.' });
        }

        if (category === 'Pesticides & Crop Protection') {
            if (!seller.isChemicalAuthorized || !complianceInfo || !safetyPrecautions) {
                return res.status(403).json({
                    success: false,
                    message: 'Regulated agricultural chemicals require an authorized seller license, compliance info, and safety precautions.',
                });
            }
        }

        const product = await Product.create({
            ...req.body,
            seller: seller._id,
            rating: 0,
            reviewsCount: 0,
            salesCount: 0,
        });
        return res.status(201).json({ success: true, product: formatProduct(product) });
    } catch (err) {
        return res.status(400).json({ success: false, message: err.message });
    }
};
