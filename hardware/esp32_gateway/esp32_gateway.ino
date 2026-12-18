// =========================================================================
// AgriMitra 360° Smart Farm - ESP32 IoT Gateway Firmware
// =========================================================================

#include <HTTPClient.h>
#include <WiFi.h>

// --- 1. Wi-Fi Configuration ---
const char *ssid = "Airtel_AARIDBGE00001186";
const char *password = "MSFjJRXt";

// --- 2. Backend Server URL (Your computer's active IP on the network) ---
const String backendUrl = "http://192.168.1.130:5000/api/device";
const String deviceId = "irrigation-01";

// --- 3. Hardware UART Pins to Arduino UNO ---
// WIRING (matches uno.ino SoftwareSerial Pins 2 & 3):
//   ESP32 Pin 16 (RX2) <--- Arduino UNO Pin 3 (TX)  [or Pin 1 TX]
//   ESP32 Pin 17 (TX2) ---> Arduino UNO Pin 2 (RX)  [or Pin 0 RX]
//   ESP32 GND          <--> Arduino UNO GND         (COMMON GROUND REQUIRED)
#define RXD2 16
#define TXD2 17

// --- 4. Timers ---
unsigned long lastPollTime = 0;
const unsigned long pollInterval = 1000; // Poll backend commands every 1s for real-time control

unsigned long lastTelemetryTime = 0;
const unsigned long telemetryInterval = 2500;

unsigned long lastReconnectAttempt = 0;
const unsigned long reconnectInterval = 15000;

// --- 5. Cached Sensor & System State ---
int currentSoilRaw = 0;
int currentSoilPct = 0;
float currentTemp = 0.0;
float currentHum = 0.0;
String currentPump = "OFF";
String currentMode = "AUTO";

bool hasReceivedUnoData = false;
unsigned long lastUnoPacketTime = 0;

// Non-blocking UART line buffer
char uartBuf[64];
uint8_t uartIdx = 0;

void sendTelemetryToBackend() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("⚠ [Backend Skipped] Wi-Fi not connected.");
    return;
  }

  bool unoLive = hasReceivedUnoData && (millis() - lastUnoPacketTime < 15000);

  HTTPClient http;
  http.begin(backendUrl + "/telemetry");
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(3000);

  String jsonPayload =
      "{\"deviceId\":\"" + deviceId + "\",\"system\":\"ON\"" +
      ",\"unoConnected\":" + String(unoLive ? "true" : "false") +
      ",\"soilRaw\":" + String(currentSoilRaw) +
      ",\"soilPercent\":" + String(currentSoilPct) +
      ",\"temperature\":" + String(currentTemp, 1) +
      ",\"humidity\":" + String(currentHum, 1) +
      ",\"pump\":\"" + currentPump + "\"" +
      ",\"mode\":\"" + currentMode + "\"}";

  int httpCode = http.POST(jsonPayload);
  if (httpCode == 200 || httpCode == 201) {
    if (unoLive) {
      Serial.printf("✔ [Real Sensor -> Backend] Moisture: %d%% (Raw: %d) | Temp: %.1f°C | Hum: %.1f%% | Pump: %s | Mode: %s\n",
                    currentSoilPct, currentSoilRaw, currentTemp, currentHum,
                    currentPump.c_str(), currentMode.c_str());
    } else {
      Serial.println("⏳ [Heartbeat Sent] ESP32 Online, waiting for UNO UART on GPIO16/17 + GND...");
    }
  } else {
    Serial.printf("✖ [HTTP Post Error] Code: %d (%s) -> URL: %s/telemetry\n",
                  httpCode, http.errorToString(httpCode).c_str(), backendUrl.c_str());
  }
  http.end();
}

void dispatchCommandToUno(const char *cmd) {
  for (int i = 0; i < 3; i++) {
    Serial2.println(cmd);
    delay(60);
  }
}

