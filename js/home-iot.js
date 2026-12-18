'use strict';

// ==========================================
// 2. FARMER HOME DASHBOARD (IoT SMART HUB)
// ==========================================
let pumpRuntimeSeconds = 0;
let pumpRuntimeTimer = null;
let iotBackgroundInterval = null;
let lastExcessWaterAlertActive = false;

// Global Public IoT Bridge API (Clean developer hook for any Backend / WebSocket / Hardware)
window.AgriMitraIoT = {
    _listeners: {
        pumpToggle: [],
        telemetryUpdate: [],
        configChange: []
    },
    onPumpToggle: function (callback) {
        if (typeof callback === 'function') this._listeners.pumpToggle.push(callback);
    },
    onTelemetryUpdate: function (callback) {
        if (typeof callback === 'function') this._listeners.telemetryUpdate.push(callback);
    },
    onConfigChange: function (callback) {
        if (typeof callback === 'function') this._listeners.configChange.push(callback);
    },
    setPumpState: function (isOn, fieldId) {
        toggleFieldPump(fieldId || AppState.fields[0].id, !!isOn);
    },
    setAutoThreshold: function (threshold, fieldId) {
        const field = AppState.fields.find(f => f.id === (fieldId || AppState.fields[0].id)) || AppState.fields[0];
        if (field) {
            field.autoThreshold = parseInt(threshold) || 35;
            saveState();
            if (AppState.currentView === 'home') renderHomeDashboard();
            if (AppState.currentView === 'field') renderSmartField();
            if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
                window.AgriMitraAPI.iot.updateConfig({ autoThreshold: field.autoThreshold }).catch(() => {});
            }
            this._listeners.configChange.forEach(fn => fn({ autoThreshold: field.autoThreshold, autoEnabled: field.autoEnabled }));
        }
    },
    updateTelemetry: function (data) {
        if (!data || typeof data !== 'object') return;
        const field = AppState.fields[0];
        if (!field) return;

        if (typeof data.moisture === 'number') field.moisture = Math.max(0, Math.min(100, Math.round(data.moisture)));
        if (typeof data.temperature === 'number') field.temp = Math.round(data.temperature);
        if (typeof data.humidity === 'number') field.humidity = Math.max(0, Math.min(100, Math.round(data.humidity)));
        if (typeof data.weather === 'string') field.weatherDesc = data.weather;
        if (typeof data.rainChance === 'number') field.rainForecast = data.rainChance > 40;
        if (typeof data.waterUsedToday === 'number') field.waterUsedToday = data.waterUsedToday;
        if (typeof data.pumpState === 'boolean' && field.pumpState !== data.pumpState) {
            toggleFieldPump(field.id, data.pumpState, { silent: true });
        }

        saveState();
        if (AppState.currentView === 'home') renderHomeDashboard();
        if (AppState.currentView === 'field') renderSmartField();

        this._listeners.telemetryUpdate.forEach(fn => fn(field));
    },
    getStatus: function () {
        return {
            device: "AgriMitra IoT Smart Pump v2.4",
            status: "ONLINE",
            activeField: AppState.fields[0]
        };
    }
};

function initIoTEngine() {
    if (iotBackgroundInterval) clearInterval(iotBackgroundInterval);

    const syncIoTLoop = async () => {
        const f = AppState.fields[0];
        if (!f) return;

        // Live telemetry clock sync update
        const syncEl = document.getElementById('iot-sync-time-text');
        if (syncEl) syncEl.textContent = 'Live • ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

        // 1. Check for live ESP32 hardware telemetry
        let hardwareActive = false;
        try {
            if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
                const statusRes = await window.AgriMitraAPI.iot.getStatus();
                if (statusRes && statusRes.success) {
                    const dev = statusRes.device || {};
                    const tel = statusRes.telemetry || {};
                    const isOnline = statusRes.isHardwareConnected || dev.status === 'ONLINE';
                    const isUnoLive = Boolean(statusRes.unoConnected || tel.unoConnected);

                    if (isOnline && tel) {
                        hardwareActive = true;
                        f.hardwareOnline = true;
                        f.unoConnected = isUnoLive;
                        f.hasRealTelemetry = Boolean(statusRes.hasRealTelemetry);

                        if (statusRes.automation) {
                            if (typeof statusRes.automation.threshold === 'number') {
                                f.autoThreshold = statusRes.automation.threshold;
                            }
                            if (typeof statusRes.automation.rainShield === 'boolean') {
                                f.rainForecast = statusRes.automation.rainShield;
                            }
                        }
                        if (statusRes.water && typeof statusRes.water.todayLiters === 'number') {
                            f.waterUsedToday = statusRes.water.todayLiters;
                        }
                        if (isUnoLive) {
                            if (typeof tel.soilPercent === 'number' && !isNaN(tel.soilPercent)) {
                                f.moisture = tel.soilPercent;
                                f.soilRaw = tel.soilRaw;
                            }
                            if (typeof tel.temperature === 'number' && !isNaN(tel.temperature) && tel.temperature > 0) {
                                f.temp = Math.round(tel.temperature);
                            }
                            if (typeof tel.humidity === 'number' && !isNaN(tel.humidity) && tel.humidity > 0) {
                                f.humidity = Math.round(tel.humidity);
                            }
                        }

                        const isPumpOn = tel.pump === 'ON';
                        if (f.pumpState !== isPumpOn) {
                            f.pumpState = isPumpOn;
                        }
                        if (tel.mode) {
                            f.autoEnabled = (tel.mode === 'AUTO' || tel.mode === 'AI');
                        }

                        const statusPill = document.getElementById('home-iot-status-pill');
                        if (statusPill) {
                            statusPill.innerHTML = `<span class="w-2 h-2 rounded-full bg-secondary inline-block animate-pulse"></span> Smart Pump: <strong class="text-secondary">ONLINE</strong> (${tel.mode || 'AUTO'})`;
                        }
                    }
                    if (statusRes && statusRes.agronomy) {
                        if (typeof window.updateFieldAgronomyFromStatus === 'function') {
                            window.updateFieldAgronomyFromStatus(statusRes);
                        }
                        const alertObj = statusRes.agronomy.excessWaterAlert;
                        if (alertObj && alertObj.active && !lastExcessWaterAlertActive) {
                            lastExcessWaterAlertActive = true;
                            showToast(alertObj.message || 'Excess watering detected! Stopping pump.', 'warning');
                            if (AppState.voiceNarrationEnabled && typeof speakText === 'function') {
                                speakText(alertObj.message);
                            }
                        } else if (!alertObj || !alertObj.active) {
                            lastExcessWaterAlertActive = false;
                        }
                    }
                }
            }
        } catch (e) {
            // Silently fallback to simulated clock
        }

        // 2. If hardware is offline, execute intelligent local auto-irrigation simulation
        if (!hardwareActive) {
            f.hardwareOnline = false;
            f.unoConnected = false;
            const statusPill = document.getElementById('home-iot-status-pill');
            if (statusPill && !statusPill.textContent.includes('ONLINE')) {
                statusPill.textContent = `Smart Pump: STANDBY (Auto)`;
            }

            if (f.pumpState) {
                pumpRuntimeSeconds += 2;
                f.waterUsedToday += 0.9;
                if (f.moisture < 85) f.moisture += 1;

                // Auto stop pump when soil is well hydrated (>= 65%)
                if (f.autoEnabled && f.moisture >= 65) {
                    toggleFieldPump(f.id, false);
                    showToast(`💧 Auto-Irrigation Complete! Soil moisture reached ${f.moisture}%. Pump shut off.`, 'water_drop');
                }
            } else {
                // If Auto-mode is ON, soil moisture drops below threshold, and no rain predicted
                if (f.autoEnabled && f.moisture <= (f.autoThreshold || 35) && !f.rainForecast) {
                    toggleFieldPump(f.id, true);
                    showToast(`🤖 Auto-Irrigation: Moisture ${f.moisture}% dropped below ${f.autoThreshold}%. Pump started automatically.`, 'smart_toy');
                }
            }
        } else if (f.pumpState) {
            pumpRuntimeSeconds += 2;
            f.waterUsedToday += 0.9;
        }

        if (AppState.currentView === 'home') {
            updateHomeTelemetryDOM(f);
        } else if (AppState.currentView === 'field') {
            renderSmartField();
        }
    };

    // Run immediately on boot, then repeat every 1000ms
    syncIoTLoop();
    iotBackgroundInterval = setInterval(syncIoTLoop, 1000);
}

