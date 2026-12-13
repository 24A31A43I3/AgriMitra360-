# Agri Mandi AI Negotiator — Complete Codebase Audit (`IMPLEMENTATION_AUDIT.md`)

## 1. Existing Architecture & Functionality
The application is a 4-tier standalone module under `agri-mandi-negotiator/`:
- **Frontend (`frontend/`)**: `index.html` + `app.js` (Farmer Portal), `buyer.html` + `buyerApp.js` (Buyer Portal), `api.js`, `charts.js`, `styles.css` (Tailwind CDN + Hanken Grotesk + Chart.js).
- **Backend (`backend/`)**: Express.js (`app.js`, `server.js`) exposing mountable `/api` routes (`negotiatorRoutes.js`, `negotiatorController.js`), service layer (`mlClient.js`, `mandiService.js`, `buyerService.js`, `negotiationService.js`, `dealService.js`, `notificationService.js`, `authService.js`, `realtimeHub.js`), and Mongoose models (`User`, `Farmer`, `Buyer`, `Crop`, `Mandi`, `MandiPrice`, `PricePrediction`, `Negotiation`, `NegotiationOffer`, `Deal`, `Notification`).
- **ML Service (`ml-service/`)**: FastAPI (`main.py`), `MandiPredictor` (`prediction/predictor.py`), `MarketDataIngestionLayer` (`datasets/live_ingestion.py`), and `training/train_model.py` trained on `datasets/mandi_demo_dataset.csv`.
- **Real-Time**: Server-Sent Events (`GET /api/events`) pushing `push_notification` and `negotiation_update` events.

---

## 2. Verified Problems Discovered

### 2.1 ML Demand Score Scale Mismatch
- **Problem**: `ml-service/datasets/mandi_demo_dataset.csv` stores `buyer_demand_score` in `[3.5, 5.0]`, whereas `ml-service/main.py` (`PricePredictionRequest`, line 38) validates `ge=0.0, le=1.0`, and `backend/src/services/mlClient.js` defaults `buyerDemandScore` to `0.78`.
- **Why it is a problem**: Inference inputs (`0.0–1.0`) fall completely outside the `StandardScaler` training distribution (`3.5–5.0`), distorting predictions.
- **Files**: `ml-service/main.py`, `ml-service/training/train_model.py`, `ml-service/prediction/predictor.py`, `backend/src/services/mlClient.js`.
- **Solution**: Standardize on `0.0–1.0` everywhere: normalize `buyer_demand_score` from `[3.5, 5.0]` to `[0.0, 1.0]` in `train_model.py` (or `((score - 3.5) / 1.5)` / `score / 5.0` consistently) and validate `[0.0, 1.0]` in both training and FastAPI prediction, retrain the model, and update `model_metadata.json`.

### 2.2 ML Evaluation & Confidence Calibration Gaps
- **Problem**: `train_model.py` uses only a random 80/20 split on synthetic data (`MAE: 156.59, RMSE: 230.31, R²: 0.9952`) without chronological validation, unseen-mandi validation, per-commodity metrics, or a baseline model. `predictor.py` hardcodes `confidence_score` (`0.88`, `0.76`, `0.62`).
- **Files**: `ml-service/training/train_model.py`, `ml-service/prediction/predictor.py`.
- **Solution**: Add chronological split, unseen-mandi holdout evaluation, `DummyRegressor` baseline comparison, per-commodity MAE/RMSE/R², and residual-based prediction intervals with explicit demo-data disclaimers.

### 2.3 Live Market Data Ingestion Stub
- **Problem**: `ml-service/datasets/live_ingestion.py` checks `LIVE_MANDI_API_URL` / `LIVE_MANDI_API_KEY` but has no fetch, validation, normalization, deduplication, or historical storage logic.
- **Files**: `ml-service/datasets/live_ingestion.py`, `ml-service/main.py`.
- **Solution**: Implement `fetch_live_market_data()` supporting authorized Agmarknet/data.gov.in or JSON feeds with schema validation, commodity/mandi/date/unit normalization, deduplication, timestamped caching, and clean fallback when credentials are absent.

### 2.4 Mandi Price Lookup Fallback & Incomplete Expense Breakdown
- **Problem**: `backend/src/services/mandiService.js` (lines 54–60) falls back to other mandis' commodity prices and presents them as `currentPricePerQtl` for the requested mandi. Net return omits loading, unloading, packaging, and labour costs, and uses hardcoded distance/fee fallbacks.
- **Files**: `backend/src/services/mandiService.js`, `backend/src/models/Mandi.js`.
- **Solution**: Enforce exact `(mandiName, commodity)` matching first; mark any regional/state fallback explicitly as `priceMatchType: 'REGIONAL_ESTIMATE'`; add loading, unloading, packaging, labour, and mandi fees to `Mandi` and net-return calculations; distinguish verified vs estimated expenses.

