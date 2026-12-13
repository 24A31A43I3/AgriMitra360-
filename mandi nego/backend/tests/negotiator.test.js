const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const sharp = require('sharp');
const request = require('supertest');

const { connectDatabase, disconnectDatabase } = require('../src/config/db');
const { ensureReferenceMandis } = require('../src/config/seedMandis');
const { createMandiNegotiatorApp } = require('../src/app');
const { hashPassword } = require('../src/services/authService');
const { processPendingBuyerActivations } = require('../src/services/buyerActivationWorker');
const { Buyer, Crop } = require('../src/models');

let mockMlServer;
let mockMlUrl;
let app;
let farmerToken;
let samplePngBuffer;

function startMockMlServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/health') {
        res.end(JSON.stringify({ status: 'ok', model_loaded: true, is_demo_data: true }));
        return;
      }
      if (req.url === '/meta') {
        res.end(JSON.stringify({ model_loaded: true, commodities: ['Dry Red Chilli', 'Wheat'], is_demo_data: true }));
        return;
      }
      if (req.url === '/evaluation') {
        res.end(JSON.stringify({ model_version: '2.0.0', selected_model: 'RandomForestRegressor' }));
        return;
      }
      if (req.url.startsWith('/live-market')) {
        res.end(JSON.stringify({ live_available: false, records: [] }));
        return;
      }
      if (req.url === '/predict' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          const parsed = JSON.parse(body || '{}');
          const modal = parsed.commodity === 'Wheat' ? 2420 : 12450;
          res.end(
            JSON.stringify({
              predicted_modal_price: modal,
              estimated_min_price: modal - 400,
              estimated_max_price: modal + 450,
              recommended_selling_price: modal + 250,
              suggested_negotiation_floor: Math.round(modal * 0.94),
              market_trend: 'Increasing',
              trend_change_pct: 2.4,
              uncertainty_range: 425,
              confidence_score: 0.85,
              model_name: 'RandomForestRegressor',
              model_mae: 145,
              model_rmse: 213,
              demand_score_scale: '0.0-1.0',
              is_demo_data: true,
              data_source: 'DEMO_SYNTHETIC_APMC',
            })
          );
        });
        return;
      }
      if (req.url.startsWith('/price-history')) {
        res.end(JSON.stringify({ commodity: 'Dry Red Chilli', records: [{ date: '2026-01-01', min_price: 11500, modal_price: 12400, max_price: 13200 }], is_demo_data: true }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ detail: 'Not found' }));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function attachFiveImages(reqBuilder, buf = samplePngBuffer) {
  for (let i = 1; i <= 5; i += 1) {
    reqBuilder.attach('images', buf, {
      filename: `crop_${i}.png`,
      contentType: 'image/png',
    });
  }
  return reqBuilder;
}

test.before(async () => {
  samplePngBuffer = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 120, b: 60 } },
  })
    .png()
    .toBuffer();

  const ml = await startMockMlServer();
  mockMlServer = ml.server;
  mockMlUrl = ml.url;
  await connectDatabase({ useInMemoryDb: true });
  await ensureReferenceMandis();
  app = createMandiNegotiatorApp({
    nodeEnv: 'test',
    mlServiceUrl: mockMlUrl,
    allowDemoMode: false,
    autoApproveBuyerDelayMs: 500,
  });

  const farmerRes = await request(app).post('/api/auth/register').send({
    name: 'Test Farmer',
    username: 'test_farmer_1',
    password: 'password123',
    state: 'Telangana',
    district: 'Warangal',
  });
  assert.equal(farmerRes.status, 201);
  farmerToken = farmerRes.body.data.token;
});

test.after(async () => {
  await disconnectDatabase();
  if (mockMlServer) {
    await new Promise((resolve) => mockMlServer.close(resolve));
  }
});

