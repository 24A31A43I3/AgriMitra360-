// =========================================================================
// AgriMitra 360° Smart Farm - Arduino UNO Sensor, OLED & Relay Controller
// =========================================================================

#include <DHT.h>
#include <Wire.h>
#include <SoftwareSerial.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// --- Pin Definitions ---
#define DHTPIN 7
#define DHTTYPE DHT11
#define SOIL A0
#define RELAY 8
#define SWITCH 6
#define BUZZER 9

// --- ESP32 UART Pins (SoftwareSerial on Pins 2 & 3 prevents USB Upload Conflicts) ---
// WIRING:
//   Arduino UNO Pin 2 (RX) <--- ESP32 Pin 17 (TX2)
//   Arduino UNO Pin 3 (TX) ---> 5V-to-3.3V level shifter ---> ESP32 Pin 16 (RX2)
//   Arduino UNO GND        <--> ESP32 GND (Common Ground REQUIRED)
//   OLED SDA -> UNO A4 | OLED SCL -> UNO A5 | OLED VCC -> 5V | OLED GND -> GND
#define SOFT_RX 2
#define SOFT_TX 3
SoftwareSerial espSerial(SOFT_RX, SOFT_TX);

// --- Relay Module Logic Configuration ---
// 1 = Active-LOW relay (LOW = Pump ON, HIGH = Pump OFF)
// 0 = Active-HIGH relay (HIGH = Pump ON, LOW = Pump OFF)
#define RELAY_ACTIVE_LOW 1

// --- OLED Display Settings (I2C 128x64: supports both 0.96" SSD1306 & 1.3" SH1106) ---
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
// Set 0 for 0.96" SSD1306, or 2 for 1.3" SH1106 (if left/right edges shift)
#define OLED_COL_OFFSET 2
// Keep I2C at 100 kHz during OLED transfers as well as afterward.
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET, 100000UL, 100000UL);
uint8_t oledAddr = 0;

DHT dht(DHTPIN, DHTTYPE);

// --- SOIL THRESHOLD (> soilThreshold = Dry Soil -> Pump ON in AUTO, <= soilThreshold = Wet) ---
int soilThreshold = 500;

bool pumpON = false;
bool lastPumpState = false;
bool oledConnected = false;
bool isAutoMode = true;

float lastValidTemp = 0.0;
float lastValidHum = 0.0;
bool hasValidDht = false;

unsigned long lastSensorTime = 0;
const unsigned long sensorInterval = 1000; // Read soil & send telemetry every 1s

unsigned long lastDhtTime = 0;
const unsigned long dhtInterval = 2000; // DHT11 minimum interval is 2s

unsigned long lastOledRetryTime = 0;
const unsigned long oledRetryInterval = 5000;

// Hardware Push Button Debounce (Pin 6) & Non-blocking Buzzer
bool lastBtnState = HIGH;
bool stableBtnState = HIGH;
unsigned long lastBtnDebounce = 0;
const unsigned long debounceInterval = 50;
bool buzzerActive = false;
unsigned long buzzerStart = 0;

// Compact non-blocking UART line buffers (saves SRAM for 1024-byte OLED buffer)
char espCmdBuf[16];
uint8_t espCmdIdx = 0;
char hwCmdBuf[16];
uint8_t hwCmdIdx = 0;
bool espCmdOverflow = false;
bool hwCmdOverflow = false;

void startBeep() {
  digitalWrite(BUZZER, HIGH);
  buzzerActive = true;
  buzzerStart = millis();
}

void updateBuzzer() {
  if (buzzerActive && (millis() - buzzerStart >= 80)) {
    digitalWrite(BUZZER, LOW);
    buzzerActive = false;
  }
}

void setRelay(bool on) {
  #if RELAY_ACTIVE_LOW
    digitalWrite(RELAY, on ? LOW : HIGH);
  #else
    digitalWrite(RELAY, on ? HIGH : LOW);
  #endif
}

bool i2cDeviceExists(uint8_t addr) {
  Wire.beginTransmission(addr);
  return (Wire.endTransmission() == 0);
}

bool oledSendCmd(uint8_t cmd) {
  Wire.beginTransmission(oledAddr);
  Wire.write((uint8_t)0x00);
  Wire.write(cmd);
  return (Wire.endTransmission() == 0);
}

