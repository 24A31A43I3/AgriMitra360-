# AgriMitra 360° — Presentation Guide (Slide-by-Slide PPT Content)

Use this file to build your PowerPoint / Google Slides presentation. Each section below maps directly to one slide with **Slide Title**, **Key Bullet Points**, **Visual / Diagram Suggestion**, and **Speaker Notes**.

---

## Slide 1: Title Slide
- **Title:** AgriMitra 360° — AI & IoT Smart Farming Ecosystem
- **Subtitle:** Empowering Farmers with Real-Time Soil Sensing, Automated Irrigation, AI Crop Disease Diagnosis, AgriMarketplace & Fair Mandi Negotiation
- **Tagline:** Multilingual (English • తెలుగు • हिंदी) | Voice-Enabled | Mobile-First
- **Visual:** App logo + hero screenshot of the Landing Page (`/`) and Home Dashboard (`/app`)
- **Speaker Notes:**
  > "AgriMitra 360° is an end-to-end smart agriculture platform designed for farmers—including low-literacy and regional-language users—combining IoT field automation, AI crop diagnostics, agricultural e-commerce, and fair mandi price negotiation in one unified mobile-ready app."

---

## Slide 2: Problem Statement
- **Title:** Challenges Faced by Farmers Today
- **Bullet Points:**
  - **Blind Irrigation & Water Waste:** Lack of real-time soil moisture and climate telemetry leads to over- or under-watering.
  - **Delayed Disease Detection:** Crop leaf diseases are often identified too late, causing avoidable yield loss.
  - **Unfair Mandi Pricing:** Farmers lack transparent market rate benchmarks and direct access to verified buyers.
  - **Fragmented & English-Only Tools:** Existing tools separate hardware, diagnostics, shopping, and selling, and exclude regional/illiterate farmers.
- **Visual:** 4-icon problem grid (Water Waste, Crop Loss, Middleman Pricing, Language Barrier)
- **Speaker Notes:**
  > "Farmers currently juggle disconnected tools that are mostly in English and text-heavy. AgriMitra 360° solves all four challenges in one accessible, voice-assisted platform."

---

## Slide 3: Proposed Solution — AgriMitra 360°
- **Title:** One Unified Smart Farming Platform
- **Bullet Points:**
  - **IoT Smart Field & Auto-Irrigation:** Live ESP32 + Arduino UNO soil/climate monitoring and remote/automatic pump control.
  - **AI Crop Doctor:** Camera & gallery leaf disease diagnosis powered by ResNet-18 / PyTorch + multilingual Agronomy Chatbot.
  - **AgriMarketplace:** 7 agricultural categories, verified sellers, product comparison, cart, wishlist, and order tracking.
  - **AI Mandi Negotiator:** Live APMC benchmarks, nearby buyer matching, multi-round bargaining, and transport booking.
  - **Inclusive Accessibility:** Full **EN / TE / HI** text translation + active voice narration (TTS) & voice commands.
- **Visual:** Hub-and-spoke diagram with AgriMitra 360° at the center connected to the 5 modules.

---

## Slide 4: System Architecture & Tech Stack
- **Title:** End-to-End Architecture & Technology Stack
- **Table / Columns for Slide:**
  - **Frontend:** Responsive SPA (`HTML5`, `Tailwind CSS`, `Vanilla JS`), Mobile Bottom Navigation, Modular Home Dashboard (`home/`)
  - **Backend:** `Node.js` + `Express.js` (`server/server.js`), REST APIs, `JWT` Auth, `Twilio Verify v2` SMS OTP
  - **Database:** `MongoDB Atlas` (`Mongoose` models for Users, Telemetry, Products, Cart, Wishlist, Orders, Mandi Deals)
  - **AI / ML:** `PyTorch` (`ResNet-18` / `kaggle_plant_model.pt`), `leaf_classifier.py`, AI Agronomy Chat & `/api/ai/tts`
  - **IoT Hardware:** `ESP32` Wi-Fi Gateway + `Arduino UNO` + Soil Moisture Sensor + `DHT11` + 5V Relay + `SSD1306` OLED

---

## Slide 5: Complete Application Workflow
- **Title:** Farmer Journey & End-to-End Workflow
- **Diagram (copy into slide or render from Mermaid):**

```mermaid
flowchart LR
    A["Landing Page (/)"] --> B["Phone OTP Login (Twilio)"]
    B --> C{"Returning Farmer?"}
    C -->|Yes| E["Home Dashboard"]
    C -->|No| D["Language & Crop Onboarding"]
    D --> E
    E --> F["Smart Field & IoT Pump"]
    E --> G["AI Crop Doctor"]
    E --> H["AgriMarketplace"]
    E --> I["AI Mandi Negotiator"]
```

