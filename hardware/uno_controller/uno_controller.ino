// =========================================================================
// AgriMitra 360° Smart Farm - Arduino UNO Sensor & Relay Controller
// =========================================================================

#include <DHT.h>
#include <Wire.h>
#include <SoftwareSerial.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// --in Definitions ---
#define DHTPIN 7
#define DHTTYPE DHT11
#define SOIL A0
#define RELAY 8
#define SWITCH 6
#define BUZZER 9

// --- ESP32 UART Pins (SoftwareSerial on Pins 2 & 3 prevents USB Upload Conflicts) ---
// RECOMMENDED WIRING TO AVOID "programmer is not responding" UPLOAD ERRORS:
//   Arduino UNO Pin 2 (RX) <--- ESP32 Pin 17 (TX2)
//   Arduino UNO Pin 3 (TX) ---> ESP32 Pin 16 (RX2)
//   Arduino UNO GND        <---> ESP32 GND (Common Ground)
// (Note: If using Pin 0 & Pin 1, unplug Pin 0 RX wire while uploading code in Arduino IDE)
#define SOFT_RX 2
#define SOFT_TX 3
SoftwareSerial espSerial(SOFT_RX, SOFT_TX);

// --- Relay Module Logic Configuration ---
// Set to 1 for Active-LOW relay modules (LOW = Relay ON/Motor ON, HIGH = Relay OFF/Motor OFF)
// Set to 0 for Active-HIGH relay modules (HIGH = Relay ON/Motor ON, LOW = Relay OFF/Motor OFF)
#define RELAY_ACTIVE_LOW 1

// --- OLED Display Settings ---
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1 
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

DHT dht(DHTPIN, DHTTYPE);

// --- SOIL THRESHOLD (Calibrated: > 500 = Dry Soil, <= 500 = Wet Soil) ---
const int THRESHOLD = 500; 

bool pumpON = false;
bool lastPumpState = false;
bool oledConnected = false;
String currentMode = "AUTO";

unsigned long lastSensorTime = 0;
const unsigned long sensorInterval = 1000; // Send telemetry every 1 second

// Hardware Push Button Debounce (Pin 6)
bool lastBtnState = HIGH;
unsigned long lastBtnDebounce = 0;

// Helper: Apply correct logic level to relay
void setRelay(bool on) {
  #if RELAY_ACTIVE_LOW
    digitalWrite(RELAY, on ? LOW : HIGH);
  #else
    digitalWrite(RELAY, on ? HIGH : LOW);
  #endif
}

