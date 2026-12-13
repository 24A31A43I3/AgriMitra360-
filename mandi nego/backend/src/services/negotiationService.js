const {
  Buyer,
  Crop,
  Negotiation,
  NegotiationOffer,
  NegotiationOutcome,
  Notification,
} = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { createNotification } = require('./notificationService');
const { emitToFarmer, emitToBuyer } = require('./realtimeHub');

function generateCode(prefix) {
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-6)}-${rand}`;
}

async function getHistoricalStats(commodity, buyerIds = []) {
  const outcomes = await NegotiationOutcome.find({ commodity })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  if (outcomes.length < 3) {
    return {
      learningSource: 'TRANSPARENT_RULE_FALLBACK',
      sampleCount: outcomes.length,
      avgConcessionPct: 0.55,
      acceptanceRate: 0.5,
      buyerHistory: {},
    };
  }

  let totalConcession = 0;
  let acceptedCount = 0;
  const buyerHistory = {};

  for (const o of outcomes) {
    if (o.outcome === 'Accepted') acceptedCount += 1;
    const init = Math.max(1, o.initialOfferPerQtl);
    totalConcession += Math.max(0, (o.finalPricePerQtl - init) / init);

    const bKey = String(o.buyerId);
    if (!buyerHistory[bKey]) {
      buyerHistory[bKey] = { count: 0, accepted: 0, avgLiftPct: 0 };
    }
    buyerHistory[bKey].count += 1;
    if (o.outcome === 'Accepted') buyerHistory[bKey].accepted += 1;
    buyerHistory[bKey].avgLiftPct += Math.max(0, (o.finalPricePerQtl - init) / init);
  }

  for (const bKey of Object.keys(buyerHistory)) {
    const bh = buyerHistory[bKey];
    bh.avgLiftPct = bh.avgLiftPct / Math.max(1, bh.count);
  }

  return {
    learningSource: 'HISTORICAL_OUTCOMES',
    sampleCount: outcomes.length,
    avgConcessionPct: Math.min(0.85, Math.max(0.25, totalConcession / outcomes.length + 0.35)),
    acceptanceRate: acceptedCount / outcomes.length,
    buyerHistory,
    relevantBuyerCount: buyerIds.filter((id) => buyerHistory[String(id)]).length,
  };
}

async function computeAdaptiveDecision({ negotiation, crop }) {
  const buyerIds = (negotiation.participants || []).map((p) => p.buyerId);
  const hist = await getHistoricalStats(negotiation.commodity, buyerIds);

  const activeParticipants = (negotiation.participants || []).filter(
    (p) => !['Walked_Away', 'Stopped'].includes(p.status)
  );
  const validOffers = activeParticipants.filter(
    (p) => p.currentOfferPerQtl >= negotiation.farmerMinPrice
  );
  const bestOffer = validOffers.reduce(
    (max, p) => (p.currentOfferPerQtl > max ? p.currentOfferPerQtl : max),
    0
  );

  const perishability = crop?.perishability || 'Medium';
  const urgency = crop?.urgency || 'Normal';
  const isUrgent = perishability === 'High' || urgency === 'Urgent';

  const trendFactor =
    negotiation.marketTrend === 'Increasing'
      ? 1.03
      : negotiation.marketTrend === 'Decreasing'
        ? 0.98
        : 1.0;

  const targetAnchor = Math.max(
    negotiation.farmerMinPrice,
    Math.round(Math.max(negotiation.farmerExpectedPrice, negotiation.predictedFairPrice) * trendFactor)
  );

  // Adaptive counteroffer price weighted by urgency, remaining rounds, and historical concession
  const roundProgress = negotiation.currentRound / Math.max(1, negotiation.maxRounds);
  const urgencyBoost = isUrgent ? 0.2 : 0.0;
  const concessionWeight = Math.min(0.9, hist.avgConcessionPct * (0.4 + roundProgress * 0.6) + urgencyBoost);
  const rawCounter = Math.round(
    targetAnchor - (targetAnchor - negotiation.farmerMinPrice) * concessionWeight * 0.55
  );
  const suggestedCounterPrice = Math.max(negotiation.farmerMinPrice, rawCounter);

  let recommendedAction = 'COUNTER';
  let reasoning = '';

  if (activeParticipants.length === 0) {
    recommendedAction = 'STOP_UNPRODUCTIVE';
    reasoning = 'All matched buyers have walked away or stopped. Recommend stopping and inviting new buyers.';
  } else if (validOffers.length === 0 && negotiation.currentRound >= negotiation.maxRounds) {
    recommendedAction = 'STOP_UNPRODUCTIVE';
    reasoning = `No buyer met your minimum acceptable price (₹${negotiation.farmerMinPrice}/qtl) by the final round.`;
  } else if (bestOffer >= targetAnchor || (isUrgent && bestOffer >= negotiation.predictedFairPrice * 0.99 && bestOffer >= negotiation.farmerMinPrice)) {
    recommendedAction = 'ACCEPT_RECOMMENDED';
    reasoning = isUrgent
      ? `Best offer (₹${bestOffer}/qtl) meets fair value and crop urgency/perishability is ${perishability}/${urgency}.`
      : `Best offer (₹${bestOffer}/qtl) meets or exceeds your adaptive target (₹${targetAnchor}/qtl).`;
  } else if (activeParticipants.length === 1 && validOffers.length === 0) {
    recommendedAction = 'INVITE_MORE_BUYERS';
    reasoning = `Only 1 active buyer and offer is below farmer minimum (₹${negotiation.farmerMinPrice}/qtl). Inviting additional buyers increases leverage.`;
  } else if (negotiation.mode === 'live' && activeParticipants.some((p) => p.status === 'Active')) {
    recommendedAction = 'COUNTER';
    reasoning = `Counter at ₹${suggestedCounterPrice}/qtl (${hist.learningSource === 'HISTORICAL_OUTCOMES' ? `calibrated from ${hist.sampleCount} historical outcomes` : 'transparent fallback heuristic'}).`;
  } else {
    recommendedAction = 'COUNTER';
    reasoning = `Continue negotiation with counteroffer ₹${suggestedCounterPrice}/qtl (Market trend: ${negotiation.marketTrend}).`;
  }

  return {
    recommendedAction,
    suggestedCounterPrice,
    bestValidOffer: bestOffer,
    targetAnchor,
    reasoning,
    learningSource: hist.learningSource,
    historicalSampleCount: hist.sampleCount,
    perishability,
    urgency,
    computedAt: new Date().toISOString(),
  };
}

function simulateDemoBuyerResponse({ participant, counterAsk, farmerMinPrice, round, maxRounds }) {
  const maxBudget = Number(participant.maxBudgetPerQtl || participant.initialOfferPerQtl * 1.12);
  const current = Number(participant.currentOfferPerQtl);

  if (current >= counterAsk) {
    return {
      newOffer: current,
      status: 'Accepted_Candidate',
      offerStatus: 'Held_Firm',
      message: `[Demo Buyer] ${participant.buyerName} holds firm at ₹${current}/qtl, meeting target ask.`,
    };
  }

  const gap = Math.min(counterAsk, maxBudget) - current;
  if (gap <= 0) {
    const belowMin = current < farmerMinPrice;
    return {
      newOffer: current,
      status: belowMin ? 'Below_Min_Blocked' : 'Active',
      offerStatus: belowMin ? 'Blocked_Below_Min' : 'Held_Firm',
      message: belowMin
        ? `[Demo Buyer] ${participant.buyerName} capped at ₹${current}/qtl (below farmer minimum ₹${farmerMinPrice}/qtl).`
        : `[Demo Buyer] ${participant.buyerName} reached budget ceiling at ₹${current}/qtl.`,
    };
  }

  const stepRatio = 0.45 + (round / Math.max(maxRounds, 1)) * 0.35;
  const step = Math.max(10, Math.round(gap * Math.min(0.85, stepRatio)));
  const newOffer = Math.min(Math.round(maxBudget), current + step);

  if (newOffer < farmerMinPrice && round === maxRounds) {
    return {
      newOffer,
      status: 'Below_Min_Blocked',
      offerStatus: 'Blocked_Below_Min',
      message: `[Demo Buyer] ${participant.buyerName} offered ₹${newOffer}/qtl — blocked by Farmer Min Protection (₹${farmerMinPrice}/qtl).`,
    };
  }

  return {
    newOffer,
    status: newOffer >= counterAsk ? 'Accepted_Candidate' : 'Improved',
    offerStatus: 'Improved',
    message: `[Demo Buyer] ${participant.buyerName} improved offer from ₹${current}/qtl to ₹${newOffer}/qtl.`,
  };
}

function evaluateBestParticipant(participants, quantityQtl, farmerMinPrice) {
  const validCandidates = participants.filter((p) => p.currentOfferPerQtl >= farmerMinPrice);
  const pool = validCandidates.length > 0 ? validCandidates : participants;

  let best = null;
  let bestNet = -Infinity;

  for (const p of pool) {
    const gross = p.currentOfferPerQtl * quantityQtl;
    const net = gross - (p.estimatedTransportCost || 0);
    const composite = net + (p.paymentReliability || 0.75) * 500;
    if (!best || composite > bestNet) {
      best = p;
      bestNet = composite;
    }
  }

  return best
    ? {
        bestOfferBuyerId: best.buyerId,
        bestOfferPerQtl: best.currentOfferPerQtl,
        bestNetRevenue: Math.round(best.currentOfferPerQtl * quantityQtl - (best.estimatedTransportCost || 0)),
        meetsFarmerMin: best.currentOfferPerQtl >= farmerMinPrice,
      }
    : {
        bestOfferBuyerId: null,
        bestOfferPerQtl: 0,
        bestNetRevenue: 0,
        meetsFarmerMin: false,
      };
}

async function recordNegotiationOutcomes(negotiation, outcomeLabel) {
  const docs = (negotiation.participants || []).map((p) => ({
    negotiationId: negotiation._id,
    buyerId: p.buyerId,
    commodity: negotiation.commodity,
    grade: negotiation.grade,
    quantityQtl: negotiation.quantityQtl,
    predictedFairPrice: negotiation.predictedFairPrice,
    farmerMinPrice: negotiation.farmerMinPrice,
    initialOfferPerQtl: p.initialOfferPerQtl,
    finalPricePerQtl: p.currentOfferPerQtl,
    finalNetReturn: Math.round(p.currentOfferPerQtl * negotiation.quantityQtl - (p.estimatedTransportCost || 0)),
    roundsCount: negotiation.currentRound,
    outcome: outcomeLabel,
  }));
  if (docs.length > 0) {
    await NegotiationOutcome.insertMany(docs);
  }
}

async function checkAndHandleExpiration(negotiation) {
  if (
    negotiation.expiresAt &&
    new Date(negotiation.expiresAt).getTime() < Date.now() &&
    ['Initialized', 'In_Progress'].includes(negotiation.status)
  ) {
    negotiation.status = 'Stopped';
    negotiation.stoppedReason = 'Negotiation timeout expired';
    await negotiation.save();
    await recordNegotiationOutcomes(negotiation, 'Expired');
    return true;
  }
  return false;
}

async function startNegotiation({
  cropId,
  buyerIds,
  selectedMandi,
  predictedFairPrice,
  marketTrend = 'Stable',
  predictionId = null,
  mode = 'live',
  strategy = 'balanced',
  maxRounds = 5,
  timeoutHours = 24,
  farmerId = null,
}) {
  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new AppError('Crop record not found', 404, 'CROP_NOT_FOUND');
  }

  const buyersQuery =
    Array.isArray(buyerIds) && buyerIds.length > 0
      ? {
          _id: { $in: buyerIds },
          isActive: true,
          isDemo: mode === 'demo',
          ...(mode === 'live' ? { $or: [{ accountStatus: 'ACTIVE' }, { verificationStatus: 'Verified' }] } : {}),
        }
      : {
          isActive: true,
          isDemo: mode === 'demo',
          ...(mode === 'live' ? { $or: [{ accountStatus: 'ACTIVE' }, { verificationStatus: 'Verified' }] } : {}),
          requiredCrops: { $regex: new RegExp(`^${crop.cropName}$`, 'i') },
          maxPurchasingCapacityQtl: { $gte: crop.quantityQtl },
        };

  const buyers = await Buyer.find(buyersQuery).limit(6).lean();
  if (buyers.length === 0) {
    throw new AppError(
      mode === 'demo'
        ? 'No demo buyers available to start demo negotiation.'
        : 'No verified buyers available to start live negotiation for this crop.',
      400,
      'NO_MATCHING_BUYERS'
    );
  }

  const initialAsk = Math.max(
    crop.expectedPricePerQtl,
    Math.round(Number(predictedFairPrice || crop.expectedPricePerQtl))
  );

  const participants = buyers.map((b) => {
    const estTransport = b.transportationAvailable
      ? 0
      : Math.round((b.distanceKm || 30) * 2.2 * crop.quantityQtl);
    // In live mode, buyers quote their own price after inspecting the crop details
    const startingOffer = mode === 'demo' ? Number(b.initialOfferedPricePerQtl || 0) : 0;
    return {
      buyerId: b._id,
      buyerCode: b.buyerCode,
      buyerName: b.businessName,
      category: b.category,
      location: b.location,
      distanceKm: b.distanceKm || 30,
      initialOfferPerQtl: startingOffer,
      currentOfferPerQtl: startingOffer,
      latestCounterPerQtl: initialAsk,
      maxBudgetPerQtl: b.maxBudgetPerQtl,
      rating: b.isRatingVerified ? b.rating : null,
      paymentReliability: b.paymentReliability || 0.75,
      paymentTerms: b.paymentTerms,
      transportationAvailable: Boolean(b.transportationAvailable),
      estimatedTransportCost: estTransport,
      verificationStatus: b.verificationStatus,
      isDemoBuyer: Boolean(b.isDemo),
      status: startingOffer > 0 && startingOffer >= crop.minAcceptablePricePerQtl ? 'Improved' : 'Active',
    };
  });

  const bestSummary = evaluateBestParticipant(
    participants,
    crop.quantityQtl,
    crop.minAcceptablePricePerQtl
  );

  const negotiation = await Negotiation.create({
    negotiationCode: generateCode('NEG'),
    farmerId: farmerId || crop.farmerId || undefined,
    cropId: crop._id,
    predictionId: predictionId || undefined,
    commodity: crop.cropName,
    variety: crop.variety,
    grade: crop.grade,
    quantityQtl: crop.quantityQtl,
    selectedMandi: selectedMandi || crop.preferredMandi || crop.district,
    predictedFairPrice: Number(predictedFairPrice || crop.expectedPricePerQtl),
    farmerExpectedPrice: crop.expectedPricePerQtl,
    farmerMinPrice: crop.minAcceptablePricePerQtl,
    marketTrend,
    mode,
    strategy,
    currentRound: 1,
    maxRounds: Math.min(10, Math.max(1, Number(maxRounds || 5))),
    status: 'In_Progress',
    participants,
    bestOfferBuyerId: bestSummary.bestOfferBuyerId,
    bestOfferPerQtl: bestSummary.bestOfferPerQtl,
    bestNetRevenue: bestSummary.bestNetRevenue,
    expiresAt: new Date(Date.now() + Number(timeoutHours || 24) * 60 * 60 * 1000),
  });

  const adaptive = await computeAdaptiveDecision({ negotiation, crop });
  negotiation.lastActionRecommendation = adaptive;
  await negotiation.save();

  const offerDocs = participants.map((p) => ({
    negotiationId: negotiation._id,
    round: 1,
    buyerId: p.buyerId,
    buyerName: p.buyerName,
    actor: 'AI_NEGOTIATOR',
    responseOrigin: 'AI_COUNTER_STRATEGY',
    offeredPricePerQtl: p.initialOfferPerQtl,
    counterPricePerQtl: initialAsk,
    belowFarmerMin: p.initialOfferPerQtl < crop.minAcceptablePricePerQtl,
    status: 'Initial_Ask',
    message: p.initialOfferPerQtl > 0
      ? `AI Negotiator opened Round 1 at ₹${initialAsk}/qtl (Indicative buyer price: ₹${p.initialOfferPerQtl}/qtl).`
      : `Farmer started Round 1 at ₹${initialAsk}/qtl. Awaiting ${p.buyerName}'s quote based on crop details.`,
  }));
  await NegotiationOffer.insertMany(offerDocs);
  await Crop.findByIdAndUpdate(crop._id, { status: 'Negotiating' });

  await Promise.all(
    participants.map((p) =>
      createNotification({
        recipientRole: 'buyer',
        recipientBuyerId: p.buyerId,
        negotiationId: negotiation._id,
        type: 'NEGOTIATION_STARTED',
        title: `New Negotiation: ${crop.cropName} (${crop.quantityQtl} qtl)`,
        message: `Farmer opened Round 1 at ₹${initialAsk}/qtl for ${crop.cropName} (${crop.variety}) @ ${negotiation.selectedMandi}.`,
      })
    )
  );

  return {
    negotiation: await Negotiation.findById(negotiation._id).lean(),
    offers: await NegotiationOffer.find({ negotiationId: negotiation._id })
      .sort({ round: 1, createdAt: 1 })
      .lean(),
    bestSummary,
    adaptiveDecision: adaptive,
  };
}

