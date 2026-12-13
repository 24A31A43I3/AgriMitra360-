const { Buyer, Crop, Deal, Farmer, Negotiation, NegotiationOutcome } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { createNotification } = require('./notificationService');
const { recordNegotiationOutcomes } = require('./negotiationService');

function generateDealCode() {
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `DEAL-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}-${rand}`;
}

function buildRankedRecommendations(negotiation) {
  const qty = negotiation.quantityQtl;
  const fair = negotiation.predictedFairPrice;

  const ranked = negotiation.participants
    .map((p) => {
      const grossRevenue = Math.round(p.currentOfferPerQtl * qty);
      const transportCost = Math.round(p.estimatedTransportCost || 0);
      const mandiCharges = Math.round(grossRevenue * 0.015 + 25 * qty);
      const netRevenue = grossRevenue - transportCost - mandiCharges;
      const diffFromFair = Math.round(p.currentOfferPerQtl - fair);
      const meetsMin = p.currentOfferPerQtl >= negotiation.farmerMinPrice;

      const reliabilityBonus = (p.paymentReliability || 0.75) * 2000;
      const transportBonus = p.transportationAvailable ? 1000 : 0;
      const verifiedBonus = p.verificationStatus === 'Verified' ? 1500 : 0;
      const minPenalty = meetsMin ? 0 : -1000000;
      const rankScore = netRevenue + reliabilityBonus + transportBonus + verifiedBonus + minPenalty;

      return {
        buyerId: p.buyerId,
        buyerCode: p.buyerCode,
        buyerName: p.buyerName,
        category: p.category,
        location: p.location,
        finalOfferPerQtl: p.currentOfferPerQtl,
        initialOfferPerQtl: p.initialOfferPerQtl,
        quantityQtl: qty,
        grossRevenue,
        transportationCost: transportCost,
        mandiCharges,
        netRevenue,
        diffFromFairPrice: diffFromFair,
        paymentReliability: p.paymentReliability,
        paymentTerms: p.paymentTerms,
        transportationAvailable: p.transportationAvailable,
        verificationStatus: p.verificationStatus,
        isDemoBuyer: p.isDemoBuyer,
        meetsFarmerMin: meetsMin,
        rankScore,
        recommendationReason: meetsMin
          ? `Highest net return (₹${netRevenue.toLocaleString('en-IN')}) with ${Math.round((p.paymentReliability || 0.75) * 100)}% reliability (${p.paymentTerms}).`
          : `Below farmer minimum acceptable price (₹${negotiation.farmerMinPrice}/qtl) — protected.`,
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore);

  return {
    recommended: ranked[0] || null,
    alternatives: ranked.slice(1),
    allOffers: ranked,
  };
}

async function recomputeBuyerReputation(buyerId) {
  const deals = await Deal.find({ buyerId }).lean();
  if (deals.length === 0) return null;

  const completed = deals.filter((d) => d.status === 'Completed' || d.paymentStatus === 'Payment_Completed').length;
  const cancelled = deals.filter((d) => d.status === 'Cancelled').length;
  const disputed = deals.filter((d) => d.status === 'Disputed').length;
  const total = deals.length;

  const punctuality = total > 0 ? Math.max(0.2, Math.min(1.0, (completed + 0.5) / (total + 0.5))) : 0.75;
  const completionRate = total > 0 ? completed / total : 0;
  const repScore = Math.max(
    10,
    Math.min(100, Math.round(50 + completionRate * 45 - cancelled * 10 - disputed * 15))
  );
  const verifiedRating = Number(Math.max(1.0, Math.min(5.0, 2.5 + (repScore / 100) * 2.5)).toFixed(2));

  return Buyer.findByIdAndUpdate(
    buyerId,
    {
      $set: {
        verifiedDealsCount: completed,
        cancelledDealsCount: cancelled,
        disputesCount: disputed,
        paymentPunctualityScore: Number(punctuality.toFixed(2)),
        paymentReliability: Number(punctuality.toFixed(2)),
        reputationScore: repScore,
        rating: verifiedRating,
        isRatingVerified: completed > 0,
      },
    },
    { new: true }
  ).lean();
}

async function acceptDeal({
  negotiationId,
  buyerId,
  allowBelowMinOverride = false,
  idempotencyKey = null,
  actorId = 'farmer',
}) {
  if (idempotencyKey) {
    const existingByKey = await Deal.findOne({ idempotencyKey }).lean();
    if (existingByKey) {
      return existingByKey;
    }
  }

  const negotiation = await Negotiation.findById(negotiationId);
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }

  if (negotiation.status === 'Accepted' || negotiation.acceptedDealId) {
    throw new AppError(
      'A deal has already been accepted for this negotiation. Duplicate deals are not allowed.',
      409,
      'DUPLICATE_DEAL_ACCEPTANCE'
    );
  }

  const recommendations = buildRankedRecommendations(negotiation);
  const chosen = buyerId
    ? recommendations.allOffers.find((o) => String(o.buyerId) === String(buyerId))
    : recommendations.recommended;

  if (!chosen) {
    throw new AppError('Selected buyer offer not found in this negotiation.', 404, 'BUYER_NOT_IN_NEGOTIATION');
  }

  if (!chosen.meetsFarmerMin && !allowBelowMinOverride) {
    throw new AppError(
      `Protection Guard: Offer ₹${chosen.finalOfferPerQtl}/qtl is below farmer minimum acceptable price ₹${negotiation.farmerMinPrice}/qtl.`,
      400,
      'BELOW_FARMER_MINIMUM'
    );
  }

  // Atomic lock on negotiation status to prevent concurrent duplicate deal acceptance
  const lockedNegotiation = await Negotiation.findOneAndUpdate(
    {
      _id: negotiation._id,
      status: { $nin: ['Accepted', 'Rejected'] },
      acceptedDealId: { $exists: false },
    },
    { $set: { status: 'Accepted' } },
    { new: true }
  );

  if (!lockedNegotiation) {
    throw new AppError(
      'A deal has already been accepted for this negotiation (concurrent conflict).',
      409,
      'DUPLICATE_DEAL_ACCEPTANCE'
    );
  }

  const farmer = negotiation.farmerId ? await Farmer.findById(negotiation.farmerId).lean() : null;
  const buyer = await Buyer.findById(chosen.buyerId).lean();

  let deal;
  try {
    deal = await Deal.create({
      dealCode: generateDealCode(),
      negotiationId: negotiation._id,
      farmerId: negotiation.farmerId || undefined,
      buyerId: chosen.buyerId,
      cropId: negotiation.cropId,
      idempotencyKey: idempotencyKey || undefined,
      farmerSnapshot: {
        name: farmer?.name || 'Registered Farmer',
        state: farmer?.state || '',
        district: farmer?.district || '',
      },
      buyerSnapshot: {
        buyerCode: buyer?.buyerCode || chosen.buyerCode,
        businessName: chosen.buyerName,
        category: chosen.category,
        location: chosen.location,
        paymentTerms: chosen.paymentTerms,
        verificationStatus: chosen.verificationStatus,
        isDemoBuyer: chosen.isDemoBuyer,
      },
      cropSnapshot: {
        commodity: negotiation.commodity,
        variety: negotiation.variety,
        grade: negotiation.grade,
        quantityQtl: negotiation.quantityQtl,
        mandi: negotiation.selectedMandi,
      },
      agreedPricePerQtl: chosen.finalOfferPerQtl,
      predictedFairPricePerQtl: negotiation.predictedFairPrice,
      grossRevenue: chosen.grossRevenue,
      transportationCost: chosen.transportationCost,
      mandiCharges: chosen.mandiCharges,
      netRevenue: chosen.netRevenue,
      status: 'Accepted',
      paymentStatus: 'Payment_Pending',
      transportDetails: {
        estimatedTransportCost: chosen.transportationCost,
        deliveryStatus: 'Not Scheduled',
      },
      statusHistory: [
        {
          status: 'Accepted',
          note: 'Farmer accepted final deal offer',
          actorId: String(actorId),
        },
      ],
      mode: negotiation.mode,
      decisionReason: chosen.recommendationReason,
      acceptedAt: new Date(),
    });
  } catch (err) {
    // Rollback negotiation lock if Deal.create fails
    await Negotiation.findByIdAndUpdate(negotiation._id, { $set: { status: 'In_Progress' } });
    throw err;
  }

  await Negotiation.findByIdAndUpdate(negotiation._id, { $set: { acceptedDealId: deal._id } });
  await Crop.findByIdAndUpdate(negotiation.cropId, { status: 'Sold' });
  await Buyer.findByIdAndUpdate(chosen.buyerId, {
    $inc: { currentCommittedQtl: negotiation.quantityQtl },
  });

  await recordNegotiationOutcomes(negotiation, 'Accepted');

  await createNotification({
    recipientRole: 'buyer',
    recipientBuyerId: chosen.buyerId,
    negotiationId: negotiation._id,
    dealId: deal._id,
    type: 'DEAL_ACCEPTED',
    title: `Deal Accepted! (${deal.dealCode})`,
    message: `Farmer accepted your offer of ₹${chosen.finalOfferPerQtl}/qtl for ${negotiation.quantityQtl} qtl ${negotiation.commodity}.`,
  });

  return deal.toObject();
}

async function rejectDeal({ negotiationId, reason = 'Farmer rejected final offers' }) {
  const negotiation = await Negotiation.findById(negotiationId);
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }
  if (negotiation.status === 'Accepted') {
    throw new AppError('Cannot reject an already accepted deal.', 409, 'DEAL_ALREADY_ACCEPTED');
  }

  negotiation.status = 'Rejected';
  negotiation.stoppedReason = reason;
  await negotiation.save();
  await recordNegotiationOutcomes(negotiation, 'Rejected');

  await Promise.all(
    negotiation.participants.map((p) =>
      createNotification({
        recipientRole: 'buyer',
        recipientBuyerId: p.buyerId,
        negotiationId: negotiation._id,
        type: 'DEAL_REJECTED',
        title: `Offer Rejected (${negotiation.negotiationCode})`,
        message: `Farmer rejected final offers for ${negotiation.commodity}: ${reason}`,
      })
    )
  );

  return {
    negotiationId: negotiation._id,
    negotiationCode: negotiation.negotiationCode,
    status: 'Rejected',
    reason,
    rejectedAt: new Date(),
  };
}