// Helper: Initialize OLED with automatic I2C address fallback (0x3C or 0x3D)
bool initOLED() {
  Wire.begin();
  #if defined(TWCR) || defined(WIRE_HAS_TIMEOUT)
    Wire.setWireTimeout(3000, true); // Prevent I2C bus hang on AVR
  #endif

  // Try standard address 0x3C first
  if (display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    return true;
  }
  // Try alternate address 0x3D
  if (display.begin(SSD1306_SWITCHCAPVCC, 0x3D)) {
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(9600); 
  Serial.setTimeout(50); // Fast non-blocking UART command reading

  pinMode(SOFT_RX, INPUT_PULLUP); // Enable pullup to prevent floating noise interrupts
  espSerial.begin(9600);
  espSerial.setTimeout(50);

  pinMode(RELAY, OUTPUT);
  setRelay(false); // Force Relay OFF at boot (Red Signal LED OFF)
  
  pinMode(SWITCH, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, LOW); 

  dht.begin();
  
  // Try initializing OLED display with auto I2C address scanner
  oledConnected = initOLED();

  if (oledConnected) {
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(0, 10);
    display.println(F("AgriMitra 360°"));
    display.println(F("Smart Farm UNO"));
    display.println(F("System Ready"));
    display.display();
    delay(500);
  }
}

// Helper: Process incoming command string from ESP32
void parseIncomingCommand(String cmd) {
  cmd.trim();
  cmd.toUpperCase();

  if (cmd.indexOf("PUMP_ON") >= 0) {
    currentMode = "MANUAL";
    pumpON = true;
    setRelay(true);
  } 
  else if (cmd.indexOf("PUMP_OFF") >= 0) {
    currentMode = "MANUAL";
    pumpON = false;
    setRelay(false);
  } 
  else if (cmd.indexOf("AUTO") >= 0) {
    currentMode = "AUTO";
  }
}

void loop() {
  // 1. PHYSICAL HARDWARE BUTTON OVERRIDE (Pin 6)
  int btnVal = digitalRead(SWITCH);
  if (btnVal == LOW && lastBtnState == HIGH && (millis() - lastBtnDebounce > 300)) {
    lastBtnDebounce = millis();
    currentMode = "MANUAL";
    pumpON = !pumpON;
    setRelay(pumpON);
    
    // Short buzzer click feedback
    digitalWrite(BUZZER, HIGH);
    delay(80);
    digitalWrite(BUZZER, LOW);
  }
  lastBtnState = btnVal;

  // 2. FAST NON-BLOCKING UART COMMAND LISTENER (Supports SoftwareSerial Pins 2/3 & Hardware Pins 0/1)
  if (espSerial.available() > 0) {
    parseIncomingCommand(espSerial.readStringUntil('\n'));
  }
  if (Serial.available() > 0) {
    parseIncomingCommand(Serial.readStringUntil('\n'));
  }

  // 3. PERIODIC SENSOR READ, AUTO LOGIC & DISPLAY UPDATE (Every 1000ms)
  if (millis() - lastSensorTime >= sensorInterval) {
    lastSensorTime = millis();

    int soil = analogRead(SOIL);
    float temp = dht.readTemperature();
    float hum = dht.readHumidity();

    if (isnan(temp)) temp = 29.0;
    if (isnan(hum))  hum = 65.0;

    // 4. Auto Logic (Only triggers if mode is AUTO)
    const __FlashStringHelper* statusText;
    if (currentMode == "AUTO") {
      if (soil > THRESHOLD) {
        pumpON = true;       // Dry soil (> 500) -> Turn Pump ON
        statusText = F("DRY");
      } else {
        pumpON = false;      // Wet soil (<= 500) -> Turn Pump OFF
        statusText = F("WET");
      }
      setRelay(pumpON);
    } else {
      statusText = F("MAN");
      setRelay(pumpON);
    }

    // 5. Buzzer Feedback on State Change
    if (pumpON != lastPumpState) {
      digitalWrite(BUZZER, HIGH);
      delay(80);
      digitalWrite(BUZZER, LOW);
      lastPumpState = pumpON; 
    }

    // 6. Update OLED Display (If initialized and connected)
    if (!oledConnected) {
      // Periodic retry in case display was powered on after UNO or suffered power sag
      oledConnected = initOLED();
    }

    if (oledConnected) {
      display.clearDisplay();
      
      // Line 1: Raw Soil Value & Mode
      display.setTextSize(1);
      display.setCursor(0, 0);
      display.print(F("Raw: "));
      display.print(soil);
      display.print(F(" ["));
      display.print(currentMode);
      display.print(F("]"));

      // Line 2: Soil Status (DRY / WET / MAN)
      display.setTextSize(2);
      display.setCursor(0, 16);
      display.print(F("Soil:"));
      display.print(statusText);

      // Line 3: Pump State (ON / OFF)
      display.setCursor(0, 36);
      display.print(F("Pump:"));
      display.print(pumpON ? F("ON ") : F("OFF"));

      // Line 4: Temp & Humidity
      display.setTextSize(1);
      display.setCursor(0, 56);
      display.print(F("T:"));
      display.print((int)temp);
      display.print(F("C  H:"));
      display.print((int)hum);
      display.print(F("%"));

      display.display();
    }

    // 7. Send live telemetry CSV to ESP32 over both SoftwareSerial (Pins 2/3) & Hardware Serial (Pins 0/1)
    // Format: soilRaw,temp,hum,pumpState,mode\n
    String telemetryStr = String(soil) + "," + String((int)temp) + "," + String((int)hum) + "," + (pumpON ? "ON" : "OFF") + "," + currentMode;
    espSerial.println(telemetryStr);
    Serial.println(telemetryStr);
  }
}


