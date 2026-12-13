// =========================================================================
// AgriMitra 360° Smart Farm - ESP32 IoT Gateway Firmware
// =========================================================================

#include <WiFi.h>
#include <HTTPClient.h>

// --- 1. Wi-Fi Configuration ---
// (Ensure your Wi-Fi SSID has no accidental spaces)
const char* ssid = "Kruthika";
const char* password = "1234567890";

// --- 2. Backend Server URL (Your computer's active IP on the network) ---
const String backendUrl = "http://10.97.254.157:5000/api/device";
const String deviceId = "irrigation-01";

// --- 3. Hardware UART Pins to Arduino UNO ---
// MANDATORY WIRING:
//   ESP32 Pin 16 (RX2) ---> Arduino UNO Pin 1 (TX)
//   ESP32 Pin 17 (TX2) ---> Arduino UNO Pin 0 (RX)
//   ESP32 GND          ---> Arduino UNO GND  (COMMON GROUND IS REQUIRED!)
#define RXD2 16  // ESP32 RX2 connected to Arduino UNO Pin 1 (TX)
#define TXD2 17  // ESP32 TX2 connected to Arduino UNO Pin 0 (RX)

// --- 4. Timers ---
unsigned long lastPollTime = 0;
const unsigned long pollInterval = 1500; // Poll website commands every 1.5s

unsigned long lastTelemetryTime = 0;
const unsigned long telemetryInterval = 2500; // Periodic heartbeat every 2.5s

unsigned long lastReconnectAttempt = 0;
const unsigned long reconnectInterval = 15000; // Retry Wi-Fi reconnect every 15s if dropped

// --- 5. Cached Sensor & System State ---
int currentSoilRaw = 480;
int currentSoilPct = 40;
float currentTemp = 29.0;
float currentHum = 65.0;
String currentPump = "OFF";
String currentMode = "AUTO";

// Track if valid sensor data was received from UNO
bool hasReceivedUnoData = false;

// =========================================================================
// Functions: Send Telemetry to AgriMitra Cloud / Backend
// =========================================================================
void sendTelemetryToBackend() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("⚠ [Backend Skipped] Wi-Fi not connected.");
    return;
  }

  HTTPClient http;
  http.begin(backendUrl + "/telemetry");
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(3000);

  String jsonPayload = "{\"deviceId\":\"" + deviceId + "\",\"system\":\"ON\"" +
                       ",\"soilRaw\":" + String(currentSoilRaw) +
                       ",\"soilPercent\":" + String(currentSoilPct) +
                       ",\"temperature\":" + String(currentTemp, 1) +
                       ",\"humidity\":" + String(currentHum, 1) +
                       ",\"pump\":\"" + currentPump + "\"" +
                       ",\"mode\":\"" + currentMode + "\"}";

  int httpCode = http.POST(jsonPayload);
  if (httpCode == 200 || httpCode == 201) {
    Serial.printf("✔ [Backend Telemetry Sent] Moisture: %d%% (Raw: %d) | Temp: %.1f°C | Hum: %.1f%% | Pump: %s | Mode: %s\n",
                  currentSoilPct, currentSoilRaw, currentTemp, currentHum, currentPump.c_str(), currentMode.c_str());
  } else {
    Serial.printf("✖ [HTTP Post Error] Code: %d (%s) -> URL: %s/telemetry\n",
                  httpCode, http.errorToString(httpCode).c_str(), backendUrl.c_str());
  }
  http.end();
}

// =========================================================================
// Functions: Poll Website for Farmer Remote Commands
// =========================================================================
void pollCommandsFromBackend() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(backendUrl + "/command?deviceId=" + deviceId);
  http.setTimeout(2500);

  int httpCode = http.GET();
  if (httpCode == 200) {
    String payload = http.getString();

    // 1. Remote Pump ON command
    if (payload.indexOf("\"command\":\"PUMP_ON\"") >= 0) {
      Serial.println("\n⚡ >>> [WEBSITE TRIGGER] Turn PUMP ON! Forwarding to Arduino UNO via UART Pin 17...");
      Serial2.println("PUMP_ON");
      delay(30);
      Serial2.println("PUMP_ON"); // Send twice for guaranteed UART delivery
      currentPump = "ON";
      currentMode = "MANUAL";
      sendTelemetryToBackend();
    }
    // 2. Remote Pump OFF command
    else if (payload.indexOf("\"command\":\"PUMP_OFF\"") >= 0) {
      Serial.println("\n🛑 >>> [WEBSITE TRIGGER] Turn PUMP OFF! Forwarding to Arduino UNO via UART Pin 17...");
      Serial2.println("PUMP_OFF");
      delay(30);
      Serial2.println("PUMP_OFF"); // Send twice for guaranteed UART delivery
      currentPump = "OFF";
      currentMode = "MANUAL";
      sendTelemetryToBackend();
    }
    // 3. AUTO Mode command
    else if (payload.indexOf("\"command\":\"AUTO\"") >= 0) {
      Serial.println("\n🤖 >>> [WEBSITE TRIGGER] Switch to AUTO Mode! Forwarding to Arduino UNO via UART Pin 17...");
      Serial2.println("AUTO");
      delay(30);
      Serial2.println("AUTO"); // Send twice for guaranteed UART delivery
      currentMode = "AUTO";
      sendTelemetryToBackend();
    }
  }
  http.end();
}

