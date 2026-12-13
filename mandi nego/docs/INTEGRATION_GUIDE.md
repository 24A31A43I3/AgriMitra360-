# Main-Project Integration Guide

This guide explains how to merge the standalone **Agri Mandi AI Negotiator** module into your main agricultural platform without modifying main-project architecture.

---

## 1. Mounting the Express Backend Router
`backend/src/app.js` exports `createMandiNegotiatorRouter(options)`. In your main Express application:

```js
const express = require('express');
const mongoose = require('mongoose');
const { createMandiNegotiatorRouter } = require('./agri-mandi-negotiator/backend/src/app');

const mainApp = express();
mainApp.use(express.json());

// 1. Ensure main platform's Mongoose connection is established
// 2. Mount optional main-platform auth middleware before the negotiator router
mainApp.use('/api', (req, res, next) => {
  // Example: req.user = { id: decoded.id, role: decoded.role, isAuthenticated: true };
  next();
});

// 3. Mount the negotiator router
mainApp.use(
  '/api',
  createMandiNegotiatorRouter({
    mlServiceUrl: process.env.ML_SERVICE_URL,
    allowDemoMode: process.env.ALLOW_DEMO_MODE === 'true',
  })
);
```

All negotiator routes live cleanly under `/api/farmers`, `/api/crops`, `/api/mandi/*`, `/api/buyers`, `/api/negotiations/*`, and `/api/deals/*`.

---

## 2. Connecting the Main MongoDB Database
- The negotiator's Mongoose models (`backend/src/models/*.js`) register on the active `mongoose` default connection.
- If your main project already calls `mongoose.connect(MAIN_MONGODB_URI)`, you do **not** need to call `connectDatabase()` separately.
- Collection names (`users`, `farmers`, `buyers`, `crops`, `mandis`, `mandi_prices`, `price_predictions`, `negotiations`, `negotiation_offers`, `deals`) are isolated and non-destructive.

---

## 3. Authentication Integration
`backend/src/middleware/authContext.js` checks `req.user` first.
- If your main platform's JWT/session middleware sets `req.user = { id, role, isAuthenticated: true }`, the negotiator automatically respects it.
- Otherwise, it reads `x-user-id` and `x-user-role` headers (or defaults to `farmer` in standalone mode).

---

## 4. Configuring the Python ML Service
Run `ml-service/main.py` as an independent microservice (Docker, systemd, or separate port):
```bash
uvicorn main:app --host 0.0.0.0 --port 8000
```
Point the main backend to it via `ML_SERVICE_URL=http://ml-service-host:8000`.
To connect verified live market data (e.g., Agmarknet / e-NAM), configure `LIVE_MANDI_API_URL` and `LIVE_MANDI_API_KEY` in `ml-service/datasets/live_ingestion.py`.

---

## 5. Integrating the Frontend
1. Copy `frontend/` into your main frontend's `/mandi-negotiator/` route or embed it via iframe/micro-frontend.
2. Set `window.AGRI_NEGOTIATOR_API_BASE = 'https://your-main-domain.com/api';` before loading `js/app.js` if hosted on a different origin.

---

## 6. Required Environment Variables
| Variable | Description | Example |
|---|---|---|
| `PORT` | Backend HTTP port (standalone) | `5000` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/agri_mandi_negotiator` |
| `ML_SERVICE_URL` | FastAPI ML prediction base URL | `http://127.0.0.1:8000` |
| `ML_TIMEOUT_MS` | HTTP timeout to ML service | `5000` |
| `ALLOW_DEMO_MODE` | Enable/disable demo buyers & seeding | `true` (dev) / `false` (prod) |
| `DEFAULT_MAX_ROUNDS` | Default negotiation rounds | `5` |
| `CORS_ORIGIN` | Allowed frontend origin | `*` |