// ==========================================
// DYNAMIC CROP LIFECYCLE & AGRONOMIC STAGES ENGINE
// ==========================================
function generateCropCycleForCrop(cropName, desiredStageName) {
    const normalized = (cropName || 'Cotton').toLowerCase();
    let stages = [];
    let totalDays = 120;
    let expectedYield = "25 Quintals";
    let expectedRevenue = "₹1,50,000";

    if (normalized.includes('rice') || normalized.includes('paddy')) {
        totalDays = 130;
        expectedYield = "32 Quintals";
        expectedRevenue = "₹76,800";
        stages = [
            { id: "nursery", name: "Nursery & Transplanting", teName: "నారుమడి & నాట్లు", hiName: "नर्सरी व रोपाई", icon: "scatter_plot", dayRange: "Day 1 - 25", keyTask: "Puddling, seedling dipping in bio-fertilizer.", teTask: "దమ్ము చేయడం, నారు నాటడం.", hiTask: "खेत की जुताई, रोपाई।", advisory: "Maintain 2-3 cm standing water during transplanting." },
            { id: "tillering", name: "Active Tillering", teName: "పిలకల దశ & ఎరువులు", hiName: "कल्ले निकलना व खाद", icon: "spa", dayRange: "Day 26 - 60", keyTask: "Apply MOP Potash, check for stem borer.", teTask: "పొటాష్ ఎరువు, కాండం తొలిచే పురుగు నివారణ.", hiTask: "पोटाश खाद, तना छेदक कीट नियंत्रण।", advisory: "Critical for maximum number of panicles per hill." },
            { id: "panicle", name: "Panicle Initiation", teName: "వెన్ను దశ", hiName: "बाली निकलना", icon: "local_florist", dayRange: "Day 61 - 90", keyTask: "Maintain 5 cm water depth, fungicide spray.", teTask: "నీటి మట్టం ఉంచడం, తెగుళ్ల నివారణ.", hiTask: "पानी का स्तर बनाए रखें, फफूंदनाशी।", advisory: "Prevent water stress during flowering." },
            { id: "ripening", name: "Dough & Ripening", teName: "గింజ ముదిరే దశ", hiName: "दाना पकना", icon: "wb_sunny", dayRange: "Day 91 - 120", keyTask: "Drain field 10 days before harvest.", teTask: "కోతకు 10 రోజుల ముందు నీటిని తీసివేయడం.", hiTask: "कटाई से 10 दिन पहले पानी निकालें।", advisory: "Draining aids uniform maturity." },
            { id: "harvesting", name: "Harvest & Winnowing", teName: "కోత & నూర్పిడి", hiName: "कटाई व ओसाई", icon: "agriculture", dayRange: "Day 121 - 130", keyTask: "Reaping, threshing, moisture check < 14%.", teTask: "కోత, నూర్పిడి, తేమ శాతం తనిఖీ.", hiTask: "कटाई, गहाई और सुखाई।", advisory: "Ensure clean grain for highest millers rate." },
            { id: "selling", name: "Mandi Sale & Settlement", teName: "మార్కెట్ విక్రయం", hiName: "मंडी बिक्री", icon: "payments", dayRange: "Day 130+", keyTask: "Sell at Mandi with e-NAM digital receipt.", teTask: "e-NAM రసీదుతో మండీ విక్రయం.", hiTask: "ई-नाम रसीद के साथ मंडी बिक्री।", advisory: "Fast direct bank payment settlement." }
        ];
    } else if (normalized.includes('wheat')) {
        totalDays = 110;
        expectedYield = "38 Quintals";
        expectedRevenue = "₹91,200";
        stages = [
            { id: "sowing", name: "Sowing & Crown Root", teName: "విత్తడం & ప్రాథమిక వేరు", hiName: "बुवाई व जड़ विकास", icon: "scatter_plot", dayRange: "Day 1 - 25", keyTask: "Seed drilling with DAP, first CRI irrigation.", teTask: "DAP ఎరువుతో విత్తడం, మొదటి నీటి తడి.", hiTask: "डीएपी के साथ बुवाई, पहली सिंचाई।", advisory: "CRI stage (Day 21) is critical for root anchorage." },
            { id: "tillering", name: "Tillering & Weed Control", teName: "పిలకల దశ & కలుపు", hiName: "कल्ले फूटना व खरपतवार", icon: "spa", dayRange: "Day 26 - 55", keyTask: "Broadleaf weedicide, Urea top dressing.", teTask: "కలుపు మందు, యూరియా వేత.", hiTask: "खरपतवार नियंत्रण, यूरिया छिड़काव।", advisory: "Adequate sunlight and weed-free field maximizes tillers." },
            { id: "jointing", name: "Jointing & Booting", teName: "గెడల పెరుగుదల", hiName: "गांठ बनना व बाली", icon: "local_florist", dayRange: "Day 56 - 80", keyTask: "Second irrigation, zinc spray if deficient.", teTask: "రెండవ నీటి తడి, జింక్ స్ప్రే.", hiTask: "दूसरी सिंचाई, जिंक का छिड़काव।", advisory: "Maintain steady moisture for healthy ear head formation." },
            { id: "grain_fill", name: "Grain Filling", teName: "గింజ పాలు పోసుకునే దశ", hiName: "दाना भरना व पकना", icon: "wb_sunny", dayRange: "Day 81 - 100", keyTask: "Light irrigation, protect from lodging.", teTask: "తేలికపాటి తడి, పంట పడిపోకుండా చూసుకోవడం.", hiTask: "हल्की सिंचाई, फसल गिरने से बचाएं।", advisory: "Terminal heat protection ensures plump, heavy grains." },
            { id: "harvesting", name: "Harvest & Threshing", teName: "కోత & నూర్పిడి", hiName: "कटाई व गहाई", icon: "agriculture", dayRange: "Day 101 - 110", keyTask: "Combine harvesting at 12-14% moisture.", teTask: "కంబైన్డ్ హార్వెస్టర్‌తో కోత.", hiTask: "कंबाइन से कटाई, नमी 12-14%।", advisory: "Dry grains thoroughly before bagging for MSP Mandi." },
            { id: "selling", name: "Mandi Sale & Profit", teName: "మండీ విక్రయం", hiName: "मंडी बिक्री", icon: "payments", dayRange: "Day 110+", keyTask: "Direct APMC Mandi delivery at MSP.", teTask: "MSP వద్ద నేరుగా మండీ విక్రయం.", hiTask: "एमएसपी पर सीधा मंडी में बेचान।", advisory: "Book transport truck directly via AgriMitra." }
        ];
    } else if (normalized.includes('chilli') || normalized.includes('chili')) {
        totalDays = 150;
        expectedYield = "22 Quintals";
        expectedRevenue = "₹2,64,000";
        stages = [
            { id: "nursery", name: "Nursery & Transplant", teName: "నారుమడి & నాట్లు", hiName: "नर्सरी व पौध रोपाई", icon: "scatter_plot", dayRange: "Day 1 - 30", keyTask: "Raised bed nursery, Trichoderma seedling treatment.", teTask: "ఎత్తైన నారుమడి, ట్రైకోడెర్మాతో నారు శుద్ధి.", hiTask: "उठी हुई क्यारी, जैविक पौध शोधन।", advisory: "Prevent damping off with proper drainage." },
            { id: "vegetative", name: "Vegetative Branching", teName: "శాఖల పెరుగుదల", hiName: "शाखा वृद्धि व निराई", icon: "spa", dayRange: "Day 31 - 60", keyTask: "First weeding, micronutrient spray, thrips control.", teTask: "మొదటి కలుపు తీత, సూక్ష్మ పోషకాల స్ప్రే, తామర పురుగు నివారణ.", hiTask: "निराई, सूक्ष्म पोषक छिड़काव, थ्रिप्स नियंत्रण।", advisory: "Install yellow & blue sticky traps for pest tracking." },
            { id: "flowering", name: "Flowering & Fruit Set", teName: "పూత & పిందె దశ", hiName: "फूल व मिर्च लगना", icon: "local_florist", dayRange: "Day 61 - 90", keyTask: "Maintain 35% soil moisture, boron foliar application.", teTask: "35% నేల తేమ ఉంచండి, బోరాన్ స్ప్రే చేయండి.", hiTask: "नमी 35% रखें, बोरॉन का छिड़काव।", advisory: "Prevent flower drop with uniform drip irrigation." },
            { id: "maturation", name: "Green Pod Maturation", teName: "కాయ ముదరడం", hiName: "हरी मिर्च तुड़ाई", icon: "wb_sunny", dayRange: "Day 91 - 120", keyTask: "Selective picking of green chillies, fruit borer check.", teTask: "పచ్చిమిర్చి ఎంపిక కోత, కాయతొలుచు పురుగు నివారణ.", hiTask: "हरी मिर्च की तुड़ाई व कीट नियंत्रण।", advisory: "Apply bio-pesticides for export grade produce." },
            { id: "harvesting", name: "Red Ripe Harvest & Drying", teName: "ఎర్ర మిర్చి కోత & ఎండబెట్టడం", hiName: "लाल मिर्च तुड़ाई व सुखाना", icon: "agriculture", dayRange: "Day 121 - 145", keyTask: "Harvest deep red pods, sun dry on clean tarpaulins.", teTask: "ఎర్రటి కాయల కోత, టార్పాలిన్లపై శుభ్రంగా ఎండబెట్టడం.", hiTask: "लाल मिर्च की तुड़ाई, तिरपाल पर सुखाना।", advisory: "Maintain < 10% moisture in dried chillies." },
            { id: "selling", name: "Mandi Auction & Sale", teName: "మార్కెట్ వేలం & అమ్మకం", hiName: "मंडी नीलामी व शुद्ध लाभ", icon: "payments", dayRange: "Day 145+", keyTask: "Direct auction at Guntur/Khammam Mandi with AI Bargain.", teTask: "గుంటూరు మార్కెట్‌లో AI బేరసారాలతో విక్రయం.", hiTask: "एआई मोलभाव के साथ सीधी मंडी बिक्री।", advisory: "Secure top price for Teja / Guntur Sannam variety." }
        ];
    } else if (normalized.includes('tomato')) {
        totalDays = 120;
        expectedYield = "180 Quintals";
        expectedRevenue = "₹2,70,000";
        stages = [
            { id: "nursery", name: "Nursery & Staking", teName: "నారుమడి & స్టేకింగ్", hiName: "नर्सरी व स्टेकिंग", icon: "scatter_plot", dayRange: "Day 1 - 25", keyTask: "Raised bed sowing, bamboo staking setup.", teTask: "నారు పోయడం, కర్రల ఆసరా (స్టేకింగ్).", hiTask: "नर्सरी तैयारी, बांस से बंधाई।", advisory: "Staking prevents soil-borne fruit rot." },
            { id: "vegetative", name: "Vegetative Growth", teName: "మొక్కల పెరుగుదల", hiName: "वानस्पतिक वृद्धि", icon: "spa", dayRange: "Day 26 - 50", keyTask: "Side shoot pruning, calcium nitrate application.", teTask: "కొమ్మల కత్తిరింపు, కాల్షియం నైట్రేట్ వేత.", hiTask: "अतिरिक्त शाखाएं हटाना, कैल्शियम खाद।", advisory: "Calcium prevents Blossom End Rot." },
            { id: "flowering", name: "Flowering & Fruit Set", teName: "పూత & పిందె దశ", hiName: "फूल व फल लगना", icon: "local_florist", dayRange: "Day 51 - 75", keyTask: "Optimal irrigation, pinworm & whitefly monitoring.", teTask: "నీటి తడి, తెల్లదోమ నివారణ.", hiTask: "नियमित सिंचाई, सफेद मक्खी नियंत्रण।", advisory: "Avoid overhead watering to prevent blight." },
            { id: "sizing", name: "Fruit Sizing & Ripening", teName: "కాయ సైజు & పక్వత", hiName: "टमाटर का आकार व पकना", icon: "wb_sunny", dayRange: "Day 76 - 100", keyTask: "Potash foliar spray for firm skin and deep red color.", teTask: "పొటాష్ స్ప్రే, నాణ్యమైన ఎరుపు రంగు.", hiTask: "पोटाश छिड़काव, चमकदार रंग।", advisory: "Maintain steady moisture to prevent fruit cracking." },
            { id: "harvesting", name: "Harvest & Sorting", teName: "కోత & గ్రేడింగ్", hiName: "तुड़ाई व छंटाई", icon: "agriculture", dayRange: "Day 101 - 115", keyTask: "Breaker stage picking for long distance transport.", teTask: "దూర ప్రాంత రవాణాకు అనువైన కోత.", hiTask: "दूरी के अनुसार सही अवस्था पर तुड़ाई।", advisory: "Sort into plastic crates to minimize transit damage." },
            { id: "selling", name: "Mandi Sale & Dispatch", teName: "మండీ విక్రయం & రవాణా", hiName: "मंडी बिक्री व डिस्पैच", icon: "payments", dayRange: "Day 115+", keyTask: "Direct vegetable market delivery via booked mini truck.", teTask: "మినీ ట్రక్ ద్వారా మార్కెట్‌కు రవాణా.", hiTask: "मिनी ट्रक द्वारा मंडी तक सुरक्षित परिवहन।", advisory: "Book refrigerated transport for highest market rates." }
        ];
    } else if (normalized.includes('sugarcane')) {
        totalDays = 360;
        expectedYield = "450 Quintals";
        expectedRevenue = "₹1,57,500";
        stages = [
            { id: "planting", name: "Sett Planting & Sprouting", teName: "చెరకు ముక్కలు & మొలక", hiName: "टुकड़ा बुवाई व जमाव", icon: "scatter_plot", dayRange: "Day 1 - 45", keyTask: "Two-budded sett planting, Carbendazim fungicide dip.", teTask: "ముక్కల శుద్ధి, విత్తుకోవడం.", hiTask: "बीज शोधन व बुवाई।", advisory: "Plant in deep furrows with adequate moisture." },
            { id: "tillering", name: "Tillering & Earthing Up", teName: "పిలకలు & మట్టి ఎగదోయడం", hiName: "कल्ले फूटना व मिट्टी चढ़ाना", icon: "spa", dayRange: "Day 46 - 120", keyTask: "Heavy earthing up, Nitrogen split application.", teTask: "మొక్కలకు మట్టి చేర్చడం, ఎరువుల వేత.", hiTask: "मिट्टी चढ़ाना, यूरिया छिड़काव।", advisory: "Earthing up prevents cane lodging." },
            { id: "grand_growth", name: "Grand Growth & Elongation", teName: "కాండం పెరుగుదల", hiName: "गन्ना लंबाई व मोटाई वृद्धि", icon: "local_florist", dayRange: "Day 121 - 250", keyTask: "Copious irrigation, shoot borer & pyrilla control.", teTask: "సమృద్ధిగా నీటిపారుదల, కాండం పురుగు నివారణ.", hiTask: "भरपूर सिंचाई, कीट नियंत्रण।", advisory: "Ensure no water stress during active internode formation." },
            { id: "maturation", name: "Maturity & Sucrose Ripening", teName: "చక్కెర శాతాన్ని పెంచడం", hiName: "शर्करा पकना", icon: "wb_sunny", dayRange: "Day 251 - 330", keyTask: "Gradual irrigation tapering, brix testing.", teTask: "నీటిపారుదల క్రమంగా తగ్గించడం.", hiTask: "सिंचाई कम करना, मिठास जांच।", advisory: "Stop watering 25 days before harvest for maximum recovery." },
            { id: "harvesting", name: "Harvesting & De-trashing", teName: "చెరకు నరకడం & ఆకులు తీయడం", hiName: "गन्ना कटाई व छिलाई", icon: "agriculture", dayRange: "Day 331 - 355", keyTask: "Ground-level cutting, trash removal.", teTask: "భూమట్టానికి కోయడం, చెత్తను తొలగించడం.", hiTask: "जमीन की सतह से कटाई।", advisory: "Deliver to mill within 24 hours of cutting." },
            { id: "selling", name: "Sugar Mill Sale & Payment", teName: "షుగర్ ఫ్యాక్టరీ రవాణా", hiName: "चीनी मिल बिक्री व भुगतान", icon: "payments", dayRange: "Day 355+", keyTask: "Direct factory weighment and FRP bank credit.", teTask: "ఫ్యాక్టరీకి తరలింపు, FRP ధర జమ.", hiTask: "सीधा मिल को तौल व एफआरपी भुगतान।", advisory: "Ensure verified mill indent token." }
        ];
    } else if (normalized.includes('maize') || normalized.includes('corn')) {
        totalDays = 110;
        expectedYield = "35 Quintals";
        expectedRevenue = "₹77,000";
        stages = [
            { id: "sowing", name: "Sowing & Emergence", teName: "విత్తడం & మొలక", hiName: "बुवाई व अंकुरण", icon: "scatter_plot", dayRange: "Day 1 - 20", keyTask: "Ridge & furrow sowing, pre-emergence Atrazine.", teTask: "బోదెలపై విత్తడం, కలుపు మందు.", hiTask: "मेंड़ पर बुवाई, खरपतवार नाशी।", advisory: "Maintain 60x20 cm plant spacing." },
            { id: "vegetative", name: "Knee-High Vegetative", teName: "మోకాలి ఎత్తు ఎదుగుదల", hiName: "घुटने तक वृद्धि व यूरिया", icon: "spa", dayRange: "Day 21 - 45", keyTask: "Fall Armyworm monitoring, Urea top dressing.", teTask: "కత్తెర పురుగు నివారణ, యూరియా వేత.", hiTask: "फॉल आर्मीवॉर्म नियंत्रण, यूरिया छिड़काव।", advisory: "Apply Emamectin Benzoate if armyworm whorls spotted." },
            { id: "tasseling", name: "Tasseling & Silking", teName: "కంకి & పీచు దశ", hiName: "मंजरी व भुट्टे का रेशा", icon: "local_florist", dayRange: "Day 46 - 70", keyTask: "Peak water requirement, zinc & boron spray.", teTask: "నీటిపారుదల, జింక్ & బోరాన్ స్ప్రే.", hiTask: "भरपूर सिंचाई, जिंक का छिड़काव।", advisory: "Most critical water stage. Never let soil dry out." },
            { id: "grain_filling", name: "Grain Filling (Dough)", teName: "గింజ పాలు పోసుకోవడం", hiName: "दाना दूधिया व भराव", icon: "wb_sunny", dayRange: "Day 71 - 95", keyTask: "Maintain light moisture, protect from birds.", teTask: "తేలికపాటి తడి, పక్షుల నివారణ.", hiTask: "हल्की सिंचाई, पक्षी सुरक्षा।", advisory: "Nutrient flow determines cob girth and weight." },
            { id: "harvesting", name: "Cob Harvest & Shelling", teName: "కంకులు కోయడం & గింజలు", hiName: "भुट्टा तुड़ाई व दाना निकालना", icon: "agriculture", dayRange: "Day 96 - 105", keyTask: "Harvest when husk turns straw yellow.", teTask: "కంకులు కోయడం, మెషిన్ ద్వారా గింజలు తీయడం.", hiTask: "सूखे भुट्टों की तुड़ाई व थ्रेसिंग।", advisory: "Dry grains to < 12% moisture for Mandi." },
            { id: "selling", name: "Mandi Sale & Cattle Feed", teName: "మక్కల మార్కెట్ విక్రయం", hiName: "मक्का मंडी बिक्री", icon: "payments", dayRange: "Day 105+", keyTask: "Sell to Poultry/Feed millers at competitive MSP.", teTask: "పౌల్ట్రీ & ఫీడ్ మిల్లులకు విక్రయం.", hiTask: "फीड मिल व मंडी में सीधा बेचान।", advisory: "Fast digital payment settlement." }
        ];
    } else {
        // Default Cotton lifecycle
        totalDays = 120;
        expectedYield = "24 Quintals";
        expectedRevenue = "₹1,68,000";
        stages = [
            { id: "sowing", name: "Land Prep & Sowing", teName: "నేల తయారీ & విత్తడం", hiName: "भूमि तैयारी व बुवाई", icon: "scatter_plot", dayRange: "Day 1 - 20", keyTask: "Deep plowing, FYM organic manure, certified seed treatment.", teTask: "లోతైన దుక్కి, సేంద్రీయ ఎరువుల వాడకం, విత్తన శుద్ధి.", hiTask: "గहरी जुताई, जैविक खाद, बीज शोधन।", advisory: "Ensure optimal seed depth of 3-5 cm with adequate initial soil moisture." },
            { id: "vegetative", name: "Vegetative Growth", teName: "మొక్కల పెరుగుదల దశ", hiName: "वानस्पतिक वृद्धि", icon: "spa", dayRange: "Day 21 - 50", keyTask: "First weeding, Nitrogen top-dressing, early pest monitoring.", teTask: "మొదటి కలుపు తీత, నత్రజని ఎరువుల వేత, పురుగుల నివారణ.", hiTask: "निराई-गुड़ाई, यूरिया का पहला छिड़काव, कीट निगरानी।", advisory: "Maintain balanced NPK fertilization and remove broadleaf weeds." },
            { id: "flowering", name: "Flowering & Boll Set", teName: "పూత & కాయ దశ", hiName: "फूल व फल लगना", icon: "local_florist", dayRange: "Day 51 - 85", keyTask: "Maintain 35-40% moisture, monitor bollworm, foliar potash spray.", teTask: "35-40% నేల తేమ ఉంచండి, కాయతొలుచు పురుగును గమనించండి.", hiTask: "नमी 35-40% रखें, सुंडी की निगरानी और पोटाश का छिड़काव।", advisory: "Critical water stage. Do not allow moisture stress during peak flowering." },
            { id: "maturation", name: "Boll Maturation", teName: "కాయ పక్వానికి రావడం", hiName: "फसल पकना", icon: "wb_sunny", dayRange: "Day 86 - 110", keyTask: "Reduce irrigation frequency, prepare picking bags, check fiber quality.", teTask: "నీటిపారుదల తగ్గించండి, పత్తి తీత బ్యాగులు సిద్ధం చేసుకోండి.", hiTask: "सिंचाई कम करें, तुड़ाई की तैयारी करें और गुणवत्ता जांचें।", advisory: "Stop irrigation 10-15 days before first picking for clean lint." },
            { id: "harvesting", name: "Harvest & Grading", teName: "పంట కోత & గ్రేడింగ్", hiName: "कटाई व ग्रेडिंग", icon: "agriculture", dayRange: "Day 111 - 120", keyTask: "Selective picking on sunny mornings, moisture sorting, bag storage.", teTask: "ఎండ వేళల్లో పత్తి తీయడం, నాణ్యత ఆధారంగా గ్రేడింగ్.", hiTask: "धूप में साफ तुड़ाई, ग्रेडिंग और भंडारण।", advisory: "Avoid moisture during picking to get top A-grade pricing." },
            { id: "selling", name: "Mandi Sale & Profit", teName: "మార్కెట్ విక్రయం & ఆదాయం", hiName: "मंडी बिक्री व लाभ", icon: "payments", dayRange: "Day 120+", keyTask: "AI Smart Bargaining, book truck transport, direct bank settlement.", teTask: "AI బేరసారాలు, రవాణా బుకింగ్, బ్యాంకు ఖాతాకు చెల్లింపు.", hiTask: "एआई मोलभाव, ट्रक बुकिंग और सीधे बैंक खाते में भुगतान।", advisory: "Connect directly to APMC Mandi buyers with zero middleman cuts." }
        ];
    }

    let currentStageIndex = 2; // Default flowering stage
    if (desiredStageName) {
        const stgLower = desiredStageName.toLowerCase();
        if (stgLower.includes('sow') || stgLower.includes('nursery') || stgLower.includes('plant')) currentStageIndex = 0;
        else if (stgLower.includes('veg') || stgLower.includes('tiller') || stgLower.includes('branch')) currentStageIndex = 1;
        else if (stgLower.includes('flower') || stgLower.includes('panicle') || stgLower.includes('tassel')) currentStageIndex = 2;
        else if (stgLower.includes('matur') || stgLower.includes('ripen') || stgLower.includes('grain') || stgLower.includes('bulb')) currentStageIndex = 3;
        else if (stgLower.includes('harvest') || stgLower.includes('pick') || stgLower.includes('dig')) currentStageIndex = 4;
        else if (stgLower.includes('sell') || stgLower.includes('mandi')) currentStageIndex = 5;
    }

    const currentDay = Math.round((currentStageIndex + 0.6) * (totalDays / stages.length));

    return {
        currentStageIndex: currentStageIndex,
        currentDay: currentDay,
        totalDays: totalDays,
        sowingDate: "15 Jun 2026",
        estimatedHarvestDate: "12 Oct 2026",
        expectedYield: expectedYield,
        expectedRevenue: expectedRevenue,
        stages: stages
    };
}

