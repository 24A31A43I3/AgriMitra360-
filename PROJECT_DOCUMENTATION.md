# AgriMitra 360° — Complete Project Documentation (Theory & Implementation Guide)

---

## 1. Executive Summary & Core Idea

### 1.1 Problem Statement
Indian smallholder and medium-scale farmers face four disconnected, high-friction challenges across every crop cycle:
1. **Uninformed & Wasteful Irrigation:** Farmers often irrigate based on guesswork rather than real-time soil moisture, crop growth stage, or upcoming rainfall, leading to water wastage, root rot, nutrient leaching, or crop stress.
2. **Delayed Crop Disease Identification:** Visual inspection of leaf spots or nutrient deficiencies is error-prone. By the time an expert is consulted, fungal or bacterial infections have already spread, and farmers frequently buy the wrong chemical inputs.
3. **Fragmented Input Procurement:** Even after knowing what fertilizer or fungicide is needed, farmers struggle to verify authentic products, compare prices, or locate crop-specific treatments for Rice/Paddy and Tomato.
4. **Opaque Mandi Price Discovery & Middleman Dependency:** Farmers lack transparent Modal Price benchmarks, transport-adjusted net profit calculations, direct verified buyers, and formal digital deal receipts during harvest sales.

### 1.2 Our Core Idea & Vision
The core idea of **AgriMitra 360°** is to unify the **entire agricultural lifecycle—from soil preparation and real-time IoT irrigation to AI disease diagnosis, input purchasing, and AI-assisted harvest selling—inside one multilingual, voice-accessible, full-stack platform**.

Rather than forcing farmers to juggle separate apps for weather, sensors, plant doctors, shopping, and market trading, AgriMitra 360° connects every module through shared farmer profile and live sensor context:
- **Physical Field → Cloud → Dashboard:** An Arduino UNO + ESP32 hardware node streams live soil moisture, temperature, and humidity every second and executes remote or automated pump commands.
- **Crop Stage → Water Intelligence:** The farmer's planted date drives a crop-specific lifecycle tracker (**Rice/Paddy** and **Tomato**), dynamically computing optimal water depth, Safe AWD rules, and excess-watering safeguards.
- **Leaf Scan → Treatment → Marketplace:** Scanning a leaf in **AI Crop Doctor** identifies the disease, prescribes both **Natural (Organic)** and **Chemical** remedies, saves the scan permanently, and links directly to matching treatments in **AgriMarketplace** (with Google search fallback if unavailable).
- **Harvest → AI Mandi Negotiator → Verified Buyer → Official Receipt:** Farmers list produce (in **Quintals** or **Kgs** for Tomato/Potato), get ML-predicted modal prices, negotiate live with Admin-approved buyers, and download official PDF receipts with digital signatures.
- **Governance & Trust:** An **Admin Portal** oversees farmer and buyer approvals, account activation/deactivation, e-commerce order fulfillment, and Mandi deal transparency.

---

## 2. System Architecture & Technology Stack

### 2.1 High-Level Architecture
AgriMitra 360° follows a modular, service-oriented web + IoT architecture:

```mermaid
flowchart TD
    L["Public Landing Page (/)"] -->|"Farmer Login"| A["Multilingual Auth & Animated OTP (/app#onboarding-auth)"]
    L -->|"Buyer Login"| BL["Buyer Login & Registration (/buyer/login)"]
    L -->|"Admin Login"| AD["Admin Governance Portal (/admin)"]

    A -->|"New Farmer"| O1["Farm Setup & Crop Selection (/app#onboarding-farm)"]
    O1 -->|"Awaiting Approval"| AP["Admin Approval Gate"]
    AP -->|"Approved"| H["Home Dashboard (/app#home)"]
    A -->|"Approved Returning Farmer"| H

    H --> F["Smart Field & 3D Split View (/app#field)"]
    H --> D["3D AI Crop Doctor (/app#ai)"]
    H --> M["AgriMarketplace (/app#market)"]
    H --> N["Full-Screen AI Mandi Negotiator (/app#sell)"]
    H --> S["Settings & Profile (/app#settings)"]

    F <-->|"POST /api/device/telemetry & GET /api/device/command"| ESP["ESP32 Wi-Fi Gateway (esp32_gateway.ino)"]
    ESP <-->|"9600-baud UART Serial"| UNO["Arduino UNO + Soil, DHT11, Relay, OLED (uno_controller.ino)"]

    N <-->|"/api/mandi-nego/*"| BP["Verified Buyer Portal (/buyer)"]
```