void clearOledHardwareRam() {
  // Wipe all 8 pages x 132 columns so no stray noise lines remain on SSD1306 or SH1106
  for (uint8_t page = 0; page < 8; page++) {
    if (!oledSendCmd(0xB0 | page)) return;
    oledSendCmd(0x00);
    oledSendCmd(0x10);
    for (uint8_t col = 0; col < 132; col += 16) {
      uint8_t chunk = (132 - col) < 16 ? (132 - col) : 16;
      Wire.beginTransmission(oledAddr);
      Wire.write((uint8_t)0x40);
      for (uint8_t i = 0; i < chunk; i++) {
        Wire.write((uint8_t)0x00);
      }
      if (Wire.endTransmission() != 0) return;
    }
  }
}

// Page-mode flush works cleanly on BOTH SSD1306 (0.96") and SH1106 (1.3") without noise lines
void flushOLED() {
  uint8_t* buf = display.getBuffer();
  if (!buf || oledAddr == 0) return;

  for (uint8_t page = 0; page < 8; page++) {
    if (!oledSendCmd(0xB0 | page)) {
      oledConnected = false;
      Serial.println(F("[OLED] I2C disconnected during flush"));
      return;
    }
    oledSendCmd(0x00 | (OLED_COL_OFFSET & 0x0F));
    oledSendCmd(0x10 | (OLED_COL_OFFSET >> 4));

    const uint8_t* rowPtr = buf + (uint16_t)page * SCREEN_WIDTH;
    for (uint8_t col = 0; col < SCREEN_WIDTH; col += 16) {
      Wire.beginTransmission(oledAddr);
      Wire.write((uint8_t)0x40);
      for (uint8_t i = 0; i < 16; i++) {
        Wire.write(rowPtr[col + i]);
      }
      if (Wire.endTransmission() != 0) {
        oledConnected = false;
        Serial.println(F("[OLED] I2C write error during flush"));
        return;
      }
    }
  }
}

void scanI2CBus() {
  Serial.println(F("[I2C] Scanning SDA=A4 SCL=A5..."));
  uint8_t found = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.print(F("[I2C] Found device at 0x"));
      if (addr < 16) Serial.print('0');
      Serial.println(addr, HEX);
      found++;
    }
  }
  if (found == 0) {
    Serial.println(F("[I2C] No I2C devices found! Check OLED VCC/GND/SDA(A4)/SCL(A5)."));
  }
}

bool initOLED() {
  Wire.begin();
  #if defined(WIRE_HAS_TIMEOUT)
    // 25ms timeout prevents aborting I2C frames at 100kHz
    Wire.setWireTimeout(25000, true);
  #endif

  oledAddr = 0;
  if (i2cDeviceExists(0x3C)) {
    oledAddr = 0x3C;
  } else if (i2cDeviceExists(0x3D)) {
    oledAddr = 0x3D;
  }

  if (oledAddr == 0) {
    return false;
  }

  if (display.begin(SSD1306_SWITCHCAPVCC, oledAddr, true, false)) {
    Wire.setClock(100000); // Reliable 100kHz I2C speed for jumper wires
    oledSendCmd(0xAE);     // Display OFF during init
    oledSendCmd(0x20);     // Set Memory Addressing Mode (SSD1306)
    oledSendCmd(0x02);     // Page Addressing Mode (compatible with SH1106)
    oledSendCmd(0xA1);     // Segment remap
    oledSendCmd(0xC8);     // COM output scan direction
    oledSendCmd(0x81);     // Set Contrast
    oledSendCmd(0xCF);
    oledSendCmd(0xA4);     // Resume to RAM content display
    oledSendCmd(0xA6);     // Normal (non-inverted) display
    clearOledHardwareRam();
    oledSendCmd(0xAF);     // Display ON
    display.cp437(true);
    return true;
  }
  Serial.println(F("[OLED] display.begin() failed (check free SRAM / wiring)"));
  return false;
}

void handleCommand(char* cmd) {
  for (uint8_t i = 0; cmd[i] != '\0'; i++) {
    if (cmd[i] >= 'a' && cmd[i] <= 'z') {
      cmd[i] = cmd[i] - 'a' + 'A';
    }
  }

  if (strstr(cmd, "PUMP_ON") != NULL) {
    isAutoMode = false;
    pumpON = true;
    setRelay(true);
  } else if (strstr(cmd, "PUMP_OFF") != NULL) {
    isAutoMode = false;
    pumpON = false;
    setRelay(false);
  } else if (strstr(cmd, "AUTO") != NULL) {
    isAutoMode = true;
  } else if (strstr(cmd, "MANUAL") != NULL) {
    isAutoMode = false;
  } else {
    char* threshPtr = strstr(cmd, "THRESH:");
    if (threshPtr != NULL) {
      int nextThresh = atoi(threshPtr + 7);
      if (nextThresh >= 250 && nextThresh <= 1000) {
        soilThreshold = nextThresh;
      }
    }
  }
}