function syncFieldsWithUserProfile() {
    const p = AppState.profile;
    if (!p) return;

    const totalLand = parseFloat(p.landSize) || 5;
    const rawCrop = (p.crops && p.crops.length > 0) ? p.crops[0] : (p.primaryCrop || 'Rice / Paddy');
    const primaryCrop = String(rawCrop).toLowerCase().includes('tomato') ? 'Tomato' : 'Rice / Paddy';
    const soil = p.soilType || 'Alluvial Loam';
    const desiredStage = p.cropStage || 'Sowing Stage';
    const cropCycle = generateCropCycleForCrop(primaryCrop, desiredStage);

    // Start with 1 field holding the farmer's full land; dividing into multiple fields is controlled by the farmer
    const newFields = [{
        id: 'field-1',
        name: 'Field 01 - Main Plot',
        crop: primaryCrop,
        acres: Math.round(totalLand * 10) / 10,
        soil: soil,
        stage: cropCycle.stages[cropCycle.currentStageIndex]?.name || desiredStage,
        moisture: 48,
        moistureStatus: 'Optimal',
        temp: 29,
        humidity: 67,
        npk: { n: "Optimal (280 kg/ha)", p: "High (45 kg/ha)", k: "Optimal (190 kg/ha)", status: "OK" },
        ph: 6.8,
        pumpState: false,
        waterUsedToday: 420,
        autoThreshold: 35,
        autoEnabled: false,
        rainForecast: false,
        lastChecked: "Today, Just now",
        cropCycle: cropCycle
    }];

    AppState.fields = newFields;
    AppState.activeFieldId = 'field-1';
    saveState();
}