async function scheduleDealTransport({
  dealId,
  transporterName,
  transporterPhone,
  vehicleType,
  vehicleCapacityQtl,
  pickupLocation,
  pickupDate,
  actualTransportCost,
  deliveryStatus = 'Pickup_Scheduled',
  actorId = 'system',
  actorRole = 'farmer',
}) {
  const deal = await Deal.findById(dealId);
  if (!deal) throw new AppError('Deal not found', 404, 'DEAL_NOT_FOUND');

  deal.transportDetails = {
    ...(deal.transportDetails || {}),
    transporterName: transporterName || deal.transportDetails?.transporterName || 'Assigned Transporter',
    transporterPhone: transporterPhone || deal.transportDetails?.transporterPhone || '',
    vehicleType: vehicleType || deal.transportDetails?.vehicleType || 'Truck',
    vehicleCapacityQtl: Number(vehicleCapacityQtl || deal.transportDetails?.vehicleCapacityQtl || 100),
    pickupLocation: pickupLocation || deal.transportDetails?.pickupLocation || deal.cropSnapshot?.mandi || '',
    pickupDate: pickupDate ? new Date(pickupDate) : deal.transportDetails?.pickupDate,
    actualTransportCost:
      actualTransportCost !== undefined
        ? Number(actualTransportCost)
        : deal.transportDetails?.actualTransportCost || deal.transportationCost,
    deliveryStatus,
  };
  deal.transportBookingStatus = deliveryStatus;
  if (['Pickup_Scheduled', 'In_Transit', 'Delivered'].includes(deliveryStatus)) {
    deal.status = deliveryStatus;
  }
  if (deliveryStatus === 'Delivered' && deal.paymentStatus === 'Payment_Completed') {
    deal.status = 'Completed';
  }
  const dateLabel = deal.transportDetails.pickupDate
    ? new Date(deal.transportDetails.pickupDate).toISOString().split('T')[0]
    : 'TBD';
  deal.statusHistory.push({
    status: deal.status,
    note: `Transport updated: ${deliveryStatus} on ${dateLabel} (${deal.transportDetails.transporterName})`,
    actorId: String(actorId),
  });
  await deal.save();
  if (deal.status === 'Completed') await recomputeBuyerReputation(deal.buyerId);

  // Notify buyer (and farmer if updated by buyer) in real time
  await createNotification({
    recipientRole: actorRole === 'buyer' ? 'farmer' : 'buyer',
    recipientBuyerId: deal.buyerId,
    negotiationId: deal.negotiationId,
    dealId: deal._id,
    type: 'PICKUP_SCHEDULED',
    title: `Transport Pickup ${deliveryStatus.replace('_', ' ')} (${deal.dealCode})`,
    message: `Pickup scheduled for ${dateLabel} at ${deal.transportDetails.pickupLocation} via ${deal.transportDetails.transporterName} (${deal.transportDetails.vehicleType}).`,
  });

  return deal.toObject();
}