### 2.5 Buyer Matching Default Ratings & Capacity Tracking
- **Problem**: `Buyer.js` defaults `rating: 4.2` and `paymentReliability: 0.9` for unverified/new buyers. `buyerService.js` treats default ratings as verified and does not track `completedDealsCount`, `cancelledDealsCount`, `disputesCount`, or `currentCommittedQtl`.
- **Files**: `backend/src/models/Buyer.js`, `backend/src/services/buyerService.js`.
- **Solution**: Separate `isRatingVerified` / `verifiedMetrics` from initial defaults; track completed/cancelled/disputed deals and remaining capacity; explain why each buyer is recommended.

### 2.6 Static Negotiation Formulas & Lack of Historical Learning / Modes
- **Problem**: `negotiationService.js` uses a fixed linear concession formula (`computeCounterAsk`), lacks adaptive action recommendations (`ACCEPT_RECOMMENDED`, `COUNTER`, `WAIT_FOR_BUYERS`, `INVITE_MORE_BUYERS`, `STOP_UNPRODUCTIVE`), lacks offer expiration/timeouts, and does not learn from completed negotiation outcomes. Demo mode was completely removed instead of being cleanly separated from Live Mode.
- **Files**: `backend/src/services/negotiationService.js`, `backend/src/models/Negotiation.js`, `backend/src/models/NegotiationOffer.js`.
- **Solution**: Build an adaptive decision engine using market trend, competing offers, perishability/urgency, and historical `NegotiationOutcome` statistics; add offer expiration & negotiation timeout handling; support cleanly separated `demo` and `live` modes.

### 2.7 Security & Authentication Vulnerabilities
- **Problem**: `backend/src/middleware/authContext.js` blindly trusts `x-user-role` and `x-user-id` request headers without verifying a signed JWT (`verifyToken`). Farmer and Admin login endpoints do not exist, resource ownership (`crop.farmerId`, `negotiation.farmerId`) is not enforced, and sensitive actions lack audit logs.
- **Files**: `backend/src/middleware/authContext.js`, `backend/src/routes/negotiatorRoutes.js`, `backend/src/controllers/negotiatorController.js`.
- **Solution**: Implement JWT authentication (`Authorization: Bearer <token>`) for Farmer, Buyer, and Admin accounts (with backward-compatible test/integration hook only when explicitly signed or in controlled standalone test helpers), enforce resource ownership checks, add `AuditLog` persistence, and enforce strict CORS/rate-limiting.

### 2.8 Database & Deal Lifecycle Reliability
- **Problem**: `Deal.js` only supports 4 statuses (`Accepted`, `Rejected`, `Pending_Transport`, `Pending_Payment`). `acceptDeal` in `dealService.js` lacks atomic idempotency keys and concurrent-update guards.
- **Files**: `backend/src/models/Deal.js`, `backend/src/services/dealService.js`.
- **Solution**: Expand `Deal` lifecycle (`Negotiating`, `Accepted`, `Payment_Pending`, `Payment_Completed`, `Pickup_Scheduled`, `In_Transit`, `Delivered`, `Completed`, `Cancelled`, `Disputed`), add `idempotencyKey`, atomic conditional updates, and audit history.

### 2.9 Missing Functionalities, SSE Reliability & Multilingual UI
- **Problem**: Missing Smart Sell Timing, Buyer Reputation computation, Transport & Logistics, Payment Sandbox, Crop Quality module, Farmer Dashboard KPIs, SSE `id` / `Last-Event-ID` recovery, and `en`/`te`/`hi` i18n support.
- **Files**: `backend/src/services/realtimeHub.js`, `frontend/index.html`, `frontend/buyer.html`, `frontend/js/app.js`, `frontend/js/buyerApp.js`, `frontend/js/api.js`.

---

## 3. Implementation Plan (Stages 2–11)
1. **Stage 2**: Fix ML demand scale (`0–1`), chronological & unseen-mandi validation, baseline comparison, `live_ingestion.py`, and `mandiService.js` exact matching + full net-return formula.
2. **Stage 3**: Harden `authContext.js` (real JWT verification + Farmer/Admin/Buyer auth), `AuditLog`, resource ownership, and atomic `Deal` lifecycle.
3. **Stage 4**: Upgrade `Buyer.js`, `buyerService.js`, `Negotiation.js`, `NegotiationOutcome.js`, and build the Adaptive Negotiation Engine + Demo/Live mode separation + offer timeouts.
4. **Stage 5**: Add Smart Sell Timing, Buyer Reputation, Transport & Logistics, Payment Sandbox, Crop Quality, SSE `Last-Event-ID` recovery, and `en`/`te`/`hi` i18n.
5. **Stage 6**: Update `frontend/` (`index.html`, `buyer.html`, `app.js`, `buyerApp.js`, `api.js`, `i18n.js`) preserving existing visual design.
6. **Stage 7**: Expand `backend/tests/negotiator.test.js` + ML Python tests, run all suites, and update documentation (`IMPLEMENTATION_CHANGELOG.md`, `API_DOCUMENTATION.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `ENVIRONMENT_SETUP.md`, `README.md`).
