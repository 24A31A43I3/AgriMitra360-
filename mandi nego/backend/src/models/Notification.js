const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipientRole: {
      type: String,
      enum: ['farmer', 'buyer'],
      required: true,
      index: true,
    },
    recipientBuyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      index: true,
    },
    negotiationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Negotiation',
      index: true,
    },
    dealId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deal',
    },
    type: {
      type: String,
      enum: [
        'NEGOTIATION_STARTED',
        'AI_COUNTEROFFER',
        'BUYER_OFFER',
        'PROTECTION_BLOCKED',
        'DEAL_ACCEPTED',
        'DEAL_REJECTED',
        'NEGOTIATION_STOPPED',
        'BUYER_WALKED_AWAY',
        'PICKUP_SCHEDULED',
        'PAYMENT_UPDATED',
      ],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false, index: true },
    isArchived: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: 'notifications' }
);

notificationSchema.index({ recipientRole: 1, recipientBuyerId: 1, isArchived: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