void pollStream(Stream& port, char* buf, uint8_t& idx, uint8_t maxLen, bool& overflow) {
  while (port.available() > 0) {
    char c = (char)port.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (!overflow && idx > 0) {
        buf[idx] = '\0';
        handleCommand(buf);
      }
      idx = 0;
      overflow = false;
    } else if (!overflow) {
      if (idx < maxLen - 1) {
        buf[idx++] = c;
      } else {
        idx = 0;
        overflow = true; // Discard rest of overlong line until newline
      }
    }
  }
}

int readSoilAverage() {
  long sum = 0;
  for (uint8_t i = 0; i < 8; i++) {
    sum += analogRead(SOIL);
    delay(2);
  }
  return (int)(sum / 8);
}

void renderOLED(int soil, const __FlashStringHelper* statusText) {
  if (!oledConnected) return;

  int moisturePct = map(constrain(soil, 250, 1023), 1023, 250, 0, 100);

  display.clearDisplay();

  // Top Header Bar
  display.fillRect(0, 0, 124, 12, SSD1306_WHITE);
  display.setTextSize(1);
  display.setTextColor(SSD1306_BLACK);
  display.setCursor(3, 2);
  display.print(F("AGRIMITRA 360"));
  display.setCursor(86, 2);
  display.print(isAutoMode ? F("[AUTO]") : F("[MAN]"));

  // Soil Moisture % (Big) + Raw & DRY/WET on right
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(2, 16);
  display.print(moisturePct);
  display.print(F("%"));

  display.setTextSize(1);
  display.setCursor(62, 16);
  display.print(F("Soil: "));
  display.print(statusText);
  display.setCursor(62, 26);
  display.print(F("Raw : "));
  display.print(soil);

  // Pump Status Pill
  if (pumpON) {
    display.fillRoundRect(2, 36, 120, 13, 3, SSD1306_WHITE);
    display.setTextColor(SSD1306_BLACK);
  } else {
    display.drawRoundRect(2, 36, 120, 13, 3, SSD1306_WHITE);
    display.setTextColor(SSD1306_WHITE);
  }
  display.setCursor(16, 39);
  display.print(pumpON ? F("PUMP: ON (ACTIVE)") : F("PUMP: OFF (IDLE)"));

  // Bottom Environment Bar (Temp & Humidity)
  display.setTextColor(SSD1306_WHITE);
  display.drawFastHLine(0, 52, 124, SSD1306_WHITE);
  display.setCursor(2, 55);
  if (hasValidDht) {
    display.print(F("Temp:"));
    display.print((int)round(lastValidTemp));
    display.print(F("C  Hum:"));
    display.print((int)round(lastValidHum));
    display.print(F("%"));
  } else {
    display.print(F("T:--C  H:--% (DHT?)"));
  }

  flushOLED();
}

void sendCsvTelemetry(Stream& port, int soil, int tempOut, int humOut, const char* pumpStr, const char* modeStr) {
  port.print(soil);
  port.print(',');
  port.print(tempOut);
  port.print(',');
  port.print(humOut);
  port.print(',');
  port.print(pumpStr);
  port.print(',');
  port.println(modeStr);
}

void setup() {
  delay(300); // Allow OLED & sensor 5V rail to stabilize

  Serial.begin(9600);
  Serial.println(F("\n=== AGRIMITRA 360 UNO BOOT (9600 baud) ==="));
  pinMode(SOFT_RX, INPUT_PULLUP);
  espSerial.begin(9600);

  pinMode(RELAY, OUTPUT);
  setRelay(false);

  pinMode(SWITCH, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, LOW);

  dht.begin();
  Wire.begin();
  scanI2CBus();

  oledConnected = initOLED();
  if (oledConnected) {
    Serial.print(F("[OLED] Ready at 0x"));
    Serial.println(oledAddr, HEX);
    display.clearDisplay();
    display.drawRoundRect(0, 0, 124, 64, 4, SSD1306_WHITE);
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(16, 16);
    display.println(F("AGRIMITRA 360"));
    display.setCursor(16, 30);
    display.println(F("Smart Farm UNO"));
    display.setCursor(16, 44);
    display.println(F("Display Ready!"));
    flushOLED();
    delay(500);
  } else {
    Serial.println(F("[OLED] Not found at 0x3C/0x3D (Check SDA=A4 SCL=A5 VCC=5V GND)"));
  }
}

