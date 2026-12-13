# Implementation Changelog (`IMPLEMENTATION_CHANGELOG.md`)

## v2.0.0 — Complete Audit & Production Hardening

### ML Service (`ml-service/`)
- **Demand Score Scale Fix**: Normalized `buyer_demand_score` from `[3.5, 5.0]` to `[0.0, 1.0]` across `datasets/live_ingestion.py`, `training/train_model.py`, `prediction/predictor.py`, and `main.py`.
- **Validation & Evaluation**: Upgraded `training/train_model.py` with chronological 80/20 split, unseen-mandi `GroupShuffleSplit` validation, `DummyRegressor` baseline comparison, per-commodity MAE/RMSE/R², and `clone()` isolation.
- **Live Market Ingestion**: Implemented `fetch_live_market_data()` and `normalize_market_record()` in `datasets/live_ingestion.py` with deduplication, unit/date normalization, and timestamped caching (`live_market_cache.json`), keeping synthetic demo data strictly separate.
- **ML Unit Tests**: Added `ml-service/tests/test_ml.py`.

### Backend, Security & Database (`backend/`)
- **JWT Authentication & Ownership**: Replaced header-trusted roles in `authContext.js` with strict HMAC-SHA256 JWT verification (`Authorization: Bearer <token>` and `?token=` for SSE). Added `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, and resource ownership checks on crops, negotiations, and deals.
- **Audit Logging**: Added `AuditLog` model and `auditService.js`.
- **Mandi Net-Return Engine**: Upgraded `mandiService.js` and `Mandi.js` with exact `(mandiName, commodity)` matching, explicit `REGIONAL_ESTIMATE` / `NATIONAL_ESTIMATE` / `ML_ESTIMATE` labeling, and full expense breakdown (transport, loading, unloading, packaging, labour, mandi fees, handling charges).
- **Buyer Matching & Reputation**: Removed unverified default ratings (`rating: null` until verified deals complete), added available capacity filtering (`maxPurchasingCapacityQtl - currentCommittedQtl`), and implemented `recomputeBuyerReputation()` from completed/cancelled/disputed deals.
- **Adaptive Negotiation Engine**: Added `NegotiationOutcome` learning, crop perishability/urgency awareness, structured `recommendedAction` (`ACCEPT_RECOMMENDED`, `COUNTER`, `INVITE_MORE_BUYERS`, `STOP_UNPRODUCTIVE`), offer expiration (`expiresAt`), and cleanly separated `demo` vs `live` modes.
- **Deal Lifecycle, Logistics & Sandbox Payments**: Expanded `Deal.js` lifecycle (`Accepted`, `Payment_Pending`, `Payment_Completed`, `Pickup_Scheduled`, `In_Transit`, `Delivered`, `Completed`, `Cancelled`, `Disputed`), atomic conditional locking + `x-idempotency-key` in `acceptDeal`, transport scheduling, sandbox escrow payment, and cancel/dispute endpoints.
- **Smart Sell Timing & SSE Recovery**: Added `sellTimingService.js` (`POST /api/mandi/sell-timing`) and SSE event IDs + `Last-Event-ID` replay in `realtimeHub.js`.

### Frontend (`frontend/`)
- Added Farmer/Admin Sign-In & Registration modal (`index.html`, `app.js`), 6 Farmer Dashboard KPIs, crop perishability/urgency/moisture fields, Smart Sell Timing card, Adaptive AI Recommendation banner, Transport & Sandbox Payment buttons on deal receipts, and `en`/`te`/`hi` multilingual support (`js/i18n.js`).
- Updated `buyerApp.js` SSE connection to pass JWT `?token=`.