async function updateDealPayment({
  dealId,
  paymentStatus,
  paymentReference,
  paymentMethod = 'Sandbox_Escrow',
  refundStatus,
  actorId = 'system',
}) {
  const deal = await Deal.findById(dealId);
  if (!deal) throw new AppError('Deal not found', 404, 'DEAL_NOT_FOUND');

  deal.paymentStatus = paymentStatus;
  deal.paymentMethod = paymentMethod;
  if (paymentReference) deal.paymentReference = paymentReference;
  if (refundStatus) deal.refundStatus = refundStatus;
  if (paymentStatus === 'Payment_Completed') {
    deal.paymentCompletedAt = new Date();
    if (deal.status === 'Accepted' || deal.status === 'Payment_Pending') {
      deal.status = 'Payment_Completed';
    }
    if (deal.transportDetails?.deliveryStatus === 'Delivered') {
      deal.status = 'Completed';
    }
  }
  deal.statusHistory.push({
    status: deal.status,
    note: `Payment updated (${paymentMethod}): ${paymentStatus}`,
    actorId: String(actorId),
  });
  await deal.save();

  await NegotiationOutcome.updateMany(
    { negotiationId: deal.negotiationId, buyerId: deal.buyerId },
    { $set: { paymentCompleted: paymentStatus === 'Payment_Completed' } }
  );
  await recomputeBuyerReputation(deal.buyerId);

  await Promise.all([
    createNotification({
      recipientRole: 'buyer',
      recipientBuyerId: deal.buyerId,
      negotiationId: deal.negotiationId,
      dealId: deal._id,
      type: 'PAYMENT_UPDATED',
      title: `Payment ${paymentStatus.replace('_', ' ')} (${deal.dealCode})`,
      message: `Payment status updated to ${paymentStatus} (${paymentMethod}${paymentReference ? ` • Ref: ${paymentReference}` : ''}).`,
    }),
    createNotification({
      recipientRole: 'farmer',
      recipientBuyerId: deal.buyerId,
      negotiationId: deal.negotiationId,
      dealId: deal._id,
      type: 'PAYMENT_UPDATED',
      title: `Payment ${paymentStatus.replace('_', ' ')} (${deal.dealCode})`,
      message: `Payment status updated to ${paymentStatus} (${paymentMethod}${paymentReference ? ` • Ref: ${paymentReference}` : ''}).`,
    }),
  ]);

  return deal.toObject();
}

