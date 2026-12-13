# Agri Mandi AI Negotiator — Architecture

## 1. High-Level Overview
The **Agri Mandi AI Negotiator** is a self-contained, 4-tier standalone module designed to operate independently and mount cleanly into a larger agricultural platform.

```
┌───────────────────────────┐
│   Frontend (Vanilla JS)   │  HTML5 + CSS3 (Tailwind + Hanken Grotesk) + Chart.js
└─────────────┬─────────────┘
              │ REST API (/api/*)
┌─────────────▼─────────────┐
│  Node.js + Express.js API │  Mountable Router (createMandiNegotiatorRouter)
├─────────────┬─────────────┤
│             │             │
▼             ▼             ▼
MongoDB    ML Service     Negotiation & Deal Engine
(Mongoose) (FastAPI)      (Multi-Buyer Rounds, Farmer Min Protection)
```

## 2. Module Responsibilities
1. **Frontend (`frontend/`)**:
   - Presents the 9–10 negotiator views: Dashboard Overview, Start New Negotiation (Crop & Quantity Details), Mandi Price Prediction, Best Mandi Finder, Buyer Matching, Live Negotiation, Best Deal Recommendation, Negotiation History, and Settings.
   - Clearly labels **Demo Mode** (synthetic APMC dataset + simulated demo buyers) vs **Live Mode** (verified buyers & live data ingestion).
2. **Backend (`backend/`)**:
   - **Routes & Middleware**: Input validation (`validate.js`), auth-ready role context (`authContext.js`), rate limiting (`express-rate-limit`), DB health guard (`requireDbConnection`), structured error formatting (`errorHandler.js`).
   - **Services**:
     - `mlClient.js`: HTTP client to the Python FastAPI ML service with graceful `503 ML_SERVICE_UNAVAILABLE` handling.
     - `mandiService.js`: Calculates Gross Revenue, Transport Cost, Mandi Charges, and Net Return to rank mandis.
     - `buyerService.js`: Queries MongoDB `buyers` collection, computes suitability match score (0–100), and filters demo vs verified buyers.
     - `negotiationService.js`: Multi-buyer, multi-round AI bargaining engine with farmer minimum-price protection and full round-by-round `NegotiationOffer` audit logs.
     - `dealService.js`: Ranks final offers by net revenue + reliability, enforces duplicate-acceptance guard, and generates deal receipts.
3. **ML Service (`ml-service/`)**:
   - **Data Ingestion (`datasets/live_ingestion.py`)**: Separates synthetic demo dataset from verified live market API ingestion.
   - **Training (`training/train_model.py`)**: Compares `GradientBoostingRegressor` and `RandomForestRegressor` using MAE, RMSE, and R², saving the best Joblib pipeline and evaluation report.
   - **Prediction (`prediction/predictor.py` + `main.py`)**: FastAPI service exposing `/health`, `/meta`, `/predict`, and `/price-history`.

## 3. WebSocket Readiness
The negotiation state machine (`Negotiation` + `NegotiationOffer` collections) is decoupled from HTTP transport inside `negotiationService.js`, allowing a Socket.IO or `ws` adapter to emit `negotiation:round_update` events whenever `advanceNegotiationRound` completes without changing business logic.