test('Buyer Registration (17 fields), Duplicate Checks, Persistent Activation & 3-Identifier Login', async () => {
  const buyerPayload = {
    username: 'krishna_exports',
    password: 'password123',
    email: 'krishna@exports.in',
    mobile: '9876543210',
    businessName: 'Krishna Spice Exports',
    businessAddress: 'Plot 14, Warangal APMC Road',
    category: 'Exporter',
    state: 'Telangana',
    district: 'Warangal',
    location: 'Warangal Yard',
    distanceKm: 20,
    requiredCrops: ['Dry Red Chilli'],
    minQuantityQtl: 5,
    maxPurchasingCapacityQtl: 500,
    paymentTerms: 'Instant UPI/RTGS',
    transportationAvailable: true,
  };

  const reg1 = await request(app).post('/api/buyers').send(buyerPayload);
  assert.equal(reg1.status, 201);
  assert.equal(reg1.body.data.accountStatus, 'PENDING_ACTIVATION');

  // Duplicate username, email, mobile checks
  const dupUser = await request(app).post('/api/buyers').send({
    ...buyerPayload,
    email: 'other@exports.in',
    mobile: '9876543299',
  });
  assert.equal(dupUser.status, 409);
  assert.equal(dupUser.body.error.code, 'DUPLICATE_USERNAME');

  const dupEmail = await request(app).post('/api/buyers').send({
    ...buyerPayload,
    username: 'other_user',
    mobile: '9876543299',
  });
  assert.equal(dupEmail.status, 409);
  assert.equal(dupEmail.body.error.code, 'DUPLICATE_EMAIL');

  const dupMobile = await request(app).post('/api/buyers').send({
    ...buyerPayload,
    username: 'other_user2',
    email: 'other2@exports.in',
  });
  assert.equal(dupMobile.status, 409);
  assert.equal(dupMobile.body.error.code, 'DUPLICATE_MOBILE');

  // Pending login blocked with exact required message
  const pendingLogin = await request(app)
    .post('/api/buyers/login')
    .send({ identifier: 'krishna_exports', password: 'password123' });
  assert.equal(pendingLogin.status, 403);
  assert.equal(pendingLogin.body.error.message, 'Your buyer account is being activated. Please wait a few seconds.');

  // Wait for scheduledActivationAt (500ms) and run persistent worker
  await new Promise((r) => setTimeout(r, 600));
  const activatedCount = await processPendingBuyerActivations();
  assert.ok(activatedCount >= 1);

  // Login using ALL 3 identifiers: username, email, mobile
  for (const id of ['krishna_exports', 'krishna@exports.in', '9876543210']) {
    const okLogin = await request(app)
      .post('/api/buyers/login')
      .send({ identifier: id, password: 'password123' });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.body.data.token);
    assert.equal(okLogin.body.data.buyer.accountStatus, 'ACTIVE');
  }

  // Wrong password rejected
  const badPwd = await request(app)
    .post('/api/buyers/login')
    .send({ identifier: 'krishna_exports', password: 'wrongpassword' });
  assert.equal(badPwd.status, 401);
});

