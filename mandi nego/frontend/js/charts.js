let priceTrendChartInstance = null;
let buyerComparisonChartInstance = null;

export function renderPriceTrendChart(canvasEl, records = [], predictedPrice = null) {
  if (!canvasEl || typeof Chart === 'undefined') return;
  if (priceTrendChartInstance) {
    priceTrendChartInstance.destroy();
  }

  const labels = records.map((r) => r.date);
  const modalPrices = records.map((r) => r.modal_price);
  const minPrices = records.map((r) => r.min_price);
  const maxPrices = records.map((r) => r.max_price);

  const datasets = [
    {
      label: 'Modal Price (₹/qtl)',
      data: modalPrices,
      borderColor: '#116c4a',
      backgroundColor: 'rgba(17, 108, 74, 0.12)',
      borderWidth: 2.5,
      tension: 0.35,
      fill: true,
    },
    {
      label: 'Min Price',
      data: minPrices,
      borderColor: '#94a3b8',
      borderDash: [4, 4],
      borderWidth: 1.5,
      tension: 0.3,
      pointRadius: 0,
    },
    {
      label: 'Max Price',
      data: maxPrices,
      borderColor: '#4f46e5',
      borderDash: [4, 4],
      borderWidth: 1.5,
      tension: 0.3,
      pointRadius: 0,
    },
  ];

  if (predictedPrice && labels.length > 0) {
    datasets.push({
      label: 'AI Predicted Fair Price',
      data: labels.map(() => predictedPrice),
      borderColor: '#d97706',
      borderWidth: 2,
      borderDash: [6, 4],
      pointRadius: 0,
    });
  }

  priceTrendChartInstance = new Chart(canvasEl.getContext('2d'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, boxWidth: 8, font: { family: 'Hanken Grotesk', size: 11 } },
        },
      },
      scales: {
        y: {
          grid: { color: 'rgba(1, 45, 29, 0.06)' },
          ticks: {
            callback: (v) => `₹${Number(v).toLocaleString('en-IN')}`,
            font: { size: 11 },
          },
        },
        x: {
          grid: { display: false },
          ticks: { maxTicksLimit: 7, font: { size: 10 } },
        },
      },
    },
  });
}

export function renderBuyerComparisonChart(canvasEl, buyers = [], fairPrice = 0, farmerMin = 0) {
  if (!canvasEl || typeof Chart === 'undefined') return;
  if (buyerComparisonChartInstance) {
    buyerComparisonChartInstance.destroy();
  }

  const labels = buyers.map((b) => (b.businessName || b.buyerName || '').slice(0, 20));
  const offers = buyers.map((b) => b.currentOfferPerQtl || b.initialOfferedPricePerQtl || 0);

  buyerComparisonChartInstance = new Chart(canvasEl.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Buyer Offer (₹/qtl)',
          data: offers,
          backgroundColor: offers.map((o) => (o >= farmerMin ? '#116c4a' : '#ba1a1a')),
          borderRadius: 8,
        },
        ...(fairPrice
          ? [
              {
                label: 'Predicted Fair Price',
                data: labels.map(() => fairPrice),
                type: 'line',
                borderColor: '#4f46e5',
                borderWidth: 2,
                borderDash: [5, 5],
                pointRadius: 0,
              },
            ]
          : []),
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, font: { family: 'Hanken Grotesk', size: 11 } },
        },
      },
      scales: {
        y: {
          beginAtZero: false,
          grid: { color: 'rgba(1, 45, 29, 0.06)' },
          ticks: { callback: (v) => `₹${Number(v).toLocaleString('en-IN')}` },
        },
        x: {
          grid: { display: false },
        },
      },
    },
  });
}