// =========================================================================
// Arduino Setup
// =========================================================================
void setup() {
  Serial.begin(115200);
  
  // Hardware Serial 2 (Pin 16 RX2, Pin 17 TX2) to Arduino UNO (Pin 1 TX, Pin 0 RX)
  Serial2.begin(9600, SERIAL_8N1, RXD2, TXD2);
  Serial2.setTimeout(50); // Set non-blocking timeout for readStringUntil

  delay(400);
  Serial.println("\n=======================================================");
  Serial.println("  AGRIMITRA 360° - ESP32 IOT GATEWAY BOOTING");
  Serial.println("=======================================================");
  Serial.printf("Connecting to Wi-Fi SSID: '%s'\n", ssid);

  WiFi.persistent(true);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid, password);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 25) {
    delay(400);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✔ Wi-Fi Connected Successfully!");
    Serial.print("📡 ESP32 IP Address: ");
    Serial.println(WiFi.localIP());
    Serial.print("🎯 Target Backend URL: ");
    Serial.println(backendUrl);
  } else {
    Serial.println("\n⚠ Wi-Fi initial connection timeout. Reconnecting in background...");
  }
  Serial.println("=======================================================\n");
}

// =========================================================================
// Arduino Main Loop
// =========================================================================
void loop() {
  // 1. Maintain Wi-Fi Connection (Non-disruptive background retry every 15s)
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastReconnectAttempt > reconnectInterval) {
      lastReconnectAttempt = millis();
      Serial.println("🔄 Wi-Fi disconnected. Re-initiating connection...");
      WiFi.begin(ssid, password);
    }
  }

  // 2. Read live UART Telemetry from Arduino UNO (Pin 16)
  // Flush buffer to always process the LATEST available telemetry string
  String latestData = "";
  while (Serial2.available() > 0) {
    String line = Serial2.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) {
      latestData = line;
    }
  }

  if (latestData.length() > 0) {
    Serial.println("📥 [UART Received from UNO]: " + latestData);

    // Parse CSV: soilRaw,temp,hum,pump,mode
    int comma1 = latestData.indexOf(',');
    int comma2 = latestData.indexOf(',', comma1 + 1);
    int comma3 = latestData.indexOf(',', comma2 + 1);

    if (comma1 > 0 && comma2 > 0 && comma3 > 0) {
      String soilRawStr = latestData.substring(0, comma1);
      String tempStr    = latestData.substring(comma1 + 1, comma2);
      String humStr     = latestData.substring(comma2 + 1, comma3);
      
      int comma4 = latestData.indexOf(',', comma3 + 1);
      String pumpStr = "";
      String modeStr = "";
      if (comma4 > 0) {
        pumpStr = latestData.substring(comma3 + 1, comma4);
        modeStr = latestData.substring(comma4 + 1);
      } else {
        pumpStr = latestData.substring(comma3 + 1);
      }

      int rawVal = soilRawStr.toInt();
      if (rawVal > 0) {
        currentSoilRaw = rawVal;
        // Map Analog 1023 (dry) -> 250 (wet) to 0% -> 100%
        currentSoilPct = map(currentSoilRaw, 1023, 250, 0, 100);
        currentSoilPct = constrain(currentSoilPct, 0, 100);
      }

      float tVal = tempStr.toFloat();
      if (tVal > 0) currentTemp = tVal;

      float hVal = humStr.toFloat();
      if (hVal > 0) currentHum = hVal;

      if (pumpStr.length() > 0) currentPump = pumpStr;
      if (modeStr.length() > 0) currentMode = modeStr;

      hasReceivedUnoData = true;

      // Post to website backend immediately on fresh reading from UNO
      sendTelemetryToBackend();
      lastTelemetryTime = millis();
    }
  }

  // 3. Periodic Telemetry Heartbeat (every 2.5s) to keep dashboard live
  if (millis() - lastTelemetryTime >= telemetryInterval) {
    lastTelemetryTime = millis();
    sendTelemetryToBackend();
  }

  // 4. Poll Website for Remote Pump Control Commands (every 1.5s)
  if (millis() - lastPollTime >= pollInterval) {
    lastPollTime = millis();
    pollCommandsFromBackend();
  }
}