### 2.2 Technology Stack

| Layer | Technologies & Libraries | Role in AgriMitra 360° |
|---|---|---|
| **Frontend UI** | HTML5 modular partials (`pages/*.html`), Tailwind CSS, Custom CSS (`styles.css`, `home/css/home.css`), Vanilla JavaScript (`js/*.js`, `home/js/*.js`) | Fast, dependency-light, refresh-safe SPA with 3D cards, animations, and responsive full-screen views |
| **Backend Server** | Node.js, Express.js (`server/server.js`), JWT (`jsonwebtoken`), Multer, Morgan | REST APIs for auth, IoT telemetry/control, AI diagnosis, marketplace, admin governance, and proxy routing |
| **Database & Storage** | MongoDB Atlas (Mongoose ODM + GridFS for crop lot images) + `localStorage` / in-memory fallbacks | Persistent storage for farmers, buyers, orders, telemetry logs, and scan history |
| **OTP & Verification** | Twilio Verify SMS & Voice OTP (`/api/auth/send-otp`, `/api/auth/verify-otp`) + Demo OTP fallback | Secure 10-digit mobile authentication with multilingual UI |
| **AI & ML Services** | PyTorch ResNet-18 (39 plant disease classes), Python `joblib` Mandi Modal Price Regressor, AI Agronomy Chat & EN/TE/HI TTS Proxy | Automated leaf pathology detection, mandi price prediction, conversational agronomy, and voice narration |
| **IoT Hardware** | Arduino UNO (`uno_controller.ino`) + ESP32 DevKit (`esp32_gateway.ino`), Soil Sensor (`A0`), DHT11 (`D7`), Active-LOW Relay (`D8`), Button (`D6`), Buzzer (`D9`), I2C 128×64 OLED (`SSD1306` / `SH1106`) | Real-time field sensing, local OLED readout, manual button override, and Wi-Fi cloud synchronization |

---

## 3. Detailed Feature-by-Feature Explanation (Theory & Implementation)

### 3.1 Multilingual Login, Animated OTP & Approval-Based Onboarding
**Concept:** Rural accessibility begins at the login screen. A farmer should be able to authenticate in their native language without friction, while the platform maintains security and quality control through Admin verification.

**How It Works & What We Implemented:**
- **Multilingual Login Portal (`pages/onboarding-auth.html`):** Features an immediate **English / తెలుగు / हिंदी** language switcher directly on the login card so every label, instruction, and button translates before sign-in.
- **Animated OTP Verification (`js/onboarding.js`, `styles.css`):**
  - Entering each digit triggers a keystroke pop animation (`otpDigitPop`).
  - Clicking Verify runs an orbital spinner (`otpOrbitSpin`) and sweeping progress bar (`otpSweepBar`).
  - Successful verification highlights all OTP boxes sequentially in green (`otpVerifiedPop`), while an invalid OTP triggers a horizontal shake (`otpShake`).
- **Approval-Based Access Control:**
  - New farmers complete the farm registration form (*"Tell us about your farm"*: name, location/GPS, land area, soil type, and primary crops focused on **Rice / Paddy** and **Tomato**).
  - Once submitted, the farmer enters a **Pending Admin Approval** state until the Admin approves their account in the Admin Portal. Returning approved farmers bypass onboarding and land directly on `/app#home`.
- **Refresh-Safe Routing (`js/main.js`, `js/core.js`):** URL hash (`#home`, `#field`, `#ai`, `#market`, `#sell`, `#settings`) and `localStorage` state ensure refreshing the browser keeps the user on their exact active page.

---

### 3.2 Home Dashboard & Real-Time Farm Performance Analytics
**Concept:** The Home Dashboard acts as the farmer's daily command center, presenting live field conditions, pump status, irrigation automation, and historical trends without fabricated or misleading numbers.

**How It Works & What We Implemented:**
- **Real-Telemetry Gating (`pages/home.html`, `js/home-iot.js`, `home/js/home.js`):**
  - Polls `/api/status` every `1000 ms` for live **Soil Moisture (%)**, **Temperature (°C)**, **Humidity (%)**, **Water Consumed Today (L)**, **Flow Rate (L/min)**, and **Pump Runtime**.
  - Until real Arduino UNO packets arrive via the ESP32, cards display `--` rather than inventing fake readings; temporary UNO disconnects preserve the last valid reading with clear status indicators.