- **Speaker Notes:**
  > "Returning farmers verify their mobile number once via Twilio OTP and land directly on their personalized dashboard without re-entering farm details. New farmers pick Telugu, Hindi, or English and complete a quick 1-time farm profile."

---

## Slide 6: IoT Hardware & Automation Flow
- **Title:** Smart Irrigation Hardware Integration (ESP32 + Arduino UNO)
- **Bullet Points:**
  - **Sensors on Arduino UNO:** Soil Moisture (`A0`), DHT11 Temp/Humidity (`Pin 7`), Push Button (`Pin 6`), Relay (`Pin 8`), Buzzer (`Pin 9`), OLED (`A4/A5`).
  - **ESP32 Wi-Fi Gateway:** Reads sensor packets over UART (`Pin 16/17`) and posts JSON telemetry every `2.5s` to `POST /api/device/telemetry`.
  - **Remote & Auto Control:** Polls `GET /api/device/command` every `1.5s` to trigger the water pump from the web/mobile UI or auto-threshold rules.
- **Visual:** Hardware wiring photo/diagram (`Arduino UNO` ↔ `ESP32` ↔ `Cloud Server` ↔ `Farmer Mobile App`).

---

## Slide 7: AI Crop Doctor & Voice Assistance
- **Title:** AI Disease Diagnosis & Farmer-Friendly Voice UX
- **Bullet Points:**
  - **Instant Leaf Scan:** Live mobile camera capture or gallery upload inside `#view-ai`.
  - **Deep Learning Backend:** ResNet-18 / PyTorch model classifies crop diseases and returns treatment steps.
  - **24/7 AI Agronomy Chat:** Contextual Q&A in English, Telugu, and Hindi.
  - **Built for Low-Literacy Farmers:** Every word translates cleanly across EN/TE/HI, paired with natural-paced voice narration (`/api/ai/tts`) and voice navigation commands.
- **Visual:** Screenshot of AI Crop Doctor scan result + Voice Narration pill.

---

## Slide 8: AgriMarketplace & AI Mandi Negotiator
- **Title:** From Farm Inputs to Fair Crop Sales
- **Two-Column Comparison:**
  - **AgriMarketplace (Buy Inputs):**
    - 7 categories (Seeds, Fertilizers, Pesticides, Equipment, Irrigation, Organic, Farm IoT)
    - Live search, multi-filters, 3-product comparison, verified sellers, persistent Cart/Wishlist, COD/UPI/Razorpay checkout & order tracking
  - **AI Mandi Negotiator (Sell Produce):**
    - Full-section farmer workspace (`#view-sell` / `/mandi-negotiator/`)
    - ML price prediction, nearby buyer matching, multi-round bargaining, best-deal scoring, transport scheduling & dedicated Buyer Portal (`/buyer/login`)
- **Visual:** Side-by-side mobile screenshots of AgriMarketplace and AI Mandi Negotiator.

---

## Slide 9: Mobile Compatibility & Live Demo Flow
- **Title:** Mobile-First Design & Live Demonstration Plan
- **Demo Checklist (Order to Present Live):**
  1. Open Landing Page (`http://localhost:5050/`) → click **Discover AgriMitra**.
  2. Enter registered phone number → verify OTP → show instant direct entry to **Home Dashboard**.
  3. Switch language (**EN → తెలుగు → हिंदी**) → demonstrate live text + natural voice narration.
  4. Toggle Pump / show live telemetry in **Home** & **Smart Field**.
  5. Scan a leaf image in **AI Crop Doctor** → show diagnosis & treatment.
  6. Browse/filter & compare products in **AgriMarketplace**.
  7. Open **Mandi** tab → create/negotiate a crop deal with a buyer.

---

## Slide 10: Impact & Future Scope
- **Title:** Social Impact & Future Enhancements
- **Bullet Points:**
  - **Impact:** Saves irrigation water, reduces crop loss via early disease detection, eliminates middleman price opacity, and empowers regional/illiterate farmers via voice.
  - **Future Scope:**
    - Solar-powered LoRaWAN / multi-node field mesh for large farms
    - Satellite NDVI crop stress overlays
    - Direct PM-KISAN / crop insurance & FPO integration
- **Thank You / Q&A Slide:** Team Name, Project Repository (`README.md`), Live Local URL (`http://localhost:5050`).
