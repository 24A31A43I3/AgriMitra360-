const mongoose = require('mongoose');

const ORDER_STAGES = [
    'Order Placed',
    'Confirmed',
    'Processing',
    'Packed',
    'Shipped',
    'Out for Delivery',
    'Delivered',
];

const OrderItemSchema = new mongoose.Schema(
    {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceProduct', required: true },
        sku: { type: String, required: true },
        name: { type: String, required: true },
        brand: { type: String, default: '' },
        packageSize: { type: String, default: '' },
        image: { type: String, default: '' },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 1 },
        originalUnitPrice: { type: Number, default: 0 },
        lineTotal: { type: Number, required: true, min: 1 },
    },
    { _id: false }
);

const OrderSchema = new mongoose.Schema(
    {
        orderNumber: { type: String, required: true, unique: true, index: true },
        userId: { type: String, required: true, index: true },
        items: { type: [OrderItemSchema], required: true },
        subtotal: { type: Number, required: true },
        discountTotal: { type: Number, default: 0 },
        deliveryCharge: { type: Number, default: 0 },
        totalAmount: { type: Number, required: true },
        shippingAddress: {
            customerName: { type: String, required: true, trim: true },
            mobile: { type: String, required: true, trim: true },
            fullAddress: { type: String, required: true, trim: true },
            village: { type: String, required: true, trim: true },
            district: { type: String, required: true, trim: true },
            state: { type: String, required: true, trim: true },
            pinCode: { type: String, required: true, trim: true },
        },
        paymentMethod: {
            type: String,
            enum: ['COD', 'UPI', 'RAZORPAY'],
            required: true,
        },
        paymentStatus: {
            type: String,
            enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'],
            default: 'PENDING',
        },
        paymentDetails: {
            razorpayOrderId: { type: String, default: '' },
            razorpayPaymentId: { type: String, default: '' },
            upiRef: { type: String, default: '' },
            verifiedAt: { type: Date },
        },
        status: {
            type: String,
            enum: [...ORDER_STAGES, 'Cancelled'],
            default: 'Order Placed',
            index: true,
        },
        trackingHistory: [
            {
                stage: { type: String, required: true },
                timestamp: { type: Date, default: Date.now },
                note: { type: String, default: '' },
            },
        ],
    },
    { timestamps: true, collection: 'agrimarket_orders' }
);

OrderSchema.statics.STAGES = ORDER_STAGES;

module.exports = mongoose.models.MarketplaceOrder || mongoose.model('MarketplaceOrder', OrderSchema);