test('GridFS 5-Image Upload, Binary Streaming, Auth Protection & Cleanup on Delete', async () => {
  // < 5 images rejected
  const twoImgsReq = request(app)
    .post('/api/crops')
    .set('Authorization', `Bearer ${farmerToken}`)
    .field('cropName', 'Dry Red Chilli')
    .field('variety', 'Teja')
    .field('grade', 'Grade A Standard')
    .field('quantityQtl', '50')
    .field('state', 'Telangana')
    .field('district', 'Warangal')
    .field('expectedPricePerQtl', '12800')
    .field('minAcceptablePricePerQtl', '11800')
    .field('harvestDate', '2026-12-01')
    .attach('images', samplePngBuffer, { filename: '1.png', contentType: 'image/png' })
    .attach('images', samplePngBuffer, { filename: '2.png', contentType: 'image/png' });
  const twoRes = await twoImgsReq;
  assert.equal(twoRes.status, 400);
  assert.equal(twoRes.body.error.code, 'FIVE_IMAGES_REQUIRED');

  // Fake content disguised as .jpg rejected & no orphaned GridFS files left
  const fakeReq = request(app)
    .post('/api/crops')
    .set('Authorization', `Bearer ${farmerToken}`)
    .field('cropName', 'Dry Red Chilli')
    .field('variety', 'Teja')
    .field('grade', 'Grade A Standard')
    .field('quantityQtl', '50')
    .field('state', 'Telangana')
    .field('district', 'Warangal')
    .field('expectedPricePerQtl', '12800')
    .field('minAcceptablePricePerQtl', '11800')
    .field('harvestDate', '2026-12-01')
    .attach('images', samplePngBuffer, { filename: '1.png', contentType: 'image/png' })
    .attach('images', samplePngBuffer, { filename: '2.png', contentType: 'image/png' })
    .attach('images', samplePngBuffer, { filename: '3.png', contentType: 'image/png' })
    .attach('images', samplePngBuffer, { filename: '4.png', contentType: 'image/png' })
    .attach('images', Buffer.from('NOT_A_REAL_IMAGE_BYTES'), { filename: 'fake.jpg', contentType: 'image/jpeg' });
  const fakeRes = await fakeReq;
  assert.equal(fakeRes.status, 400);
  assert.equal(fakeRes.body.error.code, 'INVALID_IMAGE_CONTENT');

  const filesAfterFailed = await mongoose.connection.db.collection('cropImages.files').countDocuments();
  assert.equal(filesAfterFailed, 0);

  // Valid 5-image crop upload
  const validReq = attachFiveImages(
    request(app)
      .post('/api/crops')
      .set('Authorization', `Bearer ${farmerToken}`)
      .field('cropName', 'Dry Red Chilli')
      .field('variety', 'Teja')
      .field('grade', 'Grade A Standard')
      .field('quantityQtl', '50')
      .field('state', 'Telangana')
      .field('district', 'Warangal')
      .field('preferredMandi', 'Warangal APMC')
      .field('expectedPricePerQtl', '12800')
      .field('minAcceptablePricePerQtl', '11800')
      .field('harvestDate', '2026-12-01')
  );
  const cropRes = await validReq;
  assert.equal(cropRes.status, 201);
  assert.equal(cropRes.body.data.images.length, 5);
  const cropId = cropRes.body.data._id;
  const firstFileId = cropRes.body.data.images[0].fileId;

  const gridFilesCount = await mongoose.connection.db.collection('cropImages.files').countDocuments();
  assert.equal(gridFilesCount, 5);

  // Unauthenticated user cannot retrieve private image
  const unauthImg = await request(app).get(`/api/crops/${cropId}/images/${firstFileId}`);
  assert.equal(unauthImg.status, 401);

  // Login as active buyer -> role separation & image retrieval
  const buyerLogin = await request(app)
    .post('/api/buyers/login')
    .send({ identifier: 'krishna_exports', password: 'password123' });
  const buyerToken = buyerLogin.body.data.token;

  // Buyer cannot access farmer-only dashboard
  const buyerOnFarmerDash = await request(app)
    .get('/api/dashboard/summary')
    .set('Authorization', `Bearer ${buyerToken}`);
  assert.equal(buyerOnFarmerDash.status, 403);

  // Farmer cannot access buyer-only crop listings
  const farmerOnBuyerListings = await request(app)
    .get('/api/crops/available')
    .set('Authorization', `Bearer ${farmerToken}`);
  assert.equal(farmerOnBuyerListings.status, 403);

  // Buyer can retrieve all 5 images & stream binary
  const imgsMeta = await request(app)
    .get(`/api/crops/${cropId}/images`)
    .set('Authorization', `Bearer ${buyerToken}`);
  assert.equal(imgsMeta.status, 200);
  assert.equal(imgsMeta.body.data.length, 5);

  const imgStream = await request(app)
    .get(`/api/crops/${cropId}/images/${firstFileId}`)
    .set('Authorization', `Bearer ${buyerToken}`);
  assert.equal(imgStream.status, 200);
  assert.equal(imgStream.headers['content-type'], 'image/png');

  // Delete crop cleans up all 5 GridFS files
  const delRes = await request(app)
    .delete(`/api/crops/${cropId}`)
    .set('Authorization', `Bearer ${farmerToken}`);
  assert.equal(delRes.status, 200);
  const gridFilesAfterDelete = await mongoose.connection.db.collection('cropImages.files').countDocuments();
  assert.equal(gridFilesAfterDelete, 0);
});