async function cancelOrDisputeDeal({ dealId, action, reason, actorId = 'system' }) {
  const deal = await Deal.findById(dealId);
  if (!deal) throw new AppError('Deal not found', 404, 'DEAL_NOT_FOUND');

  if (action === 'cancel') {
    deal.status = 'Cancelled';
    deal.refundStatus = deal.paymentStatus === 'Payment_Completed' ? 'Refund_Initiated' : 'None';
  } else if (action === 'dispute') {
    deal.status = 'Disputed';
    deal.disputeReason = reason || 'Quality or settlement dispute';
    deal.disputeStatus = 'Open';
  } else {
    throw new AppError('Invalid action. Must be cancel or dispute.', 400, 'VALIDATION_ERROR');
  }

  deal.statusHistory.push({
    status: deal.status,
    note: reason || `Deal ${deal.status}`,
    actorId: String(actorId),
  });
  await deal.save();

  await Buyer.findByIdAndUpdate(deal.buyerId, {
    $inc: { currentCommittedQtl: -(deal.cropSnapshot?.quantityQtl || 0) },
  });
  await NegotiationOutcome.updateMany(
    { negotiationId: deal.negotiationId, buyerId: deal.buyerId },
    { $set: { disputed: action === 'dispute' } }
  );
  await recomputeBuyerReputation(deal.buyerId);
  return deal.toObject();
}

module.exports = {
  buildRankedRecommendations,
  acceptDeal,
  rejectDeal,
  scheduleDealTransport,
  updateDealPayment,
  cancelOrDisputeDeal,
  recomputeBuyerReputation,
};