- **Clockwise Pump Animation & Smart Controls:**
  - When the pump is active (`pump === 'ON'`), the irrigation fan graphic rotates smoothly clockwise (`pumpFanSpin`).
  - Supports **Manual (`PUMP_ON` / `PUMP_OFF`)**, **AUTO Mode** (moisture threshold), and **AI Mode** (dynamically adjusts moisture thresholds using crop stage, live temperature/humidity, and 24-hour rain forecast checks).
- **Real-Time Farm Performance Charts (`home/js/api.js`, `home/js/charts.js`, `server/controllers/iotController.js`):**
  - Queries `GET /api/iot/history?range=today|7d|30d` to plot genuine timestamped telemetry for **Soil Moisture (%)**, **Water Use (L)**, **Pump Runtime (min)**, **Temperature & Humidity**, and **Irrigations (cycles)**—auto-refreshing in real time as new ESP32 packets arrive.

---

### 3.3 Dual-Board IoT Hardware Architecture (Arduino UNO + ESP32)
**Concept:** Splitting responsibilities between an **Arduino UNO** (deterministic 5V sensor/relay/OLED control) and an **ESP32** (Wi-Fi HTTP gateway) ensures reliable hardware operation even if Wi-Fi drops temporarily.

**How It Works & What We Implemented:**
- **Arduino UNO (`hardware/uno_controller/uno_controller.ino`):**
  - Samples Soil Moisture (`A0`, averaged over 8 reads; `> soilThreshold` = Dry) and DHT11 Temperature & Humidity (`D7`).
  - Drives an Active-LOW Pump Relay (`D8`), debounced physical push button (`D6` for instant manual override), non-blocking 80 ms alert buzzer (`D9`), and 128×64 I2C OLED (`SDA=A4`, `SCL=A5`, page-addressing mode compatible with both `0.96" SSD1306` and `1.3" SH1106`).
  - Emits CSV telemetry (`soilRaw,temp,hum,pump,mode`) every `1000 ms` over `SoftwareSerial` (`D2 RX`, `D3 TX` at `9600` baud) and executes `PUMP_ON`, `PUMP_OFF`, `AUTO`, `MANUAL`, and `THRESH:<250..1000>`.
- **ESP32 Gateway (`hardware/esp32_gateway/esp32_gateway.ino`):**
  - Reads UNO UART packets on `Serial2` (`GPIO16 RX2`, `GPIO17 TX2`), validates numeric fields strictly, posts JSON telemetry to `POST /api/device/telemetry`, and polls `GET /api/device/command?deviceId=irrigation-01` every `1000 ms` (forwarding commands 3× to UNO for reliability).
- **Backend Synchronization (`server/controllers/iotController.js`):**
  - Maintains a FIFO `commandQueue`, `pendingThresholdRaw`, and a 3-second `commandGraceUntil` window so pre-command UNO frames never cause UI toggle flicker.

---

### 3.4 Smart Field, 3D Multi-Plot Split View & Crop Agronomy Intelligence
**Concept:** Farmers often divide their total land across plots (e.g., one plot for Rice/Paddy and another for Tomato). Each plot requires its own acreage tracking, growth-stage timeline, water calculation, and side-by-side comparison.

**How It Works & What We Implemented:**
- **Farmer-Controlled Land Allocation (`pages/field.html`, `js/field.js`):**
  - Farmers can create 1 or more field plots (fixed to **Rice / Paddy** and **Tomato**), allocating acres from their total registered land with real-time remaining-acreage validation.
- **3D Two-Part Split-Screen View (`#field-dual-split-section`):**
  - When 1 field exists, the screen shows a single detailed view.
  - As soon as the farmer adds a **second field**, the screen automatically divides into **two side-by-side 3D elevated field panels** (**Plot 1** on the left, **Plot 2** on the right) featuring 3D isometric field/pump icons (`smart_field_3d.jpg`, `water_pump_3d.jpg`), live moisture progress bars, temperature, humidity, water usage, growth stage, and **independent Pump & Auto-Irrigation controls** on each half.