function updateHomeAiAlertCard(cropName) {
    const titleEl = document.getElementById('home-ai-alert-title');
    const descEl = document.getElementById('home-ai-alert-desc');
    const imgEl = document.getElementById('home-ai-alert-img');
    if (!titleEl || !descEl) return;

    const c = (cropName || 'Cotton').toLowerCase();
    if (c.includes('chilli') || c.includes('chili')) {
        titleEl.textContent = 'Possible Leaf Curl Virus in Chilli';
        descEl.textContent = 'Confidence: 92% based on moisture & temperature patterns.';
        if (imgEl) imgEl.src = 'https://lh3.googleusercontent.com/aida-public/AB6AXuAp1H6UNrmQS3ser6qn7WrOsWRL6kU4bo09TiSBAQ86m2urLoLJw9JdazlsdDVRH1ftDUImupj7_RNckNOjOmMOIIZwHKz3ozmiCERgkIdB30PRa2B7PXkl6ouuirqFbySjwSPZ_UR8az5-qp8F-9ONkT66tIoaOJfe55tiyK0mQeK1fQrBYDhuWAijtguR3B26K0R6rFkYHztZWBpJUssoWk9SQCWV4ls8sUbWJ6JaigIQf9g-SB8';
    } else if (c.includes('rice') || c.includes('paddy')) {
        titleEl.textContent = 'Possible Blast / Sheath Blight in Paddy';
        descEl.textContent = 'Confidence: 88% based on high humidity (78%) in nursery.';
        if (imgEl) imgEl.src = 'https://extension.umn.edu/sites/extension.umn.edu/files/apple-scab-1.jpg';
    } else if (c.includes('tomato')) {
        titleEl.textContent = 'Possible Early Blight in Tomato';
        descEl.textContent = 'Confidence: 89% detected on lower foliage.';
        if (imgEl) imgEl.src = 'https://lh3.googleusercontent.com/aida-public/AB6AXuAp1H6UNrmQS3ser6qn7WrOsWRL6kU4bo09TiSBAQ86m2urLoLJw9JdazlsdDVRH1ftDUImupj7_RNckNOjOmMOIIZwHKz3ozmiCERgkIdB30PRa2B7PXkl6ouuirqFbySjwSPZ_UR8az5-qp8F-9ONkT66tIoaOJfe55tiyK0mQeK1fQrBYDhuWAijtguR3B26K0R6rFkYHztZWBpJUssoWk9SQCWV4ls8sUbWJ6JaigIQf9g-SB8';
    } else if (c.includes('wheat')) {
        titleEl.textContent = 'Possible Stripe Rust in Wheat';
        descEl.textContent = 'Confidence: 84% based on weather trends.';
        if (imgEl) imgEl.src = 'https://lh3.googleusercontent.com/aida-public/AB6AXuAeK05ptcu0b7n2cV8uBpWQhShvQy1xLf_Ybs_JWZMO4Mg5tLg28UwAvkFypc8usgXIpDLqE-eBG7neaS1wS82rZ4zmiR3-JlcIvHmJOSSPdYNZAez33FiNc6v9GXi8TNWE5I9-ThjuE_GCXZbkRR6bUX5nFlQxiUK4S9JBN0WDj1nD8zTdWCeqJBLmQgTX8VRaaTqfGrJeBFI6gvSxTbqSaNfw5wJNfruoof-B7cAzNSYGk6T0Es8';
    } else if (c.includes('sugarcane')) {
        titleEl.textContent = 'Possible Red Rot in Sugarcane';
        descEl.textContent = 'Confidence: 82% during grand growth phase.';
        if (imgEl) imgEl.src = 'https://lh3.googleusercontent.com/aida-public/AB6AXuBul4mzG8n7jVK6BwF-C09tmD8u8dFcd3lx-kUsIWtn9zwslyu9zCU0PmpzVW_beULrjc3NQVIR8ix9pwUP96fLhUnkwKo3eeCv3uIHcGnQtz_WkaNcuvqcm7ATG4Jdnex7ydXTplVy9X-dq86uZ2YrqikjtCOk_tEbpYnHyo1yUvTH1ttBVLcAIuvytTN2X_vvStHdf3VyzjKb08h6OQempJXSRoeCOvtC29gu2yW43Sa1EwcTMpo';
    } else {
        titleEl.textContent = 'Possible Leaf Blight in Cotton';
        descEl.textContent = 'Confidence: 85% based on recent sensor check.';
        if (imgEl) imgEl.src = 'https://lh3.googleusercontent.com/aida-public/AB6AXuAIgBN9DfZWpBqOXQgki3jGseIIke44cQZk2VjIUoras4ZcIWE1DvQuXcHOp0PZ4wJIiNDXKyFD7KX2Ka0MWGMkB17qjkNFsZ26jfTKnRZban-zuUgJwJvuFC6xs62rUPF9aOe2jLSoaeFvrAcLVivoUD3iFKtcSRngvNKpIj_R3F9Z36WQXR6E0oVqOQwb6R8gBrJcA0Lwltr11OCDOVz6vJW_vbkkgS0QYGGxi-jVdyAXv3ScETc';
    }
}

