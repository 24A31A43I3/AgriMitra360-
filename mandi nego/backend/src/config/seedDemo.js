const fs = require('fs');
const path = require('path');
const { Buyer, Farmer, Mandi, MandiPrice } = require('../models');

const DEMO_METADATA_PATH = path.resolve(
  __dirname,
  '../../../ml-service/datasets/demo_metadata.json'
);

const DEMO_BUYERS = [
  {
    buyerCode: 'DEMO-BUY-001',
    businessName: 'Shree Ganesh Agri Exporters',
    category: 'Exporter',
    state: 'Telangana',
    district: 'Warangal',
    location: 'Warangal Grain & Spice Hub',
    distanceKm: 28,
    requiredCrops: ['Dry Red Chilli', 'Cotton', 'Paddy (Basmati)', 'Paddy (Common)', 'Maize'],
    acceptedGrades: ['Grade A+ Export Quality', 'Grade A Standard', 'Fair Average Quality (FAQ)'],
    minQuantityQtl: 5,
    maxPurchasingCapacityQtl: 500,
    initialOfferedPricePerQtl: 12100,
    maxBudgetPerQtl: 13200,
    rating: 4.8,
    paymentReliability: 0.96,
    paymentTerms: 'Instant UPI/RTGS',
    transportationAvailable: true,
    verificationStatus: 'Demo',
    isDemo: true,
  },
  {
    buyerCode: 'DEMO-BUY-002',
    businessName: 'Balaji Agro & Spices Pvt Ltd',
    category: 'Processor',
    state: 'Andhra Pradesh',
    district: 'Guntur',
    location: 'Guntur Spice Yard',
    distanceKm: 42,
    requiredCrops: ['Dry Red Chilli', 'Cotton', 'Maize', 'Soybean', 'Onion'],
    acceptedGrades: ['Grade A+ Export Quality', 'Grade A Standard', 'Fair Average Quality (FAQ)'],
    minQuantityQtl: 10,
    maxPurchasingCapacityQtl: 800,
    initialOfferedPricePerQtl: 11850,
    maxBudgetPerQtl: 12900,
    rating: 4.6,
    paymentReliability: 0.92,
    paymentTerms: 'Same Day Bank Transfer',
    transportationAvailable: false,
    verificationStatus: 'Demo',
    isDemo: true,
  },
  {
    buyerCode: 'DEMO-BUY-003',
    businessName: 'Kisan Samriddhi FPO Consortium',
    category: 'FPO',
    state: 'Punjab',
    district: 'Karnal',
    location: 'Karnal Procurement Center',
    distanceKm: 18,
    requiredCrops: ['Wheat', 'Paddy (Basmati)', 'Paddy (Common)', 'Mustard', 'Maize'],
    acceptedGrades: ['Grade A+ Export Quality', 'Grade A Standard', 'Fair Average Quality (FAQ)'],
    minQuantityQtl: 5,
    maxPurchasingCapacityQtl: 1000,
    initialOfferedPricePerQtl: 2350,
    maxBudgetPerQtl: 2750,
    rating: 4.7,
    paymentReliability: 0.95,
    paymentTerms: '24-Hour Escrow',
    transportationAvailable: true,
    verificationStatus: 'Demo',
    isDemo: true,
  },
  {
    buyerCode: 'DEMO-BUY-004',
    businessName: 'Narmada Oilseeds & Grain Traders',
    category: 'Wholesaler',
    state: 'Madhya Pradesh',
    district: 'Indore',
    location: 'Indore Krishi Mandi Yard',
    distanceKm: 35,
    requiredCrops: ['Soybean', 'Wheat', 'Mustard', 'Onion', 'Tomato', 'Cotton'],
    acceptedGrades: ['Grade A+ Export Quality', 'Grade A Standard', 'Fair Average Quality (FAQ)'],
    minQuantityQtl: 5,
    maxPurchasingCapacityQtl: 600,
    initialOfferedPricePerQtl: 4350,
    maxBudgetPerQtl: 4900,
    rating: 4.4,
    paymentReliability: 0.89,
    paymentTerms: 'Same Day Bank Transfer',
    transportationAvailable: false,
    verificationStatus: 'Demo',
    isDemo: true,
  },
  {
    buyerCode: 'DEMO-BUY-005',
    businessName: 'Deccan Fresh & Harvest Chains',
    category: 'Retail Chain',
    state: 'Maharashtra',
    district: 'Nashik',
    location: 'Lasalgaon & Pune Hub',
    distanceKm: 24,
    requiredCrops: ['Onion', 'Tomato', 'Soybean', 'Cotton', 'Paddy (Common)', 'Wheat'],
    acceptedGrades: ['Grade A+ Export Quality', 'Grade A Standard', 'Fair Average Quality (FAQ)'],
    minQuantityQtl: 5,
    maxPurchasingCapacityQtl: 450,
    initialOfferedPricePerQtl: 2250,
    maxBudgetPerQtl: 2680,
    rating: 4.5,
    paymentReliability: 0.91,
    paymentTerms: 'Instant UPI/RTGS',
    transportationAvailable: true,
    verificationStatus: 'Demo',
    isDemo: true,
  },
];