async function advanceNegotiationRound({
  negotiationId,
  liveBuyerOffers = [],
  targetBuyerId = null,
  customCounterPrice = null,
  customMessage = '',
}) {
  const negotiation = await Negotiation.findById(negotiationId).select('+participants.maxBudgetPerQtl');
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }

  if (await checkAndHandleExpiration(negotiation)) {
    throw new AppError('Negotiation has expired due to timeout.', 400, 'NEGOTIATION_EXPIRED');
  }

  if (['Stopped', 'Accepted', 'Rejected'].includes(negotiation.status)) {
    throw new AppError(
      `Cannot continue negotiation because its status is '${negotiation.status}'.`,
      400,
      'NEGOTIATION_CLOSED'
    );
  }

  const isBuyerInitiated = Array.isArray(liveBuyerOffers) && liveBuyerOffers.length > 0;
  if (negotiation.currentRound >= negotiation.maxRounds && !isBuyerInitiated) {
    negotiation.status = 'Completed';
    await negotiation.save();
    return {
      negotiation: await Negotiation.findById(negotiation._id).lean(),
      offers: await NegotiationOffer.find({ negotiationId: negotiation._id })
        .sort({ round: 1, createdAt: 1 })
        .lean(),
      message: 'Maximum negotiation rounds reached.',
    };
  }

  const crop = await Crop.findById(negotiation.cropId).lean();
  const adaptive = await computeAdaptiveDecision({ negotiation, crop });

  const nextRound = isBuyerInitiated
    ? Math.max(1, negotiation.currentRound)
    : negotiation.currentRound + 1;
  const offerDocs = [];
  const affectedBuyerIds = new Set();

  for (const participant of negotiation.participants) {
    if (participant.status === 'Walked_Away' || participant.status === 'Stopped') {
      continue;
    }
    if (targetBuyerId && String(participant.buyerId) !== String(targetBuyerId)) {
      continue;
    }

    if (isBuyerInitiated) {
      const liveMatch = liveBuyerOffers.find(
        (o) => String(o.buyerId) === String(participant.buyerId)
      );
      if (!liveMatch || !Number.isFinite(Number(liveMatch.offeredPricePerQtl))) {
        continue;
      }

      const livePrice = Number(liveMatch.offeredPricePerQtl);
      const belowMin = livePrice < negotiation.farmerMinPrice;
      participant.currentOfferPerQtl = livePrice;
      participant.status = belowMin
        ? 'Below_Min_Blocked'
        : livePrice >= participant.latestCounterPerQtl
          ? 'Accepted_Candidate'
          : 'Improved';

      const buyerMsg = liveMatch.message ? ` — "${String(liveMatch.message).trim()}"` : '';
      offerDocs.push({
        negotiationId: negotiation._id,
        round: nextRound,
        buyerId: participant.buyerId,
        buyerName: participant.buyerName,
        actor: 'BUYER',
        responseOrigin: 'LIVE_BUYER_INPUT',
        offeredPricePerQtl: livePrice,
        counterPricePerQtl: participant.latestCounterPerQtl,
        belowFarmerMin: belowMin,
        status: belowMin ? 'Blocked_Below_Min' : 'Offer_Received',
        message: belowMin
          ? `[Live Buyer] ${participant.buyerName} offered ₹${livePrice}/qtl — below farmer minimum (₹${negotiation.farmerMinPrice}/qtl)${buyerMsg}.`
          : `[Live Buyer] ${participant.buyerName} offered ₹${livePrice}/qtl${buyerMsg}.`,
      });
      affectedBuyerIds.add(String(participant.buyerId));
    } else {
      const counterAsk =
        customCounterPrice !== null && Number.isFinite(Number(customCounterPrice))
          ? Math.max(negotiation.farmerMinPrice, Math.round(Number(customCounterPrice)))
          : adaptive.suggestedCounterPrice;

      participant.latestCounterPerQtl = counterAsk;
      const noteText = customMessage ? ` — "${String(customMessage).trim()}"` : '';

      offerDocs.push({
        negotiationId: negotiation._id,
        round: nextRound,
        buyerId: participant.buyerId,
        buyerName: participant.buyerName,
        actor: 'AI_NEGOTIATOR',
        responseOrigin: 'AI_COUNTER_STRATEGY',
        offeredPricePerQtl: participant.currentOfferPerQtl,
        counterPricePerQtl: counterAsk,
        belowFarmerMin: participant.currentOfferPerQtl < negotiation.farmerMinPrice,
        status: 'Counter_Sent',
        message: `Round ${nextRound}: Counteroffer ₹${counterAsk}/qtl sent to ${participant.buyerName}${noteText}.`,
      });
      affectedBuyerIds.add(String(participant.buyerId));

      // Clearly separated DEMO MODE simulation (never triggered in live mode)
      if (negotiation.mode === 'demo') {
        const sim = simulateDemoBuyerResponse({
          participant,
          counterAsk,
          farmerMinPrice: negotiation.farmerMinPrice,
          round: nextRound,
          maxRounds: negotiation.maxRounds,
        });
        participant.currentOfferPerQtl = sim.newOffer;
        participant.status = sim.status;
        offerDocs.push({
          negotiationId: negotiation._id,
          round: nextRound,
          buyerId: participant.buyerId,
          buyerName: participant.buyerName,
          actor: 'BUYER',
          responseOrigin: 'DEMO_BUYER_SIMULATION',
          offeredPricePerQtl: sim.newOffer,
          counterPricePerQtl: counterAsk,
          belowFarmerMin: sim.newOffer < negotiation.farmerMinPrice,
          status: sim.offerStatus,
          message: sim.message,
        });
      }
    }
  }

  if (!isBuyerInitiated) {
    negotiation.currentRound = nextRound;
    if (nextRound >= negotiation.maxRounds) {
      negotiation.status = 'Completed';
    }
  }

  const bestSummary = evaluateBestParticipant(
    negotiation.participants,
    negotiation.quantityQtl,
    negotiation.farmerMinPrice
  );
  negotiation.bestOfferBuyerId = bestSummary.bestOfferBuyerId;
  negotiation.bestOfferPerQtl = bestSummary.bestOfferPerQtl;
  negotiation.bestNetRevenue = bestSummary.bestNetRevenue;

  const updatedAdaptive = await computeAdaptiveDecision({ negotiation, crop });
  negotiation.lastActionRecommendation = updatedAdaptive;

  await negotiation.save();
  if (offerDocs.length > 0) {
    await NegotiationOffer.insertMany(offerDocs);
  }

  const notifPromises = [];
  for (const doc of offerDocs) {
    if (doc.actor === 'AI_NEGOTIATOR') {
      notifPromises.push(
        createNotification({
          recipientRole: 'buyer',
          recipientBuyerId: doc.buyerId,
          negotiationId: negotiation._id,
          type: 'AI_COUNTEROFFER',
          title: `Round ${nextRound} Counteroffer: ${negotiation.commodity}`,
          message: `Farmer countered with ₹${doc.counterPricePerQtl}/qtl for ${negotiation.quantityQtl} qtl ${negotiation.commodity}.`,
        })
      );
    } else if (doc.actor === 'BUYER' && doc.responseOrigin === 'LIVE_BUYER_INPUT') {
      notifPromises.push(
        createNotification({
          recipientRole: 'farmer',
          recipientBuyerId: doc.buyerId,
          negotiationId: negotiation._id,
          type: doc.belowFarmerMin ? 'PROTECTION_BLOCKED' : 'BUYER_OFFER',
          title: doc.belowFarmerMin
            ? `Low Offer Blocked (${doc.buyerName})`
            : `New Buyer Offer: ${doc.buyerName}`,
          message: doc.message,
        })
      );
    }
  }
  await Promise.all(notifPromises);

  emitToFarmer('negotiation_update', { negotiationId: String(negotiation._id) });
  for (const bId of affectedBuyerIds) {
    emitToBuyer(bId, 'negotiation_update', { negotiationId: String(negotiation._id) });
  }

  return {
    negotiation: await Negotiation.findById(negotiation._id).lean(),
    offers: await NegotiationOffer.find({ negotiationId: negotiation._id })
      .sort({ round: 1, createdAt: 1 })
      .lean(),
    bestSummary,
    adaptiveDecision: updatedAdaptive,
  };
}

