# AgriMitra 360° — Smart Farm, AI Crop Doctor, AgriMarketplace & Mandi Negotiator

AgriMitra 360° is a full-stack, mobile-ready smart agriculture platform built with **Node.js**, **Express**, **MongoDB Atlas**, **Twilio Verify**, **PyTorch / ResNet-18**, and **ESP32 + Arduino UNO IoT hardware**. It supports **English (`en`)**, **Telugu (`te`)**, and **Hindi (`hi`)** with synchronized text translation, voice narration (TTS), and voice commands.

---

## 1. Complete Application Workflow

```mermaid
flowchart TD
    L["Landing Page (/)"] -->|Discover AgriMitra| A["Phone OTP Auth (/app#auth)"]
    A -->|Twilio Verify OTP| B{"Returning Farmer?"}
    B -->|Yes - Profile & Crop Saved| H["Home Dashboard (#agri-home)"]
    B -->|No - New Farmer| O1["Language Selection (EN / TE / HI)"]
    O1 --> O2["Farmer & Crop Onboarding"]
    O2 --> H

    H --> F["Smart Field & IoT Control (#view-field)"]
    H --> D["AI Crop Doctor (#view-ai)"]
    H --> M["AgriMarketplace (#view-market)"]
    H --> N["AI Mandi Negotiator (#view-sell)"]

    F <-->|POST /api/device/telemetry & GET /api/device/command| ESP["ESP32 Gateway (hardware/esp32_gateway)"]
    ESP <-->|UART Serial| UNO["Arduino UNO + Soil, DHT11, Relay, OLED (hardware/uno_controller)"]

    N <-->|/api/mandi-nego/*| BP["Verified Buyer Portal (/buyer/login)"]
```

### User Journey
1. **Landing Page (`/`)**: Farmers enter from the landing page and click **Discover AgriMitra**, which routes into the main app at `/app`.
2. **Authentication & Smart Routing (`/app`)**:
   - Farmers verify their 10-digit mobile number via **Twilio Verify OTP** (`/api/auth/send-otp` and `/api/auth/verify-otp`).
   - **Returning farmers** with saved profile and crop details are routed directly to the **Home Dashboard** (`#agri-home`) without repeating onboarding.
   - **New farmers** choose their preferred language (**English / తెలుగు / हिंदी**) and enter farm & crop details once.
3. **Home Dashboard (`#agri-home`)**:
   - Displays live field telemetry (soil moisture, soil temperature, humidity & weather, water used today), interactive pump controls (`START PUMP` / `STOP PUMP`, Manual/Auto threshold), crop health card, recent irrigation activity, and performance charts.
4. **Smart Field & IoT (`#view-field`)**:
   - Real-time hardware connection indicator, moisture/climate gauge tracking, automated threshold configuration, and animated crop cycle tracker.
5. **AI Crop Doctor (`#view-ai`)**:
   - Farmers capture a leaf photo with the live camera scanner or upload from gallery.
   - The backend (`server/services/aiDoctorService.js` + `leaf_classifier.py` / `resnet_classifier.py` / `kaggle_plant_model.pt`) identifies plant diseases and provides treatment recommendations, plus a multilingual AI Agronomy Chatbot (`/api/ai/chat`).
6. **AgriMarketplace (`#view-market`)**:
   - Full catalog across 7 agricultural categories (*Seeds & Saplings*, *Fertilizers & Nutrients*, *Pesticides & Crop Protection*, *Agricultural Equipment*, *Irrigation Products*, *Organic Farming Products*, *Farm Technology & IoT Devices*).
   - Server-backed search, category/brand/crop/price/organic/availability filters, sorting, product comparison (up to 3 products), persistent MongoDB cart & wishlist, checkout (COD / UPI / Razorpay test mode), order tracking, verified seller info, reviews, and AI Shopping Assistant.
7. **AI Mandi Negotiator (`#view-sell` / `/mandi-negotiator/`)**:
   - Dedicated full-section workspace for farmers inside the **Mandi** tab: crop listing, ML price prediction, nearby mandi finder (including Kakinada & regional buyers), live multi-round bargaining with verified buyers, best-deal recommendation, and transport scheduling.
   - Buyers log in separately at `/buyer/login`.
8. **Multilingual Text & Voice (`EN / TE / HI`)**:
   - Switching language updates UI labels across all sections and switches voice narration (`/api/ai/tts` proxy + Web Speech fallback) and voice command recognition to the selected language.

---

## 2. Organized Project Structure

