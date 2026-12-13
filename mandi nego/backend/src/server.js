const { getEnvConfig } = require('./config/env');
const { connectDatabase } = require('./config/db');
const { ensureReferenceMandis } = require('./config/seedMandis');
const { startBuyerActivationWorker } = require('./services/buyerActivationWorker');
const { createMandiNegotiatorApp } = require('./app');

async function startServer() {
  const env = getEnvConfig();

  try {
    const dbResult = await connectDatabase({
      mongodbUri: env.mongodbUri,
      useInMemoryDb: env.useInMemoryDb,
    });
    console.log(`[DB] Connected (${dbResult.mode})`);

    const ref = await ensureReferenceMandis();
    console.log(
      `[Reference Mandis] Ready — Mandis: ${ref.mandiCount}, Reference Prices: ${ref.priceRecordCount}`
    );

    startBuyerActivationWorker(2000);
    console.log('[Worker] Persistent Buyer Account Activation Worker started');
  } catch (err) {
    console.error(`[DB] Warning: Could not connect to MongoDB (${err.message}).`);
    console.error('[DB] Endpoints requiring MongoDB will return 503 DATABASE_UNAVAILABLE.');
  }

  const app = createMandiNegotiatorApp(env);
  app.listen(env.port, () => {
    console.log(`[Server] Agri Mandi AI Negotiator (Real-Time) listening on http://localhost:${env.port}`);
    console.log(`[ML] Configured ML Service URL: ${env.mlServiceUrl}`);
  });
}

startServer();
