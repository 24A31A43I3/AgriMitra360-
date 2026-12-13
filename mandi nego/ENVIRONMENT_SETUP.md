# Environment Setup Guide (`ENVIRONMENT_SETUP.md`)

## 1. Prerequisites & MongoDB Atlas Setup
- **Node.js**: v20+ (tested on v22.14.0)
- **Python**: 3.10+ (tested on 3.13.3)
- **MongoDB Atlas (Recommended for Persistence & GridFS `cropImages`)**:
  1. Create a free/shared cluster on MongoDB Atlas.
  2. Create a database user with read/write permissions and whitelist your IP (or `0.0.0.0/0` for dev).
  3. Copy your SRV connection string and set `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/agri_mandi_negotiator?retryWrites=true&w=majority` in `backend/.env`.
  4. Set `USE_IN_MEMORY_DB=false` when connecting to MongoDB Atlas.
  - All 5 mandatory crop-quality images are stored physically in the MongoDB GridFS bucket `cropImages` (`cropImages.files` and `cropImages.chunks`).

---

## 2. Environment Variables (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and configure:

| Variable | Description | Default / Example |
|---|---|---|
| `PORT` | Backend HTTP port | `5000` |
| `NODE_ENV` | `development` or `production` | `development` |
| `CORS_ORIGIN` | Allowed frontend origin | `*` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/agri_mandi_negotiator` |
| `USE_IN_MEMORY_DB` | Dev-only in-memory MongoDB fallback | `false` |
| `ML_SERVICE_URL` | FastAPI ML Service base URL | `http://127.0.0.1:8000` |
| `ML_TIMEOUT_MS` | ML request timeout in ms | `5000` |
| `JWT_SECRET` | Secret key for signing JWT tokens | `change_this_in_production` |
| `ALLOW_DEMO_MODE` | Enable `/api/demo/seed` & demo mode | `false` |
| `AUTO_APPROVE_BUYER_DELAY_MS` | Auto-approve pending buyers (ms, `-1` to disable) | `30000` |
| `DEFAULT_MAX_ROUNDS` | Default negotiation rounds | `5` |
| `MAX_ALLOWED_ROUNDS` | Max configurable rounds | `10` |
| `RATE_LIMIT_WINDOW_MS` | Rate limiter window (ms) | `900000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window | `200` |

## 3. ML Service Environment Variables (Optional Live Market API)
- `LIVE_MANDI_API_URL`: Authorized Agmarknet / data.gov.in endpoint URL
- `LIVE_MANDI_API_KEY`: API key for the authorized market feed

---

## 4. Startup Commands

### ML Service
```powershell
cd ml-service
.\.venv\Scripts\python.exe training\train_model.py
.\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000
```

### Backend & Frontend
```powershell
cd backend
npm install
npm start
```

### Tests
```powershell
# ML Unit Tests
cd ml-service
.\.venv\Scripts\python.exe -m unittest tests\test_ml.py -v

# Backend Integration & Security Tests
cd backend
npm test
```