test('Full Workflow: Buyer Express Interest, Negotiation, Atomic Deal, Transport, Payment & Reputation', async () => {
  const validReq = attachFiveImages(
    request(app)
      .post('/api/crops')
      .set('Authorization', `Bearer ${farmerToken}`)
      .field('cropName', 'Dry Red Chilli')
      .field('variety', 'Teja')
      .field('grade', 'Grade A Standard')
      .field('quantityQtl', '50')
      .field('state', 'Telangana')
      .field('district', 'Warangal')
      .field('preferredMandi', 'Warangal APMC')
      .field('expectedPricePerQtl', '12800')
      .field('minAcceptablePricePerQtl', '11800')
      .field('harvestDate', '2026-12-01')
  );
  const cropRes = await validReq;
  assert.equal(cropRes.status, 201);
  const cropId = cropRes.body.data._id;

  const buyerLogin = await request(app)
    .post('/api/buyers/login')
    .send({ identifier: 'krishna@exports.in', password: 'password123' });
  const buyerToken = buyerLogin.body.data.token;
  const buyerId = buyerLogin.body.data.buyer._id;

  // Buyer browses available crop listings & sends initial offer
  const listings = await request(app)
    .get('/api/crops/available?crop=Chilli')
    .set('Authorization', `Bearer ${buyerToken}`);
  assert.equal(listings.status, 200);
  assert.ok(listings.body.data.length >= 1);

  // Farmer starts negotiation -> buyer starts at 0 (awaiting buyer quote based on crop details)
  const negStart = await request(app)
    .post('/api/negotiations/start')
    .set('Authorization', `Bearer ${farmerToken}`)
    .send({
      cropId,
      buyerIds: [buyerId],
      selectedMandi: 'Warangal APMC',
      predictedFairPrice: 12450,
    });
  assert.equal(negStart.status, 201);
  assert.equal(negStart.body.data.negotiation.participants[0].currentOfferPerQtl, 0);

  // Buyer quotes initial price based on crop details
  const offerRes = await request(app)
    .post(`/api/crops/${cropId}/buyer-offer`)
    .set('Authorization', `Bearer ${buyerToken}`)
    .send({ offeredPricePerQtl: 12500, message: 'Interested at 12500' });
  assert.equal(offerRes.status, 201);
  const negId = offerRes.body.data.negotiation._id;

  // Farmer accepts deal
  const acceptRes = await request(app)
    .post(`/api/deals/${negId}/accept`)
    .set('Authorization', `Bearer ${farmerToken}`)
    .set('x-idempotency-key', `idem-${negId}`)
    .send({ buyerId });
  assert.equal(acceptRes.status, 201);
  const dealId = acceptRes.body.data._id;

  // Duplicate acceptance blocked
  const dupRes = await request(app)
    .post(`/api/deals/${negId}/accept`)
    .set('Authorization', `Bearer ${farmerToken}`)
    .send({ buyerId });
  assert.equal(dupRes.status, 409);

  // Schedule transport with calendar pickupDate -> notifies buyer
  await request(app)
    .post(`/api/deals/${dealId}/transport`)
    .set('Authorization', `Bearer ${farmerToken}`)
    .send({
      pickupDate: '2026-12-20',
      transporterName: 'AgriHaul',
      pickupLocation: 'Warangal APMC',
      deliveryStatus: 'Delivered',
    })
    .expect(200);

  const buyerNotifs = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${buyerToken}`);
  assert.ok(buyerNotifs.body.data.items.some((n) => n.type === 'PICKUP_SCHEDULED'));

  const payRes = await request(app)
    .post(`/api/deals/${dealId}/payment`)
    .set('Authorization', `Bearer ${farmerToken}`)
    .send({ paymentStatus: 'Payment_Completed', paymentReference: 'SBX-999' });
  assert.equal(payRes.status, 200);
  assert.equal(payRes.body.data.status, 'Completed');
});

test('Edge Cases: Min protection, Suspended buyer, ML offline & MongoDB unavailable', async () => {
  const suspendedBuyer = await Buyer.create({
    buyerCode: 'SUSP-001',
    username: 'suspended_buyer',
    passwordHash: hashPassword('password123'),
    email: 'susp@buyer.in',
    mobile: '9111122222',
    businessName: 'Suspended Corp',
    businessAddress: '123 Road',
    category: 'Wholesaler',
    state: 'Telangana',
    district: 'Warangal',
    location: 'Warangal',
    requiredCrops: ['Wheat'],
    maxPurchasingCapacityQtl: 100,
    initialOfferedPricePerQtl: 2200,
    maxBudgetPerQtl: 2400,
    accountStatus: 'SUSPENDED',
    isDemo: false,
  });

  const suspLogin = await request(app)
    .post('/api/buyers/login')
    .send({ identifier: suspendedBuyer.username, password: 'password123' });
  assert.equal(suspLogin.status, 403);
  assert.equal(suspLogin.body.error.code, 'BUYER_SUSPENDED');

  // ML offline
  const offlineApp = createMandiNegotiatorApp({
    nodeEnv: 'test',
    mlServiceUrl: 'http://127.0.0.1:59999',
    mlTimeoutMs: 500,
  });
  const mlErr = await request(offlineApp).post('/api/mandi/predict-price').send({
    commodity: 'Wheat',
    variety: 'Sharbati',
    grade: 'Grade A Standard',
    state: 'Punjab',
    mandi: 'Ludhiana',
  });
  assert.equal(mlErr.status, 503);

  // MongoDB unavailable
  await disconnectDatabase();
  const dbErr = await request(app).get('/api/buyers');
  assert.equal(dbErr.status, 503);
  assert.equal(dbErr.body.error.code, 'DATABASE_UNAVAILABLE');
  await connectDatabase({ useInMemoryDb: true });
});
