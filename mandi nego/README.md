# Agri Mandi AI Negotiator

A standalone, modular AI-powered agricultural marketplace negotiation system designed to help farmers discover fair mandi prices, identify the highest net-return mandi, match with ranked buyers, and run real-time multi-buyer and 1-to-1 negotiations with strict farmer minimum-price protection.

Built as an independent module (`mandi nego/`) with a mountable Express router, separated frontend portals, MongoDB Atlas + GridFS storage, and a Python FastAPI ML service so it can run standalone or be integrated into a larger agricultural platform.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Project Folder Structure](#2-project-folder-structure)
3. [How Each Module Works](#3-how-each-module-works)
4. [End-to-End Workflows](#4-end-to-end-workflows)
5. [Environment Configuration](#5-environment-configuration)
6. [Running the Application](#6-running-the-application)
7. [API Endpoints Summary](#7-api-endpoints-summary)
8. [Testing](#8-testing)
9. [Documentation & Main-Platform Integration](#9-documentation--main-platform-integration)

---

## 1. Architecture Overview

The system follows a clean four-layer architecture with two dedicated user portals (Admin Portal is excluded from the current phase):

- **Farmer Portal (`frontend/index.html`)**: Main application interface with dashboard overview, crop listing + 5-image GridFS upload, ML price prediction, smart sell-timing advisor, best mandi finder, buyer matching, live negotiation, best deal recommendation, transport & payments tracking, negotiation history, real-time notifications, multilingual support (`EN`, `TE`, `HI`), a top-right **Buyer** portal button, and a bottom-left **Register as Buyer** button.
- **Buyer Portal (`frontend/buyer.html`)**: Dedicated portal (`/buyer/login`, `/buyer/register`, `/buyer/dashboard`) where verified/active buyers log in using email, username, or mobile number, browse available crop listings, inspect all 5 crop-quality images in a responsive lightbox gallery, submit live price quotes/counteroffers, manage purchasing capacity, schedule pickup, and track sandbox escrow payments.
- **Node.js + Express Backend (`backend/`)**: REST API + Server-Sent Events (SSE) real-time hub, JWT authentication & role-based authorization (`farmer` / `buyer`), persistent buyer auto-activation worker, adaptive negotiation engine, mandi net-return calculator, buyer matching engine, and MongoDB GridFS image streaming.
- **Python FastAPI ML Service (`ml-service/`)**: Regression-based mandi price prediction (`mandi_price_model.joblib`), calibrated per-commodity uncertainty intervals, market trend detection, and separated demo vs. live market data ingestion.
- **MongoDB Atlas + GridFS**: Persistent storage for users, farmers, buyers, crops, mandis, mandi prices, price predictions, negotiations, negotiation offers, negotiation outcomes, deals, notifications, audit logs, and binary crop images in the `cropImages` GridFS bucket.

---

## 2. Project Folder Structure

```text
mandi nego/
├── README.md
├── ENVIRONMENT_SETUP.md
├── IMPLEMENTATION_AUDIT.md
├── IMPLEMENTATION_CHANGELOG.md
│
├── frontend/
│   ├── index.html                      # Farmer Portal (main dashboard + Register as Buyer modal + Transport Calendar modal)
│   ├── buyer.html                      # Separate Buyer Portal (/buyer/login, /buyer/register, /buyer/dashboard)
│   ├── css/
│   │   └── styles.css                  # Shared green agri-tech design system, responsive layout, modals & gallery
│   ├── js/
│   │   ├── api.js                      # Centralized REST + SSE + FormData API client
│   │   ├── app.js                      # Farmer Portal logic, 5-image GridFS uploader, live negotiation & deal UI
│   │   ├── buyerApp.js                 # Buyer Portal auth, 5-image gallery/lightbox, live quoting & deal management
│   │   ├── charts.js                   # Chart.js historical price & negotiation visualizations
│   │   └── i18n.js                     # Multilingual dictionary & DOM translator (English, Telugu, Hindi)
│   └── assets/                         # Static frontend assets
│
├── backend/
│   ├── package.json                    # Scripts: start, dev, seed, test
│   ├── .env.example                    # Environment variable template (no real credentials)
│   ├── tests/
│   │   └── negotiator.test.js          # Automated integration & security test suite
│   └── src/
│       ├── app.js                      # Standalone Express app + mountable router export
│       ├── server.js                   # Server bootstrap, DB connection, reference mandi seeding & activation worker
│       ├── config/
│       │   ├── env.js                  # Environment variable loader & defaults
│       │   ├── db.js                   # MongoDB Atlas / local / optional in-memory dev connection manager
│       │   ├── seedMandis.js           # Reference mandi & price catalog initializer
│       │   └── seedDemo.js             # Optional demo data seeder (only when ALLOW_DEMO_MODE=true)
│       ├── controllers/
│       │   └── negotiatorController.js # HTTP & SSE request handlers for all farmer, buyer, ML & deal routes
│       ├── middleware/
│       │   ├── authContext.js          # JWT verification, attachAuthContext, requireAuth, requireRole
│       │   ├── errorHandler.js         # Consistent JSON error responses & requireDbConnection (503 guard)
│       │   └── validate.js             # Request payload validation helpers
│       ├── models/
│       │   ├── index.js                # Central Mongoose model exports
│       │   ├── User.js                 # Auth accounts (farmer / buyer roles, bcrypt password hashes)
│       │   ├── Farmer.js               # Farmer profiles
│       │   ├── Buyer.js                # Buyer profiles, capacity, reputation, PENDING_ACTIVATION / ACTIVE status
│       │   ├── Crop.js                 # Crop listings + 5 GridFS image metadata references
│       │   ├── Mandi.js                # Mandi master records & fee schedules
│       │   ├── MandiPrice.js           # Historical & current mandi price records with source & timestamp
│       │   ├── PricePrediction.js      # Stored ML predictions & uncertainty bounds
│       │   ├── Negotiation.js          # Negotiation sessions, mode (live/demo), round tracking & status
│       │   ├── NegotiationOffer.js     # Immutable round-by-round offers, counteroffers & 1-to-1 messages
│       │   ├── NegotiationOutcome.js   # Historical negotiation outcome telemetry for adaptive learning
│       │   ├── Deal.js                 # Accepted deals, transport schedule, sandbox payment & lifecycle status
│       │   ├── Notification.js         # Persistent farmer/buyer notifications (read/archive states)
│       │   └── AuditLog.js             # Security & state-change audit trail
│       ├── routes/
│       │   └── negotiatorRoutes.js     # All /api/* REST + SSE routes with Multer (5 images, 5 MB each) & rate limiting
│       └── services/
│           ├── authService.js          # Registration, login, JWT signing/verification, bcrypt hashing
│           ├── buyerActivationWorker.js# Persistent DB-backed worker activating pending buyers in 5-20s
│           ├── buyerService.js         # Crop-compatibility, capacity, location & verified-reputation buyer matching
│           ├── dealService.js          # Atomic/idempotent deal acceptance, transport scheduling & sandbox payments
│           ├── gridfsService.js        # MongoDB GridFS (`cropImages`) compression (sharp), magic-byte check & streaming
│           ├── mandiService.js         # Exact mandi lookup, net-return calculation & mandi comparison ranking
│           ├── mlClient.js             # HTTP client communicating with FastAPI ML service (with fallback handling)
│           ├── negotiationService.js   # Adaptive negotiation engine & farmer minimum-price protection
│           ├── notificationService.js  # Persistent notification CRUD + unread counts
│           ├── realtimeHub.js          # Authenticated SSE stream manager with heartbeats & targeted delivery
│           ├── sellTimingService.js    # Sell-now vs. wait advisor using volatility, storage cost & perishability
│           └── auditService.js         # Audit log writer
│
├── ml-service/
│   ├── main.py                         # FastAPI app (/health, /meta, /evaluation, /live-market, /predict, /price-history)
│   ├── requirements.txt                # FastAPI, Uvicorn, Pandas, NumPy, Scikit-learn, Joblib, Pydantic, Requests
│   ├── datasets/
│   │   ├── mandi_demo_dataset.csv      # Clearly labeled synthetic APMC demonstration dataset
│   │   ├── demo_metadata.json          # Demo dataset schema & metadata
│   │   └── live_ingestion.py           # MarketDataIngestionLayer separating DEMO_SYNTHETIC_APMC from VERIFIED_LIVE_API
│   ├── training/
│   │   └── train_model.py              # Reproducible training pipeline (RandomForest vs GradientBoosting) + evaluation
│   ├── prediction/
│   │   └── predictor.py                # Calibrated price prediction, uncertainty bounds & trend calculation
│   ├── models/
│   │   ├── mandi_price_model.joblib    # Serialized Scikit-learn regression model
│   │   ├── model_metadata.json         # Model version, feature schema (buyer_demand_score 0.0-1.0) & metrics
│   │   └── evaluation_report.json      # Per-commodity & baseline evaluation metrics
│   └── tests/
│       └── test_ml.py                  # ML input validation & prediction unit tests
│
└── docs/
    ├── API_DOCUMENTATION.md
    ├── ARCHITECTURE.md
    ├── AUDIT_AND_PLAN.md
    ├── DATABASE_SCHEMA.md
    └── INTEGRATION_GUIDE.md
```

---

## 3. How Each Module Works

### A. Frontend Portals (`frontend/`)
- **Farmer Portal (`index.html`, `app.js`, `charts.js`, `i18n.js`)**:
  - Single-page dashboard with sidebar navigation for **Dashboard Overview**, **Start New Negotiation**, **Mandi Price Prediction**, **Best Mandi Finder**, **Buyer Matching**, **Crop Listings**, **Live Negotiation**, **Best Deal Recommendation**, **Transport & Payments**, **Negotiation History**, **Notifications**, and **Settings**.
  - **5-Image Crop Uploader**: Enforces exactly 5 crop-quality images (`JPEG`, `PNG`, `WEBP`, max 5 MB each) with instant preview, replace, remove, and upload progress feedback before publishing.
  - **Transport & Payments**: Dedicated section plus a calendar modal (`<input type="date">`) to schedule transport pickup dates, notify the buyer in real time, and record sandbox escrow payment status.
  - **Top-Right `Buyer` Button**: Navigates directly to the separate Buyer Portal (`/buyer/login`).
  - **Bottom-Left `Register as Buyer` Button**: Opens the 17-field Buyer Registration modal directly from the Farmer Portal sidebar without mixing farmer and buyer dashboards.
- **Buyer Portal (`buyer.html`, `buyerApp.js`)**:
  - Completely separate interface served at `/buyer/login`, `/buyer/register`, and `/buyer/dashboard`.
  - Buyers log in with a single identifier (**email**, **username**, or **mobile number**) + password.
  - Displays available crop listings with all 5 GridFS images in a responsive gallery and zoomable lightbox, lets buyers submit live price quotes/counteroffers, decline listings, update purchasing capacity, view accepted deals, and track pickup & payment status.

### B. Backend Services (`backend/src/`)
- **Authentication & Authorization (`authService.js`, `authContext.js`)**:
  - Uses `bcryptjs` for password hashing and signed JWTs (`JWT_SECRET`).
  - Strictly enforces role separation (`requireRole('farmer')`, `requireRole('buyer')`) and resource ownership; never trusts client-supplied role headers.
- **Persistent Buyer Auto-Activation (`buyerActivationWorker.js`)**:
  - Newly registered buyers start with `accountStatus: 'PENDING_ACTIVATION'` and a scheduled activation timestamp (random 5–20 seconds by default, or configurable via `AUTO_APPROVE_BUYER_DELAY_MS`).
  - A database-backed worker polls for due pending accounts so activation completes reliably even across server restarts, idempotently transitioning accounts to `ACTIVE`.
- **MongoDB GridFS Crop Image Pipeline (`gridfsService.js`)**:
  - Validates actual file magic bytes (`JPEG`, `PNG`, `WEBP`), resizes/compresses images with `sharp`, and stores binary files in the `cropImages` GridFS bucket.
  - Cleans up partial uploads if any of the 5 images fail, and deletes associated GridFS files when a crop is deleted.
- **Best Mandi Net-Return Engine (`mandiService.js`)**:
  - Performs exact `(mandiName, commodity)` lookup (`EXACT_MANDI`) and clearly labels regional/ML fallback estimates when exact data is unavailable.
  - Ranks mandis by **Estimated Net Return**:
    `Net Return = Gross Crop Revenue - Transport Cost - Loading Cost - Unloading Cost - Packaging Cost - Labour Cost - Mandi Fees - Other Charges`.
- **Buyer Matching (`buyerService.js`)**:
  - Filters active buyers (`accountStatus: 'ACTIVE'`), checks crop/grade compatibility and remaining capacity (`maxPurchasingCapacityQtl - currentCommittedQtl`), and scores buyers using verified transaction history rather than unverified default ratings.
- **Adaptive Multi-Buyer Negotiation (`negotiationService.js`)**:
  - Evaluates fair ML price, farmer expected price, farmer minimum acceptable price, competing buyer offers, market trend, and historical `NegotiationOutcome` data.
  - Enforces **Farmer Minimum-Price Protection**: never auto-accepts an offer and flags any offer below the farmer's minimum acceptable price.
  - Supports private 1-to-1 buyer offers/messages delivered only to the targeted buyer.
- **Deal Lifecycle & Transport/Payment (`dealService.js`)**:
  - Atomic, idempotent deal acceptance prevents duplicate deals on the same negotiation.
  - Tracks full lifecycle statuses (`Accepted`, `Payment_Pending`, `Payment_Completed`, `Pickup_Scheduled`, `In_Transit`, `Delivered`, `Completed`, `Cancelled`, `Disputed`), transport pickup scheduling, sandbox escrow payments, and downloadable deal receipts.
- **Real-Time Hub (`realtimeHub.js`, `notificationService.js`)**:
  - Authenticated SSE (`/api/events`) with heartbeats and targeted event delivery (`new_offer`, `counter_offer`, `deal_accepted`, `transport_scheduled`, `payment_updated`, etc.) backed by persistent `Notification` documents in MongoDB.

### C. Python ML Service (`ml-service/`)
- Exposes FastAPI endpoints on port `8000`.
- Standardizes `buyer_demand_score` on a `0.0–1.0` scale across training, metadata, and Pydantic request validation.
- Provides predicted modal price, min/max range, recommended selling price, suggested negotiation floor, market trend (`Increasing`, `Decreasing`, `Stable`), model version, and calibrated per-commodity uncertainty intervals.
- Keeps `DEMO_SYNTHETIC_APMC` strictly separated from `VERIFIED_LIVE_API` in `datasets/live_ingestion.py`.

---

## 4. End-to-End Workflows

1. **Farmer Onboarding & Crop Listing**:
   - Farmer registers/logs in -> submits crop details (crop, variety, grade, quantity in quintals, state, district, preferred mandi, expected price, minimum acceptable price, harvest date) + **5 mandatory crop-quality images**.
   - Backend validates inputs (quantity > 0, minimum price <= expected price) and stores compressed images in MongoDB GridFS (`cropImages`).
2. **AI Price Prediction & Smart Sell Timing**:
   - Backend queries FastAPI `/predict` and `sellTimingService` -> returns predicted modal price, uncertainty range, market trend, and a sell-now-or-wait advisory based on volatility, perishability, and storage cost.
3. **Best Mandi & Buyer Matching**:
   - `mandiService` compares mandis by net return after transport and mandi fees.
   - `buyerService` ranks compatible active buyers (`ACTIVE`) with sufficient remaining purchasing capacity.
4. **Buyer Registration, Auto-Activation & Portal Login**:
   - Buyer clicks **Register as Buyer** (bottom-left of Farmer Portal or `/buyer/register`) and completes the 17-field form.
   - Account is saved as `PENDING_ACTIVATION` and automatically activated to `ACTIVE` after 5–20 seconds by `buyerActivationWorker`.
   - Buyer logs in at `/buyer/login` via email, username, or mobile number.
5. **Live Negotiation (Multi-Buyer & Private 1-to-1)**:
   - Farmer starts a negotiation with matched buyers; buyers inspect the 5 GridFS crop images in the Buyer Portal and submit live offers based on crop details.
   - Farmer and AI negotiation engine evaluate offers, send counteroffers or private 1-to-1 messages, and receive real-time SSE + persistent notifications.
6. **Best Deal Recommendation, Acceptance, Transport & Payment**:
   - System ranks final offers by net revenue, reliability, and payment terms.
   - Farmer confirms **Accept Deal** (atomic, single deal per negotiation) -> generates a unique Deal ID & downloadable receipt.
   - Farmer or Buyer schedules a **Transport Pickup** date via the calendar modal (triggering real-time notification to the other party) and records **Sandbox Escrow Payment** status in the **Transport & Payments** section.

---

## 5. Environment Configuration

Copy `backend/.env.example` to `backend/.env` and configure your values:

```env
PORT=5000
NODE_ENV=development
CORS_ORIGIN=*

# MongoDB Atlas (recommended) or local MongoDB URI
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/agri_mandi_negotiator?retryWrites=true&w=majority

# Optional: set true ONLY for local dev without MongoDB installed
# USE_IN_MEMORY_DB=false

# Python FastAPI ML Service
ML_SERVICE_URL=http://127.0.0.1:8000
ML_TIMEOUT_MS=5000

# Negotiation & Rate Limiting
DEFAULT_MAX_ROUNDS=5
MAX_ALLOWED_ROUNDS=10
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=200

# Security & Activation
JWT_SECRET=change_this_in_production
ALLOW_DEMO_MODE=false
# AUTO_APPROVE_BUYER_DELAY_MS=10000
```

> **Note**: Never commit `backend/.env` or real MongoDB Atlas credentials to Git. See [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) for detailed MongoDB Atlas network access and setup steps.

---

## 6. Running the Application

### 1. Start the Python ML Service
```bash
cd "mandi nego/ml-service"
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
python training/train_model.py
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Start the Node.js Backend (also serves the Frontend)
```bash
cd "mandi nego/backend"
npm install
npm start
```
For auto-reload during development:
```bash
npm run dev
```

### 3. Open the Portals
- **Farmer Portal**: `http://localhost:5000/`
- **Buyer Portal Login**: `http://localhost:5000/buyer/login`
- **Buyer Registration**: `http://localhost:5000/buyer/register`
- **Buyer Dashboard**: `http://localhost:5000/buyer/dashboard`

---

## 7. API Endpoints Summary

| Category | Endpoints |
| :--- | :--- |
| **Auth & Health** | `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| **Farmer & Crops** | `POST /api/farmers`, `GET /api/farmers/:id`, `GET /api/dashboard/summary`, `POST /api/crops` (5 images), `GET /api/crops`, `GET /api/crops/:id`, `PATCH /api/crops/:id`, `DELETE /api/crops/:id` |
| **Crop Images (GridFS)** | `GET /api/crops/:cropId/images`, `GET /api/crops/:cropId/images/:imageId` |
| **Buyer Portal & Matching** | `POST /api/buyers`, `POST /api/buyers/login`, `GET /api/buyers/activation-status/:id`, `GET /api/buyers`, `GET /api/buyers/:id`, `GET /api/buyers/:id/negotiations`, `PATCH /api/buyers/me/capacity`, `GET /api/crops/available`, `POST /api/crops/:cropId/buyer-offer`, `POST /api/mandi/match-buyers` |
| **ML Price & Mandis** | `GET /api/mandi/meta`, `GET /api/mandi/evaluation`, `GET /api/mandi/live-market`, `POST /api/mandi/predict-price`, `GET /api/mandi/price-history`, `POST /api/mandi/find-best-mandi`, `POST /api/mandi/sell-timing` |
| **Negotiations** | `POST /api/negotiations/start`, `POST /api/negotiations/:id/counter`, `GET /api/negotiations`, `GET /api/negotiations/:id`, `GET /api/negotiations/:id/offers`, `POST /api/negotiations/:id/stop`, `POST /api/negotiations/:id/buyer-decline`, `POST /api/negotiations/:id/archive`, `GET /api/negotiations/:id/recommendation` |
| **Deals, Transport & Payments** | `POST /api/deals/:id/accept`, `POST /api/deals/:id/reject`, `POST /api/deals/:id/transport`, `POST /api/deals/:id/payment`, `POST /api/deals/:id/cancel-or-dispute`, `GET /api/deals`, `GET /api/deals/:id` |
| **Real-Time & Notifications** | `GET /api/events` (SSE), `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/:id/archive` |

---

## 8. Testing

### Backend Integration & Security Tests
Uses `node --test` with `mongodb-memory-server` and `supertest`:
```bash
cd "mandi nego/backend"
npm test
```

### ML Service Tests
```bash
cd "mandi nego/ml-service"
python -m unittest tests/test_ml.py
```

---

## 9. Documentation & Main-Platform Integration

- [docs/INTEGRATION_GUIDE.md](docs/INTEGRATION_GUIDE.md) — How to mount `createNegotiatorRouter` in an external Express app, share MongoDB, and configure auth/env vars.
- [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) — Detailed REST & SSE request/response contracts.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture and module boundaries.
- [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) — Mongoose schemas, indexes, and GridFS `cropImages` layout.
- [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) — Local, Atlas, and ML service setup guide.
- [IMPLEMENTATION_AUDIT.md](IMPLEMENTATION_AUDIT.md) & [IMPLEMENTATION_CHANGELOG.md](IMPLEMENTATION_CHANGELOG.md) — Codebase audit findings and change history.
