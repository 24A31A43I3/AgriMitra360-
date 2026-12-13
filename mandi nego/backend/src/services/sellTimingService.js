/**
 * Smart Sell Timing Service
 * Evaluates Sell Now vs Wait using historical volatility, market trend,
 * storage expenses, crop perishability, and farmer urgency.
 */
function evaluateSellTiming({
  currentPricePerQtl,
  predictedModalPrice,
  marketTrend = 'Stable',
  trendChangePct = 0,
  historyRecords = [],
  quantityQtl = 10,
  perishability = 'Medium',
  urgency = 'Normal',
  storageCostPerQtlPerDay = 4,
}) {
  const current = Number(currentPricePerQtl || predictedModalPrice || 0);
  const modal = Number(predictedModalPrice || current);
  const qty = Number(quantityQtl || 1);

  // Compute historical price volatility (coefficient of variation)
  const prices = historyRecords.map((r) => Number(r.modal_price || r.modalPrice || 0)).filter((v) => v > 0);
  let volatilityPct = 3.0;
  if (prices.length >= 3) {
    const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
    const variance = prices.reduce((a, b) => a + (b - mean) ** 2, 0) / prices.length;
    volatilityPct = Number(((Math.sqrt(variance) / Math.max(1, mean)) * 100).toFixed(2));
  }

  const waitDays = 7;
  const totalStorageCost = Math.round(Number(storageCostPerQtlPerDay || 4) * waitDays * qty);
  const storagePerQtl = Math.round(Number(storageCostPerQtlPerDay || 4) * waitDays);

  let recommendation = 'SELL_NOW';
  const reasons = [];

  if (perishability === 'High' || urgency === 'Urgent') {
    recommendation = 'SELL_NOW';
    reasons.push(`High perishability/urgency (${perishability}/${urgency}) increases spoilage risk if delayed.`);
  } else if (marketTrend === 'Decreasing') {
    recommendation = 'SELL_NOW';
    reasons.push(`Market trend is Decreasing (${trendChangePct}%). Waiting may reduce net returns.`);
  } else if (marketTrend === 'Increasing' && trendChangePct >= 2.0 && current < modal * 1.03) {
    const expectedGainPerQtl = Math.round(current * (Math.min(5, trendChangePct) / 100));
    if (expectedGainPerQtl > storagePerQtl * 1.5) {
      recommendation = 'WAIT_AND_MONITOR';
      reasons.push(
        `Upward trend (+${trendChangePct}%) may outweigh 7-day storage cost (₹${storagePerQtl}/qtl), subject to market volatility (±${volatilityPct}%).`
      );
    } else {
      recommendation = 'SELL_NOW';
      reasons.push(`Expected price gain (₹${expectedGainPerQtl}/qtl) does not sufficiently exceed storage cost (₹${storagePerQtl}/qtl).`);
    }
  } else {
    recommendation = 'SELL_NOW';
    reasons.push(`Market is ${marketTrend} with ±${volatilityPct}% volatility; locking a verified offer avoids storage costs (₹${totalStorageCost}).`);
  }

  return {
    recommendation,
    label: recommendation === 'WAIT_AND_MONITOR' ? 'Wait & Monitor (3–7 Days)' : 'Sell Now',
    volatilityPct,
    estimated7DayStorageCost: totalStorageCost,
    storageCostPerQtl7Days: storagePerQtl,
    perishability,
    urgency,
    reasons,
    disclaimer: 'Advisory estimate based on historical volatility and trend. Future market prices are uncertain and not guaranteed.',
  };
}

module.exports = { evaluateSellTiming };