- **Planted-Date Crop Cycle Tracker & Permanent Lock:**
  - Selecting *When was it planted?* computes `Day X of Y`, completion percentage, and the active stage in the 6-stage **Crop Cycle Tracker**.
  - Once edited after creation, the planted date locks permanently to preserve agronomic integrity; to change it afterward, the farmer deletes the plot and creates a new one.
- **Paddy & Tomato Water/Temperature Intelligence:**
  - Computes stage-wise crop evapotranspiration ($ET_c = ET_o \times K_c$), recommended ponding/drip depth (mm), exact water volume in **Litres** and **m³** ($1\text{ mm/m}^2 = 1\text{ L}$), estimated pump runtime, **Safe Alternate Wetting & Drying (AWD)** mode for Paddy, **24-hour Rain Forecast** deferral checks, and **Excess Watering Safeguard Alerts** that warn the farmer and auto-stop the pump in AUTO/AI mode.

---

### 3.5 3D AI Crop Doctor, Persistent Scan History & Remedy Dialog
**Concept:** Early, accurate leaf diagnosis paired with both organic and chemical remedies empowers farmers to act immediately without unnecessary chemical overuse.

**How It Works & What We Implemented:**
- **3D Hero UI & 1-Tap Crop Selection (`pages/ai-doctor.html`, `js/ai-doctor.js`):**
  - Features 3D botanical microscope and leaf-scan icons (`ai_doctor_3d.jpg`, `leaf_scan_3d.jpg`), 1-tap crop chips (`Auto-Detect`, `Rice / Paddy`, `Tomato`, `Potato`, `Cotton`, `Wheat`), **Live Camera Scan**, and drag-and-drop image upload (`POST /api/ai/diagnose`).
- **How to Snap a Crop Photo & Level-Wise Growing Guide:**
  - A 4-step visual capture guide ensures clear, glare-free leaf photos.
  - A **Level-Wise Crop Growing Guide** reads the farmer's registered/edited crops and displays a 6-level cultivation roadmap from nursery/land prep to harvest.
- **Persistent Recent Leaf Scans & Prescription Dialog Box (`#scan-detail-modal`):**
  - Every completed scan is automatically saved with a compact thumbnail in `localStorage` (`agrimitra_recent_scans`, up to 30 scans).
  - Clicking any crop card in **Recent Leaf Scans** opens a dedicated dialog box displaying the **Disease Type**, **Natural Remedy (Organic)**, and **Chemical Remedy**.
- **Treatment-to-Market Redirect:**
  - Clicking **Find Required Fertilizer / Treatment** searches **AgriMarketplace** for the recommended input and highlights it directly; if the crop/treatment is outside the local catalog (e.g., Potato), it opens a targeted Google search fallback.

---

### 3.6 AgriMarketplace (Crop-Specific Inputs & E-Commerce)
**Concept:** Farmers need trustworthy seeds, fertilizers, bio-inputs, sprayers, and IoT equipment tailored to Rice/Paddy and Tomato, with simple search and ordering.

**How It Works & What We Implemented:**
- **Comprehensive Catalog (`pages/market.html`, `js/market.js`):**
  - Covers 7 horizontal scrollable categories (*Seeds & Saplings*, *Fertilizers & Nutrients*, *Pesticides & Crop Protection*, *Agricultural Equipment*, *Irrigation Products*, *Organic Farming Products*, *Farm Technology & IoT Devices*) with realistic product imagery.
  - Server-backed search (`#mkt-search-input`), multi-attribute filters (Max Price, Brand, Crop Suitability, Organic/Conventional, Verified Seller, In Stock), sorting, and up-to-3 product side-by-side comparison.
  - Persistent cart, wishlist, checkout (COD / UPI / Razorpay test mode), order tracking, and an AI Shopping Assistant.

---

### 3.7 Full-Screen AI Mandi Negotiator & Buyer Portal
**Concept:** Harvest selling should be transparent, fair, and paperless—connecting the farmer's real profile and crops directly to verified buyers with ML price guidance and official documentation.

**How It Works & What We Implemented:**
- **Full-Screen Seamless Integration (`pages/mandi.html`, `mandi nego/`):**
  - Renders edge-to-edge inside AgriMitra 360° and automatically inherits the logged-in farmer's **State**, **District**, and **Grown Crops** (no duplicate farmer login).
- **Dynamic Kg / Quintal Units:**
  - Selecting **Tomato** or **Potato** automatically switches quantities and pricing to **Kgs** and **₹/Kg** (converting transparently to quintals for ML/backend consistency), while grain/other crops use **Quintals** and **₹/Quintal**.
