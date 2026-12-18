const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Order = require('../models/Order');
const { ORDER_STAGES } = require('../models/Order');
const Product = require('../models/Product');
const Seller = require('../models/Seller');

let BuyerModel = null;
let DealModel = null;
let CropModel = null;
let NegotiationModel = null;
let FarmerModel = null;
try {
    BuyerModel = require('../../mandi nego/backend/src/models/Buyer');
    DealModel = require('../../mandi nego/backend/src/models/Deal');
    CropModel = require('../../mandi nego/backend/src/models/Crop');
    NegotiationModel = require('../../mandi nego/backend/src/models/Negotiation');
    FarmerModel = require('../../mandi nego/backend/src/models/Farmer');
} catch (err) {
    console.warn('[AdminController] Optional Mandi models not loaded:', err.message);
}

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';
const JWT_SECRET = process.env.JWT_SECRET || 'agrimitra-dev-secret-2026';

exports.adminLogin = (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Username and password are required.' });
    }
    if (String(username).trim() !== ADMIN_USERNAME || String(password) !== ADMIN_PASSWORD) {
        return res.status(401).json({ success: false, message: 'Invalid admin username or password.' });
    }
    const token = jwt.sign(
        { role: 'ADMIN', username: ADMIN_USERNAME },
        JWT_SECRET,
        { expiresIn: '12h' }
    );
    return res.json({
        success: true,
        token,
        admin: { username: ADMIN_USERNAME, role: 'ADMIN' }
    });
};

exports.verifyAdminToken = (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
        return res.status(401).json({ success: false, message: 'Admin authorization token required.' });
    }
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (!decoded || decoded.role !== 'ADMIN') {
            return res.status(403).json({ success: false, message: 'Admin access denied.' });
        }
        req.admin = decoded;
        return next();
    } catch (err) {
        return res.status(401).json({ success: false, message: 'Invalid or expired admin session.' });
    }
};