async function stopNegotiation({ negotiationId, reason = 'Stopped by farmer' }) {
  const negotiation = await Negotiation.findById(negotiationId);
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }
  if (negotiation.status === 'Accepted') {
    throw new AppError('Cannot stop a negotiation that already has an accepted deal.', 400, 'DEAL_ALREADY_ACCEPTED');
  }

  negotiation.status = 'Stopped';
  negotiation.stoppedReason = reason;
  for (const p of negotiation.participants) {
    if (p.status === 'Active' || p.status === 'Improved') {
      p.status = 'Stopped';
    }
  }
  await negotiation.save();
  await recordNegotiationOutcomes(negotiation, 'Stopped');

  if (negotiation.participants.length > 0) {
    const first = negotiation.participants[0];
    await NegotiationOffer.create({
      negotiationId: negotiation._id,
      round: negotiation.currentRound,
      buyerId: first.buyerId,
      buyerName: 'System',
      actor: 'FARMER_SYSTEM',
      responseOrigin: 'PROTECTION_GUARD',
      offeredPricePerQtl: negotiation.bestOfferPerQtl || 0,
      status: 'Stopped',
      message: `Negotiation stopped: ${reason}`,
    });
  }

  await Promise.all(
    negotiation.participants.map((p) =>
      createNotification({
        recipientRole: 'buyer',
        recipientBuyerId: p.buyerId,
        negotiationId: negotiation._id,
        type: 'NEGOTIATION_STOPPED',
        title: `Negotiation Stopped (${negotiation.negotiationCode})`,
        message: `${negotiation.commodity} negotiation was stopped by the farmer: ${reason}`,
      })
    )
  );

  return negotiation.toObject();
}