// Commodity-specific realistic demo price baselines (matching demo_metadata.json)
const COMMODITY_BASELINES = {
  Cotton: { min: 6600, modal: 7150, max: 7650 },
  'Dry Red Chilli': { min: 11200, modal: 12450, max: 13800 },
  Wheat: { min: 2200, modal: 2420, max: 2650 },
  'Paddy (Basmati)': { min: 3450, modal: 3850, max: 4250 },
  'Paddy (Common)': { min: 2050, modal: 2280, max: 2480 },
  Tomato: { min: 1450, modal: 1850, max: 2300 },
  Onion: { min: 1650, modal: 2050, max: 2480 },
  Soybean: { min: 4300, modal: 4680, max: 5050 },
  Maize: { min: 1950, modal: 2180, max: 2420 },
  Mustard: { min: 5200, modal: 5650, max: 6100 },
};

async function seedDemoData() {
  let metadata = null;
  if (fs.existsSync(DEMO_METADATA_PATH)) {
    metadata = JSON.parse(fs.readFileSync(DEMO_METADATA_PATH, 'utf-8'));
  }

  // 1. Seed default demo farmer if none exists
  let demoFarmer = await Farmer.findOne({ isDemo: true });
  if (!demoFarmer) {
    demoFarmer = await Farmer.create({
      name: 'Rameshwar Patel (Demo Farmer)',
      phone: '+91-9000000000',
      state: 'Telangana',
      district: 'Warangal',
      preferredMandi: 'Warangal APMC',
      isDemo: true,
    });
  }

  // 2. Seed Mandis
  const stateMandis = metadata?.state_mandis || {
    Telangana: ['Warangal APMC', 'Nizamabad', 'Khammam'],
    'Andhra Pradesh': ['Guntur', 'Kurnool', 'Adoni'],
    Punjab: ['Ludhiana', 'Amritsar', 'Patiala'],
    Haryana: ['Karnal', 'Hisar', 'Sirsa'],
    Maharashtra: ['Lasalgaon', 'Pune', 'Nagpur'],
    'Madhya Pradesh': ['Indore', 'Ujjain', 'Bhopal'],
  };

  const mandiDocs = [];
  for (const [state, mandis] of Object.entries(stateMandis)) {
    mandis.forEach((mandiName, idx) => {
      mandiDocs.push({
        name: mandiName,
        state,
        district: mandiName.replace(' APMC', ''),
        defaultDistanceKm: 20 + idx * 18,
        transportRatePerKmPerQtl: 2.1 + idx * 0.15,
        mandiFeePct: 1.5,
        handlingChargePerQtl: 25,
        isDemo: true,
      });
    });
  }

  for (const m of mandiDocs) {
    await Mandi.updateOne({ name: m.name, state: m.state }, { $setOnInsert: m }, { upsert: true });
  }

  // 3. Seed Demo Buyers
  for (const buyer of DEMO_BUYERS) {
    await Buyer.updateOne(
      { buyerCode: buyer.buyerCode },
      { $set: buyer },
      { upsert: true }
    );
  }

  // 4. Seed sample MandiPrice records if empty
  const existingPriceCount = await MandiPrice.countDocuments();
  if (existingPriceCount === 0) {
    const allMandis = await Mandi.find({}).limit(20).lean();
    const priceDocs = [];
    const today = new Date();

    for (const [commodity, base] of Object.entries(COMMODITY_BASELINES)) {
      const targetMandis = allMandis.slice(0, 5);
      for (let i = 0; i < targetMandis.length; i += 1) {
        const m = targetMandis[i];
        const variance = (i - 2) * 45;
        for (let d = 2; d >= 0; d -= 1) {
          const dt = new Date(today);
          dt.setDate(today.getDate() - d);
          const trendBump = (2 - d) * 20;
          priceDocs.push({
            mandiId: m._id,
            mandiName: m.name,
            state: m.state,
            commodity,
            grade: 'Grade A Standard',
            date: dt,
            arrivalsQtl: 850 + i * 180,
            minPrice: base.min + variance + trendBump,
            modalPrice: base.modal + variance + trendBump,
            maxPrice: base.max + variance + trendBump,
            buyerDemandScore: Math.min(0.95, 0.72 + i * 0.04),
            dataSource: 'DEMO_SYNTHETIC_APMC',
            isDemoData: true,
          });
        }
      }
    }
    if (priceDocs.length > 0) {
      await MandiPrice.insertMany(priceDocs);
    }
  }

  return {
    farmerId: demoFarmer._id,
    mandiCount: await Mandi.countDocuments(),
    buyerCount: await Buyer.countDocuments(),
    priceRecordCount: await MandiPrice.countDocuments(),
  };
}

module.exports = { seedDemoData, COMMODITY_BASELINES };