void loop() {
  unsigned long now = millis();
  updateBuzzer();

  // 1. Physical Push Button Debounce & Toggle (Pin 6)
  bool btnVal = digitalRead(SWITCH);
  if (btnVal != lastBtnState) {
    lastBtnDebounce = now;
    lastBtnState = btnVal;
  }
  if ((now - lastBtnDebounce >= debounceInterval) && (btnVal != stableBtnState)) {
    stableBtnState = btnVal;
    if (stableBtnState == LOW) {
      isAutoMode = false;
      pumpON = !pumpON;
      setRelay(pumpON);
      lastPumpState = pumpON;
      startBeep();
    }
  }

  // 2. Listen for Website / ESP32 Commands on both UART ports
  pollStream(espSerial, espCmdBuf, espCmdIdx, sizeof(espCmdBuf), espCmdOverflow);
  pollStream(Serial, hwCmdBuf, hwCmdIdx, sizeof(hwCmdBuf), hwCmdOverflow);

  // 3. Read Real DHT11 Temperature & Humidity every 2000ms
  if (now - lastDhtTime >= dhtInterval) {
    lastDhtTime = now;
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    // Update cached pair only when both readings are valid (DHT11 range: 0..50 C)
    if (!isnan(t) && !isnan(h) && t >= 0.0 && t <= 50.0 && h >= 0.0 && h <= 100.0) {
      lastValidTemp = t;
      lastValidHum = h;
      hasValidDht = true;
    }
  }

  // 4. Every 1000ms: Read Soil, Run AUTO/MAN Logic, Update OLED, Send CSV to ESP32
  if (now - lastSensorTime >= sensorInterval) {
    lastSensorTime = now;

    int soil = readSoilAverage();

    const __FlashStringHelper* statusText;
    if (isAutoMode) {
      if (soil > soilThreshold) {
        pumpON = true;
        statusText = F("DRY");
      } else {
        pumpON = false;
        statusText = F("WET");
      }
      setRelay(pumpON);
    } else {
      statusText = F("MAN");
      setRelay(pumpON);
    }

    if (pumpON != lastPumpState) {
      startBeep();
      lastPumpState = pumpON;
    }

    if (!oledConnected && (now - lastOledRetryTime >= oledRetryInterval)) {
      lastOledRetryTime = now;
      oledConnected = initOLED();
      if (oledConnected) {
        Serial.print(F("[OLED] Connected at 0x"));
        Serial.println(oledAddr, HEX);
      } else {
        Serial.println(F("[OLED] Retry: not found at 0x3C/0x3D"));
      }
    }

    renderOLED(soil, statusText);

    // Check UART again right after OLED refresh so commands aren't missed
    pollStream(espSerial, espCmdBuf, espCmdIdx, sizeof(espCmdBuf), espCmdOverflow);
    pollStream(Serial, hwCmdBuf, hwCmdIdx, sizeof(hwCmdBuf), hwCmdOverflow);

    int tempOut = hasValidDht ? (int)round(lastValidTemp) : 0;
    int humOut  = hasValidDht ? (int)round(lastValidHum)  : 0;
    int moisturePct = map(constrain(soil, 250, 1023), 1023, 250, 0, 100);
    const char* pumpStr = pumpON ? "ON" : "OFF";
    const char* modeStr = isAutoMode ? "AUTO" : "MANUAL";

    // Human-readable Serial Monitor summary + CSV over both ports
    Serial.print(F("[UNO] Soil="));
    Serial.print(moisturePct);
    Serial.print(F("% (Raw:"));
    Serial.print(soil);
    Serial.print(F(" Thresh:"));
    Serial.print(soilThreshold);
    Serial.print(F(") | T="));
    if (hasValidDht) Serial.print(tempOut); else Serial.print(F("--"));
    Serial.print(F("C H="));
    if (hasValidDht) Serial.print(humOut); else Serial.print(F("--"));
    Serial.print(F("% | Pump="));
    Serial.print(pumpStr);
    Serial.print(F(" | Mode="));
    Serial.print(modeStr);
    Serial.print(F(" | OLED="));
    Serial.println(oledConnected ? F("OK") : F("NO"));

    sendCsvTelemetry(Serial, soil, tempOut, humOut, pumpStr, modeStr);
    sendCsvTelemetry(espSerial, soil, tempOut, humOut, pumpStr, modeStr);
  }
}