async function buyerDeclineNegotiation({ negotiationId, buyerId, reason = 'Buyer declined offer' }) {
  const negotiation = await Negotiation.findById(negotiationId);
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }

  const participant = negotiation.participants.find(
    (p) => String(p.buyerId) === String(buyerId)
  );
  if (!participant) {
    throw new AppError('Buyer is not a participant in this negotiation', 404, 'BUYER_NOT_IN_NEGOTIATION');
  }

  participant.status = 'Walked_Away';
  await negotiation.save();

  await NegotiationOffer.create({
    negotiationId: negotiation._id,
    round: negotiation.currentRound,
    buyerId: participant.buyerId,
    buyerName: participant.buyerName,
    actor: 'BUYER',
    responseOrigin: 'LIVE_BUYER_INPUT',
    offeredPricePerQtl: participant.currentOfferPerQtl,
    status: 'Stopped',
    message: `${participant.buyerName} declined / walked away: ${reason}`,
  });

  await createNotification({
    recipientRole: 'farmer',
    recipientBuyerId: participant.buyerId,
    negotiationId: negotiation._id,
    type: 'BUYER_WALKED_AWAY',
    title: `Buyer Walked Away: ${participant.buyerName}`,
    message: `${participant.buyerName} declined the negotiation for ${negotiation.commodity}: ${reason}`,
  });

  return negotiation.toObject();
}

async function archiveNegotiation({ negotiationId, archive = true }) {
  const negotiation = await Negotiation.findByIdAndUpdate(
    negotiationId,
    { $set: { isArchived: Boolean(archive) } },
    { new: true }
  ).lean();
  if (!negotiation) {
    throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
  }

  if (archive) {
    await Notification.updateMany(
      { negotiationId: negotiation._id },
      { $set: { isArchived: true, isRead: true } }
    );
  }

  return negotiation;
}

module.exports = {
  startNegotiation,
  advanceNegotiationRound,
  stopNegotiation,
  buyerDeclineNegotiation,
  archiveNegotiation,
  evaluateBestParticipant,
  computeAdaptiveDecision,
  recordNegotiationOutcomes,
  checkAndHandleExpiration,
};