void pollCommandsFromBackend() {
  if (WiFi.status() != WL_CONNECTED)
    return;

  HTTPClient http;
  http.begin(backendUrl + "/command?deviceId=" + deviceId);
  http.setTimeout(2500);

  int httpCode = http.GET();
  if (httpCode == 200) {
    String payload = http.getString();
    bool stateChanged = false;

    // Optional threshold update from website / AI mode (e.g. "thresholdRaw":650)
    int threshKeyIdx = payload.indexOf("\"thresholdRaw\":");
    if (threshKeyIdx >= 0) {
      int valStart = threshKeyIdx + 15;
      int valEnd = valStart;
      while (valEnd < (int)payload.length() && (isDigit(payload[valEnd]) || payload[valEnd] == ' ')) {
        valEnd++;
      }
      int rawThresh = payload.substring(valStart, valEnd).toInt();
      if (rawThresh >= 250 && rawThresh <= 1000) {
        String threshCmd = "THRESH:" + String(rawThresh);
        Serial.println("🎯 >>> [THRESHOLD SYNC] " + threshCmd + " -> UNO");
        dispatchCommandToUno(threshCmd.c_str());
      }
    }

    if (payload.indexOf("\"command\":\"PUMP_ON\"") >= 0) {
      Serial.println("\n⚡ >>> [WEBSITE TRIGGER] Turn PUMP ON -> UNO");
      dispatchCommandToUno("PUMP_ON");
      currentPump = "ON";
      currentMode = "MANUAL";
      stateChanged = true;
    } else if (payload.indexOf("\"command\":\"PUMP_OFF\"") >= 0) {
      Serial.println("\n🛑 >>> [WEBSITE TRIGGER] Turn PUMP OFF -> UNO");
      dispatchCommandToUno("PUMP_OFF");
      currentPump = "OFF";
      currentMode = "MANUAL";
      stateChanged = true;
    } else if (payload.indexOf("\"command\":\"AUTO\"") >= 0) {
      Serial.println("\n🤖 >>> [WEBSITE TRIGGER] Switch to AUTO -> UNO");
      dispatchCommandToUno("AUTO");
      currentMode = "AUTO";
      stateChanged = true;
    } else if (payload.indexOf("\"command\":\"MANUAL\"") >= 0) {
      Serial.println("\n🖐 >>> [WEBSITE TRIGGER] Switch to MANUAL -> UNO");
      dispatchCommandToUno("MANUAL");
      currentMode = "MANUAL";
      stateChanged = true;
    } else if (payload.indexOf("\"command\":\"THRESH:") >= 0) {
      int cIdx = payload.indexOf("\"command\":\"THRESH:") + 11;
      int endIdx = payload.indexOf("\"", cIdx);
      if (endIdx > cIdx) {
        String threshCmd = payload.substring(cIdx, endIdx);
        Serial.println("\n🎯 >>> [WEBSITE THRESHOLD] " + threshCmd + " -> UNO");
        dispatchCommandToUno(threshCmd.c_str());
      }
    }

    if (stateChanged) {
      sendTelemetryToBackend();
    }
  }
  http.end();
}

bool parseUnoCsvLine(const String &line) {
  int comma1 = line.indexOf(',');
  int comma2 = line.indexOf(',', comma1 + 1);
  int comma3 = line.indexOf(',', comma2 + 1);
  if (comma1 <= 0 || comma2 <= comma1 || comma3 <= comma2) {
    return false;
  }

  String soilRawStr = line.substring(0, comma1);
  String tempStr = line.substring(comma1 + 1, comma2);
  String humStr = line.substring(comma2 + 1, comma3);

  int comma4 = line.indexOf(',', comma3 + 1);
  String pumpStr = "";
  String modeStr = "";
  if (comma4 > comma3) {
    pumpStr = line.substring(comma3 + 1, comma4);
    modeStr = line.substring(comma4 + 1);
  } else {
    pumpStr = line.substring(comma3 + 1);
  }

  soilRawStr.trim();
  if (soilRawStr.length() == 0) {
    return false;
  }
  for (uint16_t i = 0; i < soilRawStr.length(); i++) {
    if (!isDigit(soilRawStr[i])) {
      return false;
    }
  }
  int rawVal = soilRawStr.toInt();
  if (rawVal < 0 || rawVal > 1023) {
    return false;
  }

  currentSoilRaw = rawVal;
  currentSoilPct = map(constrain(currentSoilRaw, 250, 1023), 1023, 250, 0, 100);
  currentSoilPct = constrain(currentSoilPct, 0, 100);

  float tVal = tempStr.toFloat();
  if (tVal > 0 && tVal < 80) currentTemp = tVal;
  else if (tVal == 0) currentTemp = 0.0;

  float hVal = humStr.toFloat();
  if (hVal > 0 && hVal <= 100) currentHum = hVal;
  else if (hVal == 0) currentHum = 0.0;

  pumpStr.trim();
  modeStr.trim();
  if (pumpStr == "ON" || pumpStr == "OFF") currentPump = pumpStr;
  if (modeStr == "AUTO" || modeStr == "MANUAL") currentMode = modeStr;

  hasReceivedUnoData = true;
  lastUnoPacketTime = millis();
  return true;
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, RXD2, TXD2);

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

void loop() {
  // 1. Maintain Wi-Fi Connection
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastReconnectAttempt > reconnectInterval) {
      lastReconnectAttempt = millis();
      Serial.println("🔄 Wi-Fi disconnected. Re-initiating connection...");
      WiFi.begin(ssid, password);
    }
  }

  // 2. Non-blocking UART Reader from Arduino UNO (GPIO 16 RX2)
  String latestValidLine = "";
  while (Serial2.available() > 0) {
    char c = (char)Serial2.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (uartIdx > 0) {
        uartBuf[uartIdx] = '\0';
        String candidate = String(uartBuf);
        candidate.trim();
        if (candidate.length() > 0) {
          latestValidLine = candidate;
        }
        uartIdx = 0;
      }
    } else if (uartIdx < sizeof(uartBuf) - 1) {
      uartBuf[uartIdx++] = c;
    } else {
      uartIdx = 0;
    }
  }

  if (latestValidLine.length() > 0) {
    Serial.println("📥 [UART from UNO]: " + latestValidLine);
    if (parseUnoCsvLine(latestValidLine)) {
      sendTelemetryToBackend();
      lastTelemetryTime = millis();
    }
  }

  // 3. Periodic Telemetry Heartbeat (every 2.5s)
  if (millis() - lastTelemetryTime >= telemetryInterval) {
    lastTelemetryTime = millis();
    sendTelemetryToBackend();
  }

  // 4. Poll Website for Remote Pump Control Commands (every 1s)
  if (millis() - lastPollTime >= pollInterval) {
    lastPollTime = millis();
    pollCommandsFromBackend();
  }
}
