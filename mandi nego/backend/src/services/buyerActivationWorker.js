const { Buyer } = require('../models');

let workerTimer = null;

async function processPendingBuyerActivations() {
  const now = new Date();
  const result = await Buyer.updateMany(
    {
      accountStatus: 'PENDING_ACTIVATION',
      scheduledActivationAt: { $lte: now },
    },
    {
      $set: {
        accountStatus: 'ACTIVE',
        verificationStatus: 'Verified',
        activatedAt: now,
      },
    }
  );
  return result.modifiedCount || 0;
}

function startBuyerActivationWorker(intervalMs = 2000) {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    processPendingBuyerActivations().catch(() => {
      // Ignore transient errors if DB is reconnecting
    });
  }, intervalMs);
  if (typeof workerTimer.unref === 'function') {
    workerTimer.unref();
  }
}

function stopBuyerActivationWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  processPendingBuyerActivations,
  startBuyerActivationWorker,
  stopBuyerActivationWorker,
};
