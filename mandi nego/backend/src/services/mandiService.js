const { Mandi, MandiPrice } = require('../models');
const { AppError } = require('../middleware/errorHandler');

/**
 * Best Mandi Finder Service
 * Compares mandis with exact mandi/commodity matching, regional estimate labeling,
 * and full net-return expense breakdown.
 */
async function findBestMandis({
  commodity,
  grade = null,
  state,
  quantityQtl,
  preferredMandi,
  predictedFairPrice,
}) {
  const qty = Number(quantityQtl);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new AppError('Quantity in quintals must be greater than zero', 400, 'VALIDATION_ERROR');
  }

  let mandis = await Mandi.find(state ? { state } : {}).lean();
  if (mandis.length === 0) {
    mandis = await Mandi.find({}).lean();
  }

  if (mandis.length === 0) {
    return {
      commodity,
      state,
      quantityQtl: qty,
      dataStatus: 'MISSING_MARKET_DATA',
      isDemoData: true,
      bestMandi: null,
      comparisons: [],
      message: 'No mandi market records found for comparison.',
    };
  }

  const comparisons = [];

  for (const mandi of mandis) {
    // Check commodity/grade/quantity limits if configured on mandi
    if (
      Array.isArray(mandi.acceptedCommodities) &&
      mandi.acceptedCommodities.length > 0 &&
      !mandi.acceptedCommodities.some((c) => c.toLowerCase() === commodity.toLowerCase())
    ) {
      continue;
    }
    if (
      grade &&
      Array.isArray(mandi.acceptedGrades) &&
      mandi.acceptedGrades.length > 0 &&
      !mandi.acceptedGrades.includes(grade)
    ) {
      continue;
    }
    if (mandi.maxLotQtl && qty > mandi.maxLotQtl) {
      continue;
    }

    // 1. Exact mandi + commodity match first
    const exactPrices = await MandiPrice.find({
      mandiName: mandi.name,
      commodity,
    })
      .sort({ date: -1 })
      .limit(5)
      .lean();

    let effectivePrices = exactPrices;
    let priceMatchType = 'EXACT_MANDI';
    let isEstimatedPrice = false;
    let priceDataNote = `Exact quote from ${mandi.name}`;

    // 2. If exact mandi data is unavailable, check state-level regional prices (clearly labeled)
    if (effectivePrices.length === 0) {
      const statePrices = await MandiPrice.find({ state: mandi.state, commodity })
        .sort({ date: -1 })
        .limit(5)
        .lean();

      if (statePrices.length > 0) {
        effectivePrices = statePrices;
        priceMatchType = 'REGIONAL_ESTIMATE';
        isEstimatedPrice = true;
        priceDataNote = `Regional estimate (${mandi.state} average; exact ${mandi.name} quote unavailable)`;
      } else {
        const commodityPrices = await MandiPrice.find({ commodity })
          .sort({ date: -1 })
          .limit(5)
          .lean();
        if (commodityPrices.length > 0) {
          effectivePrices = commodityPrices;
          priceMatchType = 'NATIONAL_ESTIMATE';
          isEstimatedPrice = true;
          priceDataNote = `National commodity estimate (exact ${mandi.name} quote unavailable)`;
        }
      }
    }

    if (effectivePrices.length === 0 && !predictedFairPrice) {
      continue;
    }

    const latest = effectivePrices[0];
    const currentPrice = latest ? Number(latest.modalPrice) : Number(predictedFairPrice);
    if (!latest) {
      priceMatchType = 'ML_ESTIMATE';
      isEstimatedPrice = true;
      priceDataNote = 'ML predicted fair price estimate (no historical mandi quote)';
    }

    const oldest = effectivePrices[effectivePrices.length - 1];
    let trend = 'Stable';
    if (latest && oldest && oldest.modalPrice > 0) {
      const pct = ((latest.modalPrice - oldest.modalPrice) / oldest.modalPrice) * 100;
      if (pct >= 1.5) trend = 'Increasing';
      else if (pct <= -1.5) trend = 'Decreasing';
    }

    const isPreferred =
      preferredMandi && mandi.name.toLowerCase() === preferredMandi.toLowerCase();
    const distanceKm = Number(mandi.defaultDistanceKm || 35);

    const grossRevenue = Math.round(currentPrice * qty);
    const transportCost = Math.round(distanceKm * (mandi.transportRatePerKmPerQtl ?? 2.2) * qty);
    const loadingCost = Math.round((mandi.loadingCostPerQtl ?? 12) * qty);
    const unloadingCost = Math.round((mandi.unloadingCostPerQtl ?? 10) * qty);
    const packagingCost = Math.round((mandi.packagingCostPerQtl ?? 18) * qty);
    const labourCost = Math.round((mandi.labourCostPerQtl ?? 15) * qty);
    const mandiFees = Math.round((grossRevenue * (mandi.mandiFeePct ?? 1.5)) / 100);
    const otherCharges = Math.round((mandi.handlingChargePerQtl ?? 25) * qty);

    const totalExpenses =
      transportCost + loadingCost + unloadingCost + packagingCost + labourCost + mandiFees + otherCharges;
    const netReturn = grossRevenue - totalExpenses;

    comparisons.push({
      mandiId: mandi._id,
      mandiName: mandi.name,
      state: mandi.state,
      district: mandi.district || mandi.state,
      isPreferred: Boolean(isPreferred),
      currentPricePerQtl: Math.round(currentPrice),
      priceMatchType,
      isEstimatedPrice,
      priceTimestamp: latest?.date || latest?.createdAt || new Date().toISOString(),
      trend,
      buyerDemandScore: latest ? Number(latest.buyerDemandScore) : 0.72,
      arrivalsQtl: latest ? Math.round(latest.arrivalsQtl) : 0,
      distanceKm: Math.round(distanceKm),
      distanceSource: process.env.ROUTING_API_URL ? 'ROUTING_PROVIDER' : 'ESTIMATED_DEFAULT',
      grossRevenue,
      transportationCost: transportCost,
      applicableCharges: totalExpenses - transportCost,
      expenseBreakdown: {
        transportationCost: transportCost,
        loadingCost,
        unloadingCost,
        packagingCost,
        labourCost,
        mandiFees,
        otherApplicableCharges: otherCharges,
        totalExpenses,
        expenseType: 'ESTIMATED_SCHEDULE',
      },
      estimatedNetReturn: netReturn,
      dataSource: latest?.dataSource || 'ML_ESTIMATE',
      isDemoData: latest ? Boolean(latest.isDemoData) : true,
      priceDataNote,
      recommendationReason: `Net return ₹${netReturn.toLocaleString('en-IN')} after ₹${totalExpenses.toLocaleString('en-IN')} total expenses (${priceMatchType.toLowerCase().replace('_', ' ')}).`,
    });
  }

  comparisons.sort((a, b) => b.estimatedNetReturn - a.estimatedNetReturn);

  if (comparisons.length === 0) {
    return {
      commodity,
      state,
      quantityQtl: qty,
      dataStatus: 'MISSING_MARKET_DATA',
      isDemoData: true,
      bestMandi: null,
      comparisons: [],
      message: `No market price data available for ${commodity}.`,
    };
  }

  return {
    commodity,
    state,
    quantityQtl: qty,
    dataStatus: 'AVAILABLE',
    isDemoData: comparisons.some((c) => c.isDemoData),
    bestMandi: comparisons[0],
    comparisons,
  };
}

module.exports = { findBestMandis };
