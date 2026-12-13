# Agri Mandi AI Negotiator — API Documentation

Base URL (standalone): `http://localhost:5000/api`  
Response envelope:
- Success: `{ "success": true, "data": ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

---

## 1. Health & Demo Seeding
- `GET /api/health` — Returns backend status and ML service health (`mlService.available`).
- `POST /api/demo/seed` — Seeds demo mandis, demo mandi prices, and demo buyers (only when `ALLOW_DEMO_MODE=true`).

## 2. Farmers & Crops
- `POST /api/farmers` — Register a farmer profile.
- `GET /api/farmers/:id` — Fetch farmer profile.
- `POST /api/crops` — Submit & validate crop lot (`cropName`, `variety`, `grade`, `quantityQtl > 0`, `state`, `district`, `expectedPricePerQtl`, `minAcceptablePricePerQtl <= expectedPricePerQtl`, `harvestDate`).
- `GET /api/crops` — List recent crop submissions.
- `GET /api/crops/:id` — Fetch crop by ID.

## 3. Mandi Price Prediction & Best Mandi Finder
- `GET /api/mandi/meta` — Proxy ML metadata (commodities, states, mandis, model metrics, `is_demo_data`).
- `POST /api/mandi/predict-price` — Predict fair modal price, min/max range, recommended selling price, suggested floor, market trend, and confidence. Saves record in `price_predictions`.
- `GET /api/mandi/price-history?commodity=...&state=...&mandi=...` — Historical price series from ML service.
- `POST /api/mandi/find-best-mandi` — Compare mandis by Gross Revenue, Transport Cost, Applicable Charges, and Estimated Net Return.

## 4. Buyer Matching
- `POST /api/mandi/match-buyers` — Match and rank eligible buyers from MongoDB (`mode`: `"demo"` or `"live"`).
- `GET /api/buyers` — List active buyers.
- `GET /api/buyers/:id` — Get buyer details.
- `POST /api/buyers` — Register a new buyer (requires `buyer` or `admin` role).

## 5. Multi-Buyer AI Negotiation
- `POST /api/negotiations/start` — Initialize multi-buyer negotiation (`cropId`, `buyerIds`, `selectedMandi`, `predictedFairPrice`, `mode`, `strategy`, `maxRounds`).
- `POST /api/negotiations/:id/counter` — Advance one negotiation round; in `demo` mode simulates buyer counter-responses tagged `DEMO_BUYER_SIMULATION`; in `live` mode accepts `liveBuyerOffers: [{ buyerId, offeredPricePerQtl }]`.
- `GET /api/negotiations` — List negotiations.
- `GET /api/negotiations/:id` — Get negotiation state, offer history, and ranked recommendations.
- `GET /api/negotiations/:id/offers` — Get round-by-round offer audit log.
- `POST /api/negotiations/:id/stop` — Stop negotiation (farmer action).
- `GET /api/negotiations/:id/recommendation` — Rank final offers by net revenue, reliability, and farmer-minimum compliance.

## 6. Deal Management
- `POST /api/deals/:id/accept` — Farmer accepts recommended/selected buyer offer (`:id` is `negotiationId`). Prevents duplicate acceptance (`409 DUPLICATE_DEAL_ACCEPTANCE`) and blocks below-minimum offers (`400 BELOW_FARMER_MINIMUM`).
- `POST /api/deals/:id/reject` — Farmer rejects final offers.
- `GET /api/deals` — List accepted deals.
- `GET /api/deals/:id` — Get deal receipt details.