- **8-Step Mandi Workflow & Audio Alerts:**
  - Includes 5-photo GridFS lot upload, Python `joblib` ML Modal Price prediction, transport-adjusted Best Mandi Finder, live multi-buyer bargaining with **sound notifications** on counter-offers, best-deal recommendation, transport/payment tracking, and downloadable **Official PDF Deal Receipts** with buyer details and digital handwritten signature.
- **Dedicated Buyer Portal (`/buyer/login`, `mandi nego/frontend/buyer.html`):**
  - Supports buyer registration (pending Admin approval), multilingual switching, profile/password management, 5-photo lot inspection, live counter-offer desk, and a **customizable manual/auto Bill Designer & PDF Generator**.

---

### 3.8 Admin Governance Portal (`/admin`)
**Concept:** A multi-sided agritech marketplace requires centralized oversight to verify real farmers and buyers, manage e-commerce orders, and monitor Mandi transactions.

**How It Works & What We Implemented:**
- **Farmer & Buyer Approval & Account Control:**
  - Admin can **Approve**, **Activate**, **Deactivate**, or **Delete** farmers and buyers from the database.
  - Clicking any farmer's name opens their full profile modal, displaying all registered details and their **persisted profile picture** synced from MongoDB.
- **E-Commerce & Mandi Oversight:**
  - Live dashboard of all AgriMarketplace orders (with status updates), open farmer crop lots, buyer offers, and finalized Mandi deals.

---

## 4. Summary of What We Have Built

1. **End-to-End Hardware-to-Cloud IoT Pipeline:** Dual-board Arduino UNO + ESP32 firmware communicating over 9600-baud UART and Wi-Fi HTTP with real-telemetry gating, FIFO command queues, AI/AUTO/MANUAL modes, and clockwise pump animation.
2. **Real-Time Farm Performance Analytics:** Live `/api/iot/history` endpoint powering interactive SVG charts (`Today`, `7 days`, `30 days`) with automatic real-time updates.
3. **3D Smart Field & Dual-Plot Split Screen:** Automatic 2-column split screen when 2+ fields are added, 3D field/pump icons, locked planted-date crop cycle tracker, and Paddy/Tomato ETc water + temperature intelligence.
4. **3D AI Crop Doctor & Persistent Scan Prescriptions:** 39-class leaf scanner, 3D icons, 1-tap crop chips, Level-Wise Growing Guide, persistent scan history, and click-to-open **Disease Type + Natural & Chemical Remedy** dialog box.
5. **AgriMarketplace:** Rice & Tomato protection/fertilizer catalog, realistic product images, live search/filtering, disease-to-market redirect, cart, and order tracking.
6. **Full-Screen AI Mandi Negotiator & Buyer Portal:** Farmer profile auto-sync, Kg/Quintal switching, ML price prediction, live bargaining with audio alerts, official PDF receipts, and custom buyer bill designer.
7. **Admin Portal & Multilingual Voice System:** Complete farmer/buyer approval & deletion governance, synchronized **EN / TE / HI** translations, and voice command/narration support.

---

## 5. Future Scope

1. **Cloud MQTT/TLS & Multi-Zone LoRaWAN Valves:** Migrate ESP32 telemetry from LAN HTTP to cloud **MQTT over TLS** (e.g., AWS IoT Core / HiveMQ) so hardware operates over 4G hotspots anywhere, controlling multi-zone LoRaWAN solenoid valves independently per field plot.
2. **Live Weather API & Satellite NDVI Integration:** Connect hyperlocal IMD / OpenWeather APIs for automated 24-hour Rain Shield triggers and Sentinel-2 NDVI vegetation health overlays.
3. **Live eNAM / Agmarknet Feeds & UPI Escrow:** Integrate real-time government mandi price feeds and automated UPI / Razorpay Route escrow for instant farmer-buyer settlement.
4. **Offline-First PWA & Edge TensorFlow Lite:** Add Service Worker caching and on-device TFLite leaf classification for zero-connectivity rural fields.
5. **FPO Cooperative & Drone/Equipment Rental:** Expand the Admin Portal for Farmer Producer Organizations (FPOs) to track regional pest outbreak heatmaps and schedule shared drone spraying or tractor rentals.