function renderHomeDashboard() {
    const p = AppState.profile;
    if (!p) return;

    // Ensure fields are initialized if empty (do not overwrite custom field divisions)
    if (!AppState.fields || AppState.fields.length === 0) {
        syncFieldsWithUserProfile();
    }

    // Sidebar info sync
    if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();

    // Mount or refresh the new AgriHome dashboard component
    const homeRoot = document.getElementById('agri-home');
    if (homeRoot && window.AgriHome) {
        if (window.agriHomeInstance && typeof window.agriHomeInstance.destroy === 'function') {
            window.agriHomeInstance.destroy();
        }
        window.agriHomeInstance = window.AgriHome.mount(homeRoot);
    }
}

function updateHomeTelemetryDOM(field) {
    if (!field) return;

    // 1. Moisture Card
    const moistureEl = document.getElementById('home-moisture-val');
    const moistureCircle = document.getElementById('home-moisture-circle');
    const moistureStatus = document.getElementById('home-moisture-status');

    if (moistureEl) moistureEl.textContent = `${field.moisture}%`;
    if (moistureCircle) {
        moistureCircle.setAttribute('stroke-dasharray', `${field.moisture}, 100`);
        moistureCircle.style.stroke = field.moisture < 35 ? 'var(--error)' : 'var(--secondary)';
    }
    if (moistureStatus) {
        const statusText = field.moisture < 35 ? t('criticalLow') : field.moisture < 70 ? t('optimal') : t('wet');
        moistureStatus.textContent = statusText;
        moistureStatus.className = field.moisture < 35 ? 'font-bold text-error uppercase text-[11px]' : 'font-bold text-secondary uppercase text-[11px]';
    }

    // 2. Temperature Card
    const tempEl = document.getElementById('home-temp-val');
    const tempStatus = document.getElementById('home-temp-status');
    if (tempEl) tempEl.textContent = `${field.temp}°C`;
    if (tempStatus) tempStatus.textContent = field.temp > 35 ? 'High Heat' : `${t('optimal')} (28°C - 32°C)`;

    // 3. Humidity & Weather Card
    const humidityEl = document.getElementById('home-humidity-val');
    const weatherDesc = document.getElementById('home-weather-desc');
    if (humidityEl) humidityEl.textContent = `${field.humidity}%`;
    if (weatherDesc) weatherDesc.textContent = field.weatherDesc || (field.rainForecast ? 'Rain Forecast Active' : 'Sunny • Clear Sky');

    // 4. Water Used Today & Runtime
    const waterUsedEl = document.getElementById('home-water-used-val');
    const runtimeEl = document.getElementById('home-pump-runtime-val');
    const pumpLiveBadge = document.getElementById('home-pump-live-badge');

    if (waterUsedEl) waterUsedEl.textContent = `${Math.round(field.waterUsedToday)} L`;

    const mins = Math.floor(pumpRuntimeSeconds / 60);
    const secs = pumpRuntimeSeconds % 60;
    const timeStr = `${mins < 10 ? '0' + mins : mins}:${secs < 10 ? '0' + secs : secs} min`;

    if (runtimeEl) {
        runtimeEl.textContent = field.pumpState ? `Running (${timeStr})` : `Standby (00:00 min)`;
    }
    const footerRuntimeEl = document.getElementById('home-pump-footer-runtime');
    if (footerRuntimeEl) {
        footerRuntimeEl.textContent = field.pumpState ? timeStr : '00:00 min';
    }
    if (pumpLiveBadge) {
        pumpLiveBadge.textContent = field.pumpState ? `PUMP ON (${timeStr})` : `PUMP OFF`;
        pumpLiveBadge.className = field.pumpState ?
            'px-2 py-0.5 rounded-full font-bold text-[10px] bg-secondary-container text-on-secondary-container uppercase' :
            'px-2 py-0.5 rounded-full font-bold text-[10px] bg-surface-variant text-on-surface-variant uppercase';
    }

    // 5. Remote Pump Hero Card
    const heroBtn = document.getElementById('home-pump-hero-btn');
    const heroBtnLabel = document.getElementById('home-pump-btn-label');
    const pumpToggle = document.getElementById('home-pump-toggle');
    const pumpStatusText = document.getElementById('home-pump-status-text');
    const flowRateText = document.getElementById('home-flow-rate-text');
    const helperText = document.getElementById('home-pump-helper-text');

    if (pumpStatusText) {
        pumpStatusText.textContent = field.pumpState ? t('pumpOn') : t('pumpOff');
        pumpStatusText.className = field.pumpState ? 'text-xs font-bold text-secondary uppercase' : 'text-xs font-bold text-on-surface-variant uppercase';
    }
    if (pumpToggle) {
        pumpToggle.checked = field.pumpState;
        pumpToggle.onchange = function () {
            toggleFieldPump(field.id, this.checked);
        };
    }

    if (heroBtn && heroBtnLabel) {
        if (field.pumpState) {
            heroBtn.className = 'w-full max-w-xs sm:max-w-sm h-14 bg-secondary hover:bg-secondary/90 text-on-secondary font-extrabold text-sm sm:text-base px-6 rounded-full shadow-md transition-all active:scale-95 inline-flex items-center justify-center gap-2.5 tracking-wider uppercase';
            heroBtnLabel.textContent = `${t('stopPumpNow')} (${timeStr})`;
            if (helperText) helperText.textContent = '💧 Water is flowing actively to cotton plot. Auto-safety guard enabled.';
        } else {
            heroBtn.className = 'w-full max-w-xs sm:max-w-sm h-14 bg-error hover:bg-error/90 text-on-error font-extrabold text-sm sm:text-base px-6 rounded-full shadow-md transition-all active:scale-95 inline-flex items-center justify-center gap-2.5 tracking-wider uppercase';
            heroBtnLabel.textContent = t('startPumpNow');
            if (helperText) helperText.textContent = field.moisture < 35 
                ? `Low moisture detected (${field.moisture}%). 25 minutes drip irrigation recommended.`
                : `Moisture is ${field.moisture}%. Tap to operate pump manually.`;
        }

        heroBtn.onclick = () => {
            toggleFieldPump(field.id, !field.pumpState);
        };
    }

    // Auto Mode 1-Tap Toggle Button on Hero Card
    const autoBtn = document.getElementById('home-pump-auto-btn');
    const autoLabel = document.getElementById('home-pump-auto-label');
    if (autoBtn && autoLabel) {
        if (field.autoEnabled) {
            autoBtn.className = 'w-full sm:w-auto px-5 h-14 rounded-full font-bold text-xs sm:text-sm uppercase tracking-wider transition-all active:scale-95 inline-flex items-center justify-center gap-2 border-2 border-secondary bg-secondary-container text-on-secondary-container shadow-xs';
            autoLabel.textContent = 'AUTO MODE: ON';
        } else {
            autoBtn.className = 'w-full sm:w-auto px-5 h-14 rounded-full font-bold text-xs sm:text-sm uppercase tracking-wider transition-all active:scale-95 inline-flex items-center justify-center gap-2 border-2 border-outline-variant/60 bg-surface-container text-on-surface-variant shadow-xs';
            autoLabel.textContent = 'AUTO MODE: OFF (MANUAL)';
        }
        autoBtn.onclick = () => {
            field.autoEnabled = !field.autoEnabled;
            saveState();
            showToast(`Auto-Irrigation ${field.autoEnabled ? 'Enabled' : 'Disabled'} for ${field.name}`, 'smart_toy');
            if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
                window.AgriMitraAPI.iot.sendControl(field.autoEnabled ? 'AUTO' : 'PUMP_OFF').catch(e => {});
            }
            updateHomeTelemetryDOM(field);
            window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
        };
    }

    if (flowRateText) {
        flowRateText.innerHTML = field.pumpState ?
            '<span class="w-2 h-2 rounded-full bg-secondary inline-block"></span> <span>Flow: <strong class="text-secondary font-semibold">28.5 L/min</strong></span>' :
            '<span class="w-2 h-2 rounded-full bg-outline inline-block"></span> <span>Flow: <strong class="text-primary font-semibold">0.0 L/min</strong></span>';
    }

    // 6. Auto-Irrigation Controls
    const autoToggle = document.getElementById('home-auto-watering-toggle');
    const thresholdDisplay = document.getElementById('home-threshold-display');
    const thresholdSlider = document.getElementById('home-threshold-slider');
    const thresholdDec = document.getElementById('home-threshold-dec');
    const thresholdInc = document.getElementById('home-threshold-inc');

    if (autoToggle) {
        autoToggle.checked = field.autoEnabled;
        autoToggle.onchange = function () {
            field.autoEnabled = this.checked;
            saveState();
            showToast(`Auto-Irrigation ${this.checked ? 'Enabled' : 'Disabled'} for ${field.name}`, 'smart_toy');
            if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
                window.AgriMitraAPI.iot.sendControl(this.checked ? 'AUTO' : 'PUMP_OFF').catch(e => {});
            }
            window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
        };
    }

    if (thresholdDisplay) thresholdDisplay.textContent = `${field.autoThreshold || 35}%`;
    if (thresholdSlider) {
        thresholdSlider.value = field.autoThreshold || 35;
        thresholdSlider.oninput = function () {
            field.autoThreshold = parseInt(this.value);
            if (thresholdDisplay) thresholdDisplay.textContent = `${field.autoThreshold}%`;
            saveState();
            window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
        };
    }

    if (thresholdDec) {
        thresholdDec.onclick = () => {
            let val = field.autoThreshold || 35;
            if (val > 20) {
                field.autoThreshold = val - 5;
                saveState();
                updateHomeTelemetryDOM(field);
                window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
            }
        };
    }
    if (thresholdInc) {
        thresholdInc.onclick = () => {
            let val = field.autoThreshold || 35;
            if (val < 60) {
                field.autoThreshold = val + 5;
                saveState();
                updateHomeTelemetryDOM(field);
                window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
            }
        };
    }
}

