# Agri Mandi AI Negotiator — Audit & Development Plan

## 1. Executive Summary
This document audits the 12 uploaded reference files from the AgriMitra 360° prototype and defines the clean-room architecture for building the **Agri Mandi AI Negotiator** as a standalone, production-oriented, integration-ready module.

---

## 2. Audit of Uploaded Files

### A. Frontend (`index.html`, `styles.css`, `app.js`, `data.js`, `api.js`)
- **What to Reuse Conceptually**:
  - Visual identity & design system: `Hanken Grotesk` typography, `Material Symbols Outlined` icons, Tailwind CSS + custom CSS tokens (`--primary: #012d1d`, `--primary-container: #1b4332`, `--secondary: #116c4a`, `--secondary-container: #a1f4c8`, `--tertiary-container: #503700`, `--surface: #f9faf6`, `--surface-container-lowest: #ffffff`, `--error: #ba1a1a`, `--ai-indigo: #4f46e5`).
  - Glassmorphism & card styling: `.eco-glass`, `.ai-glass`, `.negotiator-glow-card`, `.buyer-card-winner`, `.chat-bubble-ai`, `.chat-bubble-buyer`, `.card-shadow`, `rounded-2xl`/`rounded-3xl` cards, responsive sidebar + mobile bottom navigation.
- **What Needs Rebuilding / Fixing**:
  - Remove unrelated platform modules (AI Crop Doctor, IoT Smart Irrigation, Fertilizer/Seeds Marketplace, Weather).
  - Replace hardcoded `negotiatorBuyers` (`Shree Ganesh Agri Exporters`, `Balaji Spices`, `Karnal Local Mandi Yard 4`) and hardcoded deal numbers (`agreedPrice = 12450`, `- 600` transit cost) with live API-driven workflows.
  - `api.js` called endpoints (`/api/mandi/match-buyers`, `/api/mandi/auto-bargain`, `/api/mandi/predict-price`, `/api/mandi/meta`) that did not exist in the uploaded backend `main.py`.
  - Add dedicated views for all required negotiator sections: Dashboard Overview, Start New Negotiation, Crop & Quantity Details, Mandi Price Prediction, Best Mandi Finder, Buyer Matching, Live Negotiation, Best Deal Recommendation, Negotiation History, and Settings.
  - Add explicit **Demo Mode** vs **Live Mode** indicators so synthetic/demo data is never mistaken for live market data.

### B. Machine Learning & Dataset (`data_collector.py`, `mandi_dataset.csv`, `mandi_metadata.json`, `train_model.py`, `mandi_price_model.joblib`)
- **What to Reuse Conceptually**:
  - 10-commodity, 15-state, 51-mandi schema structure (`commodity`, `variety`, `grade`, `state`, `mandi`, `distance_km`, `arrivals_qtl`, `buyer_demand_score`) and `StandardScaler` + `OneHotEncoder(handle_unknown='ignore')` preprocessing pipeline.
- **Bugs & Limitations Identified**:
  - `mandi_dataset.csv` (6,000 rows) is **100% synthetic** (`data_collector.py`). It must be explicitly labeled `DEMO_SYNTHETIC` and separated from a verified live market data ingestion layer.
  - `train_model.py` trains only `GradientBoostingRegressor` and reports `R² = 0.9956` and `MAE = 147.81` on synthetic data without computing `RMSE` or comparing against alternative models (e.g., `RandomForestRegressor`). High R² on synthetic data must not be claimed as real-world accuracy.
  - `mandi_price_model.joblib` was saved by `train_model.py`, whereas `main.py` tried to load `mandi_price_model.pkl` with incompatible feature names (`daily_arrival_tonnes`, `trend_7d_pct`, `demand_index`, `crop`, `district`).

### C. Backend (`main.py`, `api.js`, `requirements.txt`)
- **Bugs & Missing Functionality**:
  - **Critical Schema & Model Mismatch**: `main.py` loads `mandi_price_model.pkl` (missing) and passes 7 mismatched features (`state, district, crop, grade, daily_arrival_tonnes, trend_7d_pct, demand_index`) instead of the 8 features used in `train_model.py`.
  - Missing Node.js + Express + MongoDB persistence layer.
  - No buyer database, no multi-round multi-buyer negotiation state machine, no farmer minimum-price protection, no deal receipt or duplicate-acceptance prevention.
  - `main.py` only had a basic `/api/negotiate` 1-on-1 script endpoint.

---

## 3. Clean-Room Rebuild Plan

1. **Project Structure**: Independent `agri-mandi-negotiator/` with `frontend/`, `backend/`, `ml-service/`, `docs/`.
2. **ML Service (`ml-service/`)**:
   - Unified feature schema across `training/` and `prediction/`.
   - Model comparison (`GradientBoostingRegressor` vs `RandomForestRegressor`) evaluated with **MAE, RMSE, R²**; best model saved via Joblib with `evaluation_report.json`.
   - FastAPI endpoints: `/health`, `/meta`, `/predict`, `/price-history` with strict Pydantic validation and `data_source: "DEMO_SYNTHETIC"` labeling + pluggable live data ingestion interface.
3. **Backend (`backend/`)**:
   - Node.js + Express + Mongoose with 10 collections (`users`, `farmers`, `buyers`, `crops`, `mandis`, `mandi_prices`, `price_predictions`, `negotiations`, `negotiation_offers`, `deals`).
   - Mountable Express router (`createMandiNegotiatorRouter`) for future main-project integration.
   - Multi-buyer AI negotiation engine with configurable rounds, farmer minimum price protection, complete offer history, demo vs live mode separation, and deal receipt generation with duplicate-acceptance guard.
4. **Frontend (`frontend/`)**:
   - Rebuilt from scratch in HTML5, CSS3, Vanilla JS, Chart.js preserving the AgriMitra 360° visual identity.
5. **Testing & Documentation**:
   - Automated integration & edge-case test suite + `ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `DATABASE_SCHEMA.md`, `INTEGRATION_GUIDE.md`, and `README.md`.