exports.getAdminOverview = async (req, res) => {
    try {
        const dbConnected = mongoose.connection.readyState === 1;

        let farmers = [];
        let orders = [];
        let buyers = [];
        let deals = [];
        let crops = [];
        let negotiations = [];
        let products = [];

        if (dbConnected) {
            [farmers, orders, products] = await Promise.all([
                User.find({}).sort({ createdAt: -1 }).lean(),
                Order.find({}).sort({ createdAt: -1 }).lean(),
                Product.find({}).populate('seller', 'businessName').sort({ createdAt: -1 }).lean()
            ]);

            if (BuyerModel) {
                buyers = await BuyerModel.find({}).sort({ createdAt: -1 }).lean();
            }
            if (DealModel) {
                deals = await DealModel.find({})
                    .populate('farmerId', 'name phone mobile state district location')
                    .populate('buyerId', 'businessName buyerCode category mobile email location state paymentTerms verificationStatus')
                    .populate('cropId', 'cropName variety grade quantityQtl preferredMandi state district')
                    .sort({ createdAt: -1 })
                    .limit(100)
                    .lean();
            }
            if (CropModel) {
                crops = await CropModel.find({})
                    .populate('farmerId', 'name phone mobile state district location')
                    .sort({ createdAt: -1 })
                    .limit(100)
                    .lean();
            }
            if (NegotiationModel) {
                negotiations = await NegotiationModel.find({})
                    .populate('farmerId', 'name phone mobile state district')
                    .sort({ createdAt: -1 })
                    .limit(100)
                    .lean();
            }
        }

        const pendingBuyers = buyers.filter(
            b => b.verificationStatus === 'Pending' || b.accountStatus === 'PENDING_ACTIVATION'
        );
        const pendingFarmers = farmers.filter(
            f => f.onboardingCompleted && f.approvalStatus === 'PENDING'
        );

        const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

        return res.json({
            success: true,
            dbConnected,
            stats: {
                totalFarmers: farmers.length,
                totalBuyers: buyers.length,
                pendingBuyerApprovals: pendingBuyers.length,
                pendingFarmerApprovals: pendingFarmers.length,
                totalOrders: orders.length,
                totalOrderRevenue: Math.round(totalRevenue),
                totalMandiDeals: deals.length,
                totalCropListings: crops.length,
                totalProducts: products.length
            },
            farmers,
            buyers,
            pendingBuyers,
            pendingFarmers,
            orders,
            deals,
            crops,
            negotiations,
            products,
            orderStages: [...(ORDER_STAGES || ['Order Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered']), 'Cancelled']
        });
    } catch (error) {
        console.error('[Admin Overview Error]', error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.decideBuyerApproval = async (req, res) => {
    try {
        if (!BuyerModel) {
            return res.status(503).json({ success: false, message: 'Buyer model unavailable.' });
        }
        const { id } = req.params;
        const { decision, reason } = req.body || {};
        const normalized = String(decision || '').toUpperCase();

        if (!['APPROVE', 'REJECT'].includes(normalized)) {
            return res.status(400).json({ success: false, message: 'Decision must be APPROVE or REJECT.' });
        }

        const update = normalized === 'APPROVE'
            ? {
                accountStatus: 'ACTIVE',
                verificationStatus: 'Verified',
                activatedAt: new Date(),
                rejectionReason: ''
            }
            : {
                accountStatus: 'SUSPENDED',
                verificationStatus: 'Rejected',
                rejectionReason: String(reason || 'Rejected by AgriMitra Admin').trim()
            };

        const buyer = await BuyerModel.findByIdAndUpdate(id, { $set: update }, { new: true }).lean();
        if (!buyer) {
            return res.status(404).json({ success: false, message: 'Buyer not found.' });
        }

        return res.json({
            success: true,
            message: normalized === 'APPROVE' ? `Approved buyer ${buyer.businessName}` : `Rejected buyer ${buyer.businessName}`,
            buyer
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.updateOrderStatus = async (req, res) => {
    try {
        const { orderNumber } = req.params;
        const { orderStatus, paymentStatus, note } = req.body || {};
        if (!orderStatus && !paymentStatus) {
            return res.status(400).json({ success: false, message: 'orderStatus or paymentStatus is required.' });
        }

        const order = await Order.findOne({ orderNumber });
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found.' });
        }

        if (orderStatus) {
            order.status = orderStatus;
            if (orderStatus === 'Delivered' && !paymentStatus) {
                order.paymentStatus = 'PAID';
            }
            order.trackingHistory = order.trackingHistory || [];
            order.trackingHistory.push({
                stage: orderStatus,
                note: note ? String(note).trim() : 'Updated by Admin Portal',
                timestamp: new Date()
            });
        }
        if (paymentStatus) {
            order.paymentStatus = String(paymentStatus).toUpperCase();
        }
        await order.save();

        return res.json({ success: true, order });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.createProduct = async (req, res) => {
    try {
        const { name, brand, category, description, price, originalPrice, packageSize, stock, image, isOrganic } = req.body || {};
        if (!name || !category || !price) {
            return res.status(400).json({ success: false, message: 'Name, category, and price are required.' });
        }
        let defaultSeller = await Seller.findOne({}).lean();
        if (!defaultSeller) {
            defaultSeller = await Seller.create({ businessName: 'AgriMitra Verified Store', verified: true, location: 'Andhra Pradesh' });
        }
        const sku = `AGRI-${Date.now().toString().slice(-6)}`;
        const categorySlug = String(category).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const product = await Product.create({
            sku,
            name: String(name).trim(),
            brand: String(brand || 'AgriMitra').trim(),
            category,
            categorySlug,
            description: String(description || `${name} for high-yield farming.`).trim(),
            price: Number(price),
            originalPrice: Number(originalPrice) || Number(price),
            packageSize: String(packageSize || '1 Unit').trim(),
            stock: Math.max(0, Number(stock) || 0),
            seller: defaultSeller._id,
            isOrganic: Boolean(isOrganic),
            images: image ? [String(image).trim()] : []
        });
        return res.status(201).json({ success: true, product });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.updateProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const { price, originalPrice, stock, name, packageSize } = req.body || {};
        const updates = {};
        if (price !== undefined && !Number.isNaN(Number(price))) updates.price = Math.max(1, Number(price));
        if (originalPrice !== undefined && !Number.isNaN(Number(originalPrice))) updates.originalPrice = Math.max(0, Number(originalPrice));
        if (stock !== undefined && !Number.isNaN(Number(stock))) updates.stock = Math.max(0, Number(stock));
        if (name) updates.name = String(name).trim();
        if (packageSize) updates.packageSize = String(packageSize).trim();

        const product = await Product.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
        if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
        return res.json({ success: true, product });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const deleted = await Product.findByIdAndDelete(id).lean();
        if (!deleted) return res.status(404).json({ success: false, message: 'Product not found.' });
        return res.json({ success: true, message: 'Product deleted.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.toggleFarmerStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive, reason } = req.body || {};
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ success: false, message: 'isActive boolean is required.' });
        }
        const farmer = await User.findByIdAndUpdate(
            id,
            {
                $set: {
                    isActive,
                    deactivatedReason: isActive ? '' : String(reason || 'Deactivated by AgriMitra Admin').trim()
                }
            },
            { new: true }
        ).lean();
        if (!farmer) {
            return res.status(404).json({ success: false, message: 'Farmer not found.' });
        }
        return res.json({
            success: true,
            message: isActive ? `Activated farmer ${farmer.name || farmer.phone}` : `Deactivated farmer ${farmer.name || farmer.phone}`,
            farmer
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.toggleBuyerStatus = async (req, res) => {
    try {
        if (!BuyerModel) {
            return res.status(503).json({ success: false, message: 'Buyer model unavailable.' });
        }
        const { id } = req.params;
        const { isActive, reason } = req.body || {};
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ success: false, message: 'isActive boolean is required.' });
        }
        const update = isActive
            ? {
                isActive: true,
                accountStatus: 'ACTIVE',
                verificationStatus: 'Verified',
                activatedAt: new Date(),
                rejectionReason: ''
            }
            : {
                isActive: false,
                accountStatus: 'SUSPENDED',
                rejectionReason: String(reason || 'Deactivated by AgriMitra Admin').trim()
            };

        const buyer = await BuyerModel.findByIdAndUpdate(id, { $set: update }, { new: true }).lean();
        if (!buyer) {
            return res.status(404).json({ success: false, message: 'Buyer not found.' });
        }
        return res.json({
            success: true,
            message: isActive ? `Activated buyer ${buyer.businessName}` : `Deactivated buyer ${buyer.businessName}`,
            buyer
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.decideFarmerApproval = async (req, res) => {
    try {
        const { id } = req.params;
        const { decision, reason } = req.body || {};
        const normalized = String(decision || '').toUpperCase();
        if (!['APPROVE', 'REJECT'].includes(normalized)) {
            return res.status(400).json({ success: false, message: 'Decision must be APPROVE or REJECT.' });
        }
        const update = normalized === 'APPROVE'
            ? { approvalStatus: 'APPROVED', isActive: true, rejectionReason: '', deactivatedReason: '' }
            : { approvalStatus: 'REJECTED', rejectionReason: String(reason || 'Rejected by AgriMitra Admin').trim() };

        const farmer = await User.findByIdAndUpdate(id, { $set: update }, { new: true }).lean();
        if (!farmer) {
            return res.status(404).json({ success: false, message: 'Farmer not found.' });
        }
        return res.json({
            success: true,
            message: normalized === 'APPROVE' ? `Approved farmer ${farmer.name || farmer.phone}` : `Rejected farmer ${farmer.name || farmer.phone}`,
            farmer
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.deleteFarmer = async (req, res) => {
    try {
        const { id } = req.params;
        const deleted = await User.findByIdAndDelete(id).lean();
        if (!deleted) {
            return res.status(404).json({ success: false, message: 'Farmer not found.' });
        }
        return res.json({
            success: true,
            message: `Deleted farmer ${deleted.name || deleted.phone} from database.`
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.deleteBuyer = async (req, res) => {
    try {
        if (!BuyerModel) {
            return res.status(503).json({ success: false, message: 'Buyer model unavailable.' });
        }
        const { id } = req.params;
        const deleted = await BuyerModel.findByIdAndDelete(id).lean();
        if (!deleted) {
            return res.status(404).json({ success: false, message: 'Buyer not found.' });
        }
        return res.json({
            success: true,
            message: `Deleted buyer ${deleted.businessName || deleted.username} from database.`
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};
