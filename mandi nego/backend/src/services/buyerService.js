const { Buyer } = require('../models');

/**
 * Computes suitability match score (0-100) and human-readable reasons for a buyer.
 * Never treats unverified default ratings as verified ratings.
 */
function scoreBuyer(buyer, { grade, quantityQtl, predictedFairPrice, state }) {
  let score = 0;
  const reasons = [];

  // 1. Grade match (20 pts)
  const gradeMatch =
    !buyer.acceptedGrades ||
    buyer.acceptedGrades.length === 0 ||
    buyer.acceptedGrades.includes(grade);
  score += gradeMatch ? 20 : 5;
  if (gradeMatch) reasons.push(`Accepts ${grade}`);

  // 2. Indicative price competitiveness vs predicted fair price (25 pts)
  const fair = Number(predictedFairPrice || buyer.initialOfferedPricePerQtl || 0);
  if (buyer.initialOfferedPricePerQtl && fair > 0) {
    const priceRatio = buyer.initialOfferedPricePerQtl / Math.max(fair, 1);
    const pricePts = Math.min(25, Math.max(5, Math.round(priceRatio * 22)));
    score += pricePts;
    if (priceRatio >= 0.98) reasons.push('Competitive indicative offer vs fair price');
  } else {
    score += 18;
    reasons.push('Quotes price based on crop details');
  }

  // 3. Location proximity (15 pts)
  const sameState = buyer.state?.toLowerCase() === String(state || '').toLowerCase();
  const distScore = Math.max(0, 15 - Math.round((buyer.distanceKm || 40) / 12));
  score += sameState ? Math.min(15, distScore + 3) : distScore;
  if (sameState) reasons.push(`Same state (${buyer.state})`);

  // 4. Verified reputation & transaction history (25 pts)
  if (buyer.isRatingVerified && buyer.verifiedDealsCount > 0) {
    const ratingPts = ((buyer.rating || 4.0) / 5) * 12;
    const punctuality = buyer.paymentPunctualityScore ?? buyer.paymentReliability ?? 0.85;
    const reliabilityPts = punctuality * 13;
    const cancelPenalty = Math.min(8, (buyer.cancelledDealsCount || 0) * 2 + (buyer.disputesCount || 0) * 3);
    score += Math.max(4, Math.round(ratingPts + reliabilityPts - cancelPenalty));
    reasons.push(`Verified (${buyer.verifiedDealsCount} completed deals)`);
  } else {
    // New/unverified history gets neutral baseline, NOT inflated default rating
    score += 12;
    reasons.push('New buyer (no completed deal history yet)');
  }

  // 5. Transport & Available Capacity headroom (15 pts)
  const availableCap = Math.max(0, (buyer.maxPurchasingCapacityQtl || 0) - (buyer.currentCommittedQtl || 0));
  const capacityRatio = Math.min(1, availableCap / Math.max(quantityQtl, 1));
  score += buyer.transportationAvailable ? 8 : 2;
  score += Math.round(capacityRatio * 7);
  if (buyer.transportationAvailable) reasons.push('Includes buyer transport');

  return {
    matchScore: Math.min(100, Math.max(10, score)),
    reasons,
    availableCapacityQtl: availableCap,
  };
}

async function matchBuyers({
  commodity,
  grade,
  quantityQtl,
  state,
  predictedFairPrice,
  mode = 'live',
}) {
  const qty = Number(quantityQtl);
  const query = {
    isActive: true,
    requiredCrops: { $regex: new RegExp(`^${escapeRegex(commodity)}$`, 'i') },
    minQuantityQtl: { $lte: qty },
    maxPurchasingCapacityQtl: { $gte: qty },
  };

  if (mode === 'demo') {
    query.isDemo = true;
  } else {
    query.isDemo = false;
    query.$or = [{ accountStatus: 'ACTIVE' }, { verificationStatus: 'Verified' }];
  }

  const buyers = await Buyer.find(query).lean();

  // Filter strictly by remaining available capacity (maxPurchasingCapacityQtl - currentCommittedQtl)
  const eligibleBuyers = buyers.filter(
    (b) => (b.maxPurchasingCapacityQtl || 0) - (b.currentCommittedQtl || 0) >= qty
  );

  if (eligibleBuyers.length === 0) {
    return {
      commodity,
      quantityQtl: qty,
      mode,
      matchedCount: 0,
      buyers: [],
      message:
        mode === 'demo'
          ? 'No demo buyers matched these crop and quantity requirements.'
          : 'No verified registered buyers matched these crop, grade, and available capacity requirements.',
    };
  }

  const fairPrice = Number(predictedFairPrice || 0);

  const ranked = eligibleBuyers
    .map((buyer) => {
      const scored = scoreBuyer(buyer, {
        grade,
        quantityQtl: qty,
        predictedFairPrice: fairPrice,
        state,
      });
      const priceDiffFromFair =
        fairPrice && buyer.initialOfferedPricePerQtl
          ? Math.round(buyer.initialOfferedPricePerQtl - fairPrice)
          : 0;
      const estimatedTransportCost = buyer.transportationAvailable
        ? 0
        : Math.round((buyer.distanceKm || 30) * 2.2 * qty);

      return {
        buyerId: buyer._id,
        buyerCode: buyer.buyerCode,
        businessName: buyer.businessName,
        category: buyer.category,
        state: buyer.state,
        location: buyer.location,
        distanceKm: buyer.distanceKm,
        requiredCrops: buyer.requiredCrops,
        acceptedGrades: buyer.acceptedGrades,
        maxPurchasingCapacityQtl: buyer.maxPurchasingCapacityQtl,
        availableCapacityQtl: scored.availableCapacityQtl,
        initialOfferedPricePerQtl: buyer.initialOfferedPricePerQtl,
        isConfirmedOffer: false, // Indicative until buyer submits/confirms in negotiation
        priceDiffFromFair,
        rating: buyer.isRatingVerified ? buyer.rating : null,
        isRatingVerified: Boolean(buyer.isRatingVerified),
        reputationScore: buyer.reputationScore || 0,
        verifiedDealsCount: buyer.verifiedDealsCount || 0,
        cancelledDealsCount: buyer.cancelledDealsCount || 0,
        paymentReliability: buyer.isRatingVerified ? buyer.paymentReliability : null,
        paymentTerms: buyer.paymentTerms,
        transportationAvailable: buyer.transportationAvailable,
        estimatedTransportCost,
        verificationStatus: buyer.verificationStatus,
        isDemo: Boolean(buyer.isDemo),
        matchScore: scored.matchScore,
        recommendationReasons: scored.reasons,
        negotiationEligible: scored.matchScore >= 40,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  return {
    commodity,
    quantityQtl: qty,
    mode,
    matchedCount: ranked.length,
    buyers: ranked,
  };
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { matchBuyers, scoreBuyer };