```text
.
├── index.html                  # Main SPA shell (Home, Field, AI Doctor, Market, Mandi Negotiator)
├── app.js                      # Frontend state, routing, i18n, voice TTS/STT, AI, Marketplace
├── api.js                      # Typed REST API client (window.AgriMitraAPI)
├── data.js                     # EN/TE/HI translation dictionaries & reference data
├── styles.css                  # App theme, animations, and mobile-responsive rules
├── package.json                # Node.js dependencies & npm scripts
├── .env / .env.example         # Environment configuration (MongoDB, Twilio, PORT, etc.)
│
├── landing/                    # Public landing page served at /
├── home/                       # Modular Home Dashboard UI (home/css/home.css, home/js/home.js)
│
├── hardware/                   # Plug-and-play IoT device firmware
│   ├── esp32_gateway/
│   │   └── esp32_gateway.ino   # Wi-Fi HTTP gateway between Arduino UNO & Express backend
│   └── uno_controller/
│       └── uno_controller.ino  # Soil moisture, DHT11, Relay pump, OLED & button controller
│
├── mandi nego/                 # Integrated AI Mandi Negotiator module
│   ├── backend/                # /api/mandi-nego/* routes, models, buyer activation worker
│   ├── frontend/               # Farmer (/mandi-negotiator/) & Buyer (/buyer/login) UI
│   └── ml-service/             # Optional Python ML price prediction service
│
└── server/                     # Main Express Backend
    ├── server.js               # Server entrypoint (mounts /, /app, /mandi-negotiator, /api/*)
    ├── config/                 # DB connection & marketplace/mandi seeders
    ├── controllers/            # Auth, AI, IoT, and Marketplace controllers
    ├── middleware/             # JWT auth & error middleware
    ├── models/                 # Mongoose schemas (User, Telemetry, Product, Order, Cart, etc.)
    ├── routes/                 # authRoutes.js, aiRoutes.js, iotRoutes.js, marketplaceRoutes.js
    └── services/               # Twilio Verify, AI Doctor, AI Chat, and ML model artifacts
```

---

## 3. Connecting Your Hardware Device (ESP32 + Arduino UNO)

### Pin Wiring

| Arduino UNO | Connects To | Notes |
|---|---|---|
| `A0` | Capacitive / Resistive Soil Moisture Sensor | Analog output (`> 500` = dry, `<= 500` = wet) |
| `Pin 7` | DHT11 Temperature & Humidity Sensor | Digital data pin |
| `Pin 8` | 5V Relay Module (`IN`) | Controls water pump (`RELAY_ACTIVE_LOW 1`) |
| `Pin 6` | Manual Push Button | Hardware pump toggle (debounced) |
| `Pin 9` | Buzzer | Audio alert on pump/threshold event |
| `SDA / SCL` (`A4 / A5`) | SSD1306 128x64 OLED Display | Optional local status display |
| `Pin 2 (RX)` | ESP32 `Pin 17 (TX2)` | SoftwareSerial UART |
| `Pin 3 (TX)` | ESP32 `Pin 16 (RX2)` | SoftwareSerial UART |
| `GND` | ESP32 `GND` | **Common ground required** |

### Firmware Setup Steps
1. **Flash Arduino UNO**: Open `hardware/uno_controller/uno_controller.ino` in Arduino IDE, install `DHT sensor library`, `Adafruit GFX`, and `Adafruit SSD1306`, select **Arduino UNO**, and upload.
2. **Configure & Flash ESP32**: Open `hardware/esp32_gateway/esp32_gateway.ino`:
   - Set `ssid` and `password` to your Wi-Fi network.
   - Set `backendUrl` to your server's LAN IP and port, e.g.:
     ```cpp
     const String backendUrl = "http://<YOUR_COMPUTER_LAN_IP>:5050/api/device";
     ```
   - Select your **ESP32 Dev Module** board and upload.
3. **Verify Hardware Connection**:
   - Once powered on, ESP32 posts sensor readings every `2.5s` to `POST /api/device/telemetry` and polls pump commands every `1.5s` from `GET /api/device/command?deviceId=irrigation-01`.
   - The web UI (`#agri-home` and `#view-field`) automatically switches from **Offline / Waiting** to **Hardware Online** as soon as telemetry arrives.

---

## 4. Running the Project Locally

### Prerequisites
- **Node.js** v18+
- **MongoDB Atlas** URI (or local MongoDB)
- **Twilio Verify** credentials (for live SMS OTP; demo/fallback handled if configured)
- Optional **Python 3** + `.venv` with PyTorch for local leaf disease model inference

### Environment Variables (`.env`)
Copy `.env.example` to `.env` and configure:
- `PORT=5050`
- `MONGODB_URI=...`
- `JWT_SECRET=...`
- `TWILIO_ACCOUNT_SID=...`, `TWILIO_AUTH_TOKEN=...`, `TWILIO_VERIFY_SERVICE_SID=...`

### Start the Server
```bash
npm install
PORT=5050 npm start
```
Then open:
- **Landing Page**: `http://localhost:5050/`
- **AgriMitra App**: `http://localhost:5050/app`
- **Buyer Portal**: `http://localhost:5050/buyer/login`
- **API Health Check**: `http://localhost:5050/api/health`

---

## 5. Key Backend API Endpoints

| Area | Method & Path | Purpose |
|---|---|---|
| Health | `GET /api/health` | Server, MongoDB Atlas & Twilio status |
| Auth | `POST /api/auth/send-otp`, `POST /api/auth/verify-otp`, `PUT /api/auth/profile` | Farmer OTP login & profile persistence |
| IoT | `POST /api/device/telemetry`, `GET /api/device/command`, `GET /api/device/status`, `POST /api/device/control` | ESP32 telemetry ingestion & pump control |
| AI | `POST /api/ai/diagnose`, `POST /api/ai/chat`, `GET /api/ai/tts` | Leaf disease diagnosis, agronomy chat & EN/TE/HI TTS |
| Marketplace | `GET /api/marketplace/products`, `POST /api/marketplace/cart`, `POST /api/marketplace/orders` | Catalog, filters, cart, wishlist & orders |
| Mandi Negotiator | `/api/mandi-nego/*` | Crop listings, buyer matching, live negotiation & deals |
