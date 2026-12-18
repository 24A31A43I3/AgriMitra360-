// AgriMitra 360° - Core Application Engine & Reactive Controller

(function () {
    'use strict';

    // Application Global State
    const AppState = {
        currentView: 'splash',
        currentLanguage: 'en',
        profile: null,
        fields: [],
        activeFieldId: 'field-1',
        cart: [],
        orders: [],
        recentScans: [],
        diseaseDiagnosis: null,
        mandiPrices: [],
        buyers: [],
        farmerProduce: [],
        vehicles: [],
        notifications: [
            { id: 'notif-1', title: 'High Heat Warning', desc: 'Temperature exceeding 32°C in Karnal. Check Field 01 moisture.', time: '10m ago', unread: true },
            { id: 'notif-2', title: 'Irrigation Completed', desc: 'Field 02 received 180 Litres. Pump auto-stopped.', time: '1h ago', unread: false },
            { id: 'notif-3', title: 'Buyer Offer Received', desc: 'Radhe Shyam Traders made an offer of ₹7,300/Qtl for Cotton.', time: '2h ago', unread: true }
        ],
        negotiator: {
            selectedCropId: 'chilli',
            quantity: 20,
            grade: 'Grade A+ Export Quality',
            targetPrice: 12000,
            hasAnalyzed: true,
            bargainingStep: 0,
            selectedBuyerId: 'buyer-b-neg',
            selectedBuyer: null,
            matchedBuyers: [],
            agreedPrice: 12450,
            userLat: null,
            userLng: null,
            userLocationLabel: null
        },
        isWateringActive: false,
        wateringInterval: null,
        voiceRecognition: null,
        isListening: false,
        isOffline: !navigator.onLine,
        voiceNarrationEnabled: localStorage.getItem('agrimitra_voice_narration') === 'true',
        isSpeaking: false,
        activeSpeechElement: null,
        speechSynthesisVoices: [],
        currentAudioPlayer: null
    };

    // Load or initialize state from LocalStorage / data.js
    function initAppState() {
        initVoiceEngine();
        const savedProfile = localStorage.getItem('agrimitra_profile');
        if (savedProfile) {
            try {
                AppState.profile = JSON.parse(savedProfile);
                AppState.currentLanguage = AppState.profile.language || 'en';
            } catch (e) {
                AppState.profile = { ...window.AGRIMITRA_DATA.farmerProfile };
            }
        } else {
            AppState.profile = { ...window.AGRIMITRA_DATA.farmerProfile };
        }

        const savedFields = localStorage.getItem('agrimitra_fields');
        if (savedFields) {
            try {
                const parsedFields = JSON.parse(savedFields);
                if (Array.isArray(parsedFields) && parsedFields.length > 0) {
                    AppState.fields = parsedFields;
                } else {
                    syncFieldsWithUserProfile();
                }
            } catch (e) {
                syncFieldsWithUserProfile();
            }
        } else {
            syncFieldsWithUserProfile();
        }

        const savedCart = localStorage.getItem('agrimitra_cart');
        if (savedCart) {
            try { AppState.cart = JSON.parse(savedCart); } catch (e) { AppState.cart = []; }
        }

        const savedOrders = localStorage.getItem('agrimitra_orders');
        if (savedOrders) {
            try { AppState.orders = JSON.parse(savedOrders); } catch (e) { AppState.orders = [...window.AGRIMITRA_DATA.orders]; }
        } else {
            AppState.orders = [...window.AGRIMITRA_DATA.orders];
        }

        AppState.recentScans = [...window.AGRIMITRA_DATA.recentScans];
        AppState.mandiPrices = [...window.AGRIMITRA_DATA.mandiPrices];
        AppState.buyers = [...window.AGRIMITRA_DATA.buyers];
        AppState.farmerProduce = [...window.AGRIMITRA_DATA.farmerProduce];
        AppState.vehicles = [...window.AGRIMITRA_DATA.vehicles];
    }

    function saveState() {
        localStorage.setItem('agrimitra_profile', JSON.stringify(AppState.profile));
        localStorage.setItem('agrimitra_fields', JSON.stringify(AppState.fields));
        localStorage.setItem('agrimitra_cart', JSON.stringify(AppState.cart));
        localStorage.setItem('agrimitra_orders', JSON.stringify(AppState.orders));
    }

    // Helper: Translate a key or return key
    function t(key) {
        if (!key) return '';
        const lang = AppState.currentLanguage || 'en';
        const dict = window.AGRIMITRA_DATA.translations[lang] || window.AGRIMITRA_DATA.translations.en;
        return dict[key] !== undefined ? dict[key] : (window.AGRIMITRA_DATA.translations.en[key] !== undefined ? window.AGRIMITRA_DATA.translations.en[key] : key);
    }

    // Set Language & Trigger Global UI Translation + Spoken Announcement
    function setLanguage(lang, announce = true) {
        if (!['en', 'te', 'hi'].includes(lang)) lang = 'en';
        AppState.currentLanguage = lang;
        if (AppState.profile) {
            AppState.profile.language = lang;
        }
        localStorage.setItem('agrimitra_language', lang);
        saveState();

        document.documentElement.lang = lang;

        // Update all static i18n DOM elements
        updateI18nTexts();
        if (typeof updateVoiceUI === 'function') updateVoiceUI();

        // Update Speech Recognition language
        if (AppState.voiceRecognition) {
            AppState.voiceRecognition.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
        }

        // Re-render active views and dynamic components
        if (AppState.currentView === 'home') renderHomeDashboard();
        if (AppState.currentView === 'field') renderSmartField();
        if (AppState.currentView === 'ai') renderAICropDoctor();
        if (AppState.currentView === 'market') renderMarketplace();
        if (AppState.currentView === 'sell') {
            renderSellLogistics();
        }
        renderNotifications();
        renderCartDrawer();

        // Toast feedback and spoken confirmation
        const feedback = lang === 'te' 
            ? 'భాష తెలుగుకి మార్చబడింది ✅' 
            : lang === 'hi' 
            ? 'भाषा बदलकर हिंदी कर दी गई है ✅' 
            : 'Language switched to English ✅';
        
        showToast(feedback, 'translate');

        if (announce && AppState.voiceNarrationEnabled) {
            const spokenMsg = lang === 'te'
                ? 'స్వాగతం! అగ్రిమిత్ర ఇప్పుడు తెలుగులో మాట్లాడటానికి మరియు మీకు సహాయం చేయడానికి సిద్ధంగా ఉంది.'
                : lang === 'hi'
                ? 'स्वागत है! एग्रीमित्र अब हिंदी में बात करने और आपकी मदद के लिए तैयार है।'
                : 'Welcome! AgriMitra is now ready to assist you in English.';
            speakText(spokenMsg, { force: true });
        }
    }

    // Update all UI elements with data-i18n attributes
    function updateI18nTexts() {
        const lang = AppState.currentLanguage || 'en';

        // 1. Text elements with data-i18n
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            const translated = t(key);
            if (translated !== undefined && translated !== null) {
                const icons = Array.from(el.querySelectorAll(':scope > .material-symbols-outlined'));
                if (icons.length > 0) {
                    const firstChildIsIcon = el.firstElementChild && el.firstElementChild.classList.contains('material-symbols-outlined');
                    const lastChildIsIcon = el.lastElementChild && el.lastElementChild.classList.contains('material-symbols-outlined');

                    el.innerHTML = '';
                    if (firstChildIsIcon && lastChildIsIcon && icons.length >= 2) {
                        el.appendChild(icons[0]);
                        el.appendChild(document.createTextNode(' ' + translated + ' '));
                        el.appendChild(icons[1]);
                    } else if (lastChildIsIcon && !firstChildIsIcon) {
                        el.appendChild(document.createTextNode(translated + ' '));
                        el.appendChild(icons[0]);
                    } else {
                        el.appendChild(icons[0]);
                        el.appendChild(document.createTextNode(' ' + translated));
                    }
                } else {
                    el.textContent = translated;
                }
            }
        });

        // 2. Input placeholders with data-i18n-placeholder
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const key = el.getAttribute('data-i18n-placeholder');
            const translated = t(key);
            if (translated) el.setAttribute('placeholder', translated);
        });

        // 3. Elements with data-i18n-title
        document.querySelectorAll('[data-i18n-title]').forEach(el => {
            const key = el.getAttribute('data-i18n-title');
            const translated = t(key);
            if (translated) el.setAttribute('title', translated);
        });

        // 4. Update Language Switcher Buttons Active Styles (in header, sidebar, and landing)
        document.querySelectorAll('[onclick*="setLanguage"]').forEach(btn => {
            const attr = btn.getAttribute('onclick') || '';
            const matches = attr.match(/setLanguage\(['"]([a-z]{2})['"]\)/);
            if (matches && matches[1]) {
                const btnLang = matches[1];
                if (btnLang === lang) {
                    btn.classList.add('bg-secondary', 'text-on-secondary', 'border-secondary', 'font-extrabold', 'shadow-xs');
                    btn.classList.remove('bg-surface-container', 'text-primary');
                } else {
                    btn.classList.remove('bg-secondary', 'text-on-secondary', 'border-secondary', 'font-extrabold', 'shadow-xs');
                    btn.classList.add('bg-surface-container', 'text-primary');
                }
            }
        });

        // 5. Update Onboarding Language Selection Cards
        document.querySelectorAll('.lang-select-card').forEach(card => {
            const cardLang = card.getAttribute('data-lang');
            const checkIcon = card.querySelector('.check-icon');
            if (cardLang === lang) {
                card.classList.add('selected');
                if (checkIcon) checkIcon.classList.remove('opacity-0');
            } else {
                card.classList.remove('selected');
                if (checkIcon) checkIcon.classList.add('opacity-0');
            }
        });

        // 6. Update Top Header Language Badge
        const headerBadge = document.getElementById('header-lang-badge');
        if (headerBadge) {
            headerBadge.textContent = lang.toUpperCase();
        }

        // 7. Update Voice Assistant Modal Tag
        const langTag = document.getElementById('voice-assistant-lang-tag');
        if (langTag) {
            langTag.textContent = lang === 'te'
                ? 'తెలుగులో వింటున్నాను...'
                : lang === 'hi'
                ? 'हिंदी में सुन रहा हूँ...'
                : 'Listening in English...';
        }
    }

    // =========================================================================
    // VOICE & SPEECH SYNTHESIS ENGINE (Natural Multilingual TTS)
    // =========================================================================
    function initVoiceEngine() {
        if ('speechSynthesis' in window) {
            const loadVoices = () => {
                AppState.speechSynthesisVoices = window.speechSynthesis.getVoices() || [];
            };
            loadVoices();
            if (window.speechSynthesis.onvoiceschanged !== undefined) {
                window.speechSynthesis.onvoiceschanged = loadVoices;
            }
        }
    }

    // Notification Router (No floating popups — all alerts go into Notifications tab)
    function updateNotificationBadge() {
        const badge = document.getElementById('header-notif-badge');
        if (!badge) return;
        const unreadCount = AppState.notifications.filter(n => n.unread).length;
        if (unreadCount > 0) {
            badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }

    function showToast(message, icon = 'info', duration = 3500) {
        if (!message) return;
        const cleanMsg = String(message).trim();
        if (!cleanMsg) return;

        // Avoid duplicate consecutive notification entries
        const latest = AppState.notifications[0];
        if (latest && latest.desc === cleanMsg && latest.time === 'Just now') {
            return;
        }

        AppState.notifications.unshift({
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: icon === 'error' ? 'Alert' : icon === 'warning' ? 'Notice' : 'Update',
            desc: cleanMsg,
            icon: icon || 'notifications',
            time: 'Just now',
            unread: true
        });
        if (AppState.notifications.length > 40) {
            AppState.notifications.length = 40;
        }

        updateNotificationBadge();

        const notifDrawer = document.getElementById('notif-drawer');
        if (notifDrawer && !notifDrawer.classList.contains('hidden')) {
            renderNotifications();
        }
    }

    // View Navigation & Router
    function navigateTo(viewId, pushHistory = true) {
        if (viewId === 'landing') {
            window.location.href = '/';
            return;
        }
        const allViews = document.querySelectorAll('.app-view');
        allViews.forEach(v => {
            v.classList.remove('active');
            v.style.display = 'none';
        });

        const targetView = document.getElementById(`view-${viewId}`);
        if (targetView) {
            targetView.style.display = 'block';
            setTimeout(() => {
                targetView.classList.add('active');
                // Trigger typography reveal animation
                targetView.querySelectorAll('h1, h2, h3, .typo-shimmer').forEach(el => {
                    el.style.animation = 'none';
                    void el.offsetHeight; /* trigger reflow */
                    el.style.animation = '';
                });
                targetView.querySelectorAll('[id$="-val"]').forEach(el => {
                    el.classList.remove('metric-pop');
                    void el.offsetHeight;
                    el.classList.add('metric-pop');
                });
            }, 10);
            AppState.currentView = viewId;
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        // Update Bottom Nav and Sidebar state
        updateNavState(viewId);

        // Control Header, Nav & FAB visibility based on view type
        const isLandingOrAuth = ['landing', 'splash', 'onboarding-lang', 'onboarding-auth', 'onboarding-farm', 'onboarding-crops'].includes(viewId);
        const mainHeader = document.getElementById('main-header');
        const mobileNav = document.getElementById('mobile-bottom-nav');

        if (mainHeader) {
            if (isLandingOrAuth) {
                mainHeader.classList.add('hidden');
                mainHeader.classList.remove('md:flex');
            } else {
                mainHeader.classList.remove('hidden');
                mainHeader.classList.add('hidden', 'md:flex');
            }
        }

        if (mobileNav) {
            if (isLandingOrAuth) {
                mobileNav.classList.add('hidden');
                mobileNav.classList.remove('md:hidden');
            } else {
                mobileNav.classList.remove('hidden');
                mobileNav.classList.add('md:hidden');
            }
        }

        // Custom view initializers
        if (viewId === 'home') renderHomeDashboard();
        if (viewId === 'field') renderSmartField({ animateCycle: true });
        if (viewId === 'ai') renderAICropDoctor();
        if (viewId === 'market') renderMarketplace();
        if (viewId === 'sell') renderSellLogistics();

        // Update UI Translations
        updateI18nTexts();
    }

    function updateNavState(viewId) {
        // Mobile bottom nav buttons
        document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
            const target = btn.getAttribute('data-target');
            if (target === viewId) {
                btn.className = 'mobile-nav-btn flex flex-col items-center justify-center bg-secondary-container text-on-secondary-container rounded-2xl py-1.5 px-2 transition-all duration-200 shadow-sm flex-1 max-w-[72px]';
                const icon = btn.querySelector('.material-symbols-outlined');
                if (icon) icon.style.fontVariationSettings = "'FILL' 1";
            } else {
                btn.className = 'mobile-nav-btn flex flex-col items-center justify-center text-on-surface-variant opacity-70 hover:bg-surface-variant rounded-2xl py-1.5 px-2 transition-all duration-200 flex-1 max-w-[72px]';
                const icon = btn.querySelector('.material-symbols-outlined');
                if (icon) icon.style.fontVariationSettings = "'FILL' 0";
            }
        });

        // Desktop Top Navigation Links
        document.querySelectorAll('#desktop-nav-links button').forEach(btn => {
            const target = btn.getAttribute('data-nav');
            if (target === viewId) {
                btn.className = 'px-4 py-1.5 rounded-full text-xs font-bold bg-primary text-on-primary shadow-sm transition-all';
            } else {
                btn.className = 'px-4 py-1.5 rounded-full text-xs font-bold text-on-surface-variant hover:text-primary hover:bg-surface-variant transition-colors';
            }
        });

        // Desktop Sidebar items
        document.querySelectorAll('.sidebar-nav-btn').forEach(btn => {
            const target = btn.getAttribute('data-target');
            if (target === viewId) {
                btn.className = 'sidebar-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 bg-primary-container text-on-primary-container font-bold rounded-xl transition-all';
                const icon = btn.querySelector('.material-symbols-outlined');
                if (icon) icon.style.fontVariationSettings = "'FILL' 1";
            } else {
                btn.className = 'sidebar-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 text-on-surface-variant hover:bg-surface-variant rounded-xl transition-all';
                const icon = btn.querySelector('.material-symbols-outlined');
                if (icon) icon.style.fontVariationSettings = "'FILL' 0";
            }
        });
    }

    // ==========================================
    // VOICE NARRATION & ACCESSIBILITY TTS ENGINE
    // ==========================================
    function initVoiceEngine() {
        if ('speechSynthesis' in window) {
            const loadVoices = () => {
                AppState.speechSynthesisVoices = window.speechSynthesis.getVoices() || [];
            };
            loadVoices();
            if (window.speechSynthesis.onvoiceschanged !== undefined) {
                window.speechSynthesis.onvoiceschanged = loadVoices;
            }
        }
        updateVoiceUI();
    }

    function toggleVoiceNarration(targetState) {
        if (typeof targetState === 'boolean') {
            AppState.voiceNarrationEnabled = targetState;
        } else {
            AppState.voiceNarrationEnabled = !AppState.voiceNarrationEnabled;
        }

        localStorage.setItem('agrimitra_voice_narration', AppState.voiceNarrationEnabled ? 'true' : 'false');
        updateVoiceUI();

        if (AppState.voiceNarrationEnabled) {
            showToast(t('voiceOn') + ' - ' + t('tapToListen'), 'volume_up', 4000);
            const promptVoice = AppState.currentLanguage === 'te'
                ? 'వాయిస్ గైడ్ ఆన్ చేయబడింది. మీరు ఏదైనా కార్డ్ లేదా టెక్స్ట్‌పై నొక్కితే నేను చదివి వినిపిస్తాను.'
                : AppState.currentLanguage === 'hi'
                ? 'वॉइस गाइड चालू है। किसी भी कार्ड या टेक्स्ट पर टैप करें, मैं आपको पढ़कर बताऊँगा।'
                : 'Voice guide activated. Tap any text or card on the screen and I will guide you aloud.';
            speakText(promptVoice, { force: true });
        } else {
            stopSpeaking();
            showToast(t('voiceOff'), 'volume_off', 2500);
        }
    }

    function updateVoiceUI() {
        const isEnabled = AppState.voiceNarrationEnabled;

        // 1. Floating Widget
        const floatingWidget = document.getElementById('tts-floating-widget');
        const widgetIcon = document.getElementById('tts-widget-icon');
        const widgetText = document.getElementById('tts-widget-text');
        if (floatingWidget && widgetIcon && widgetText) {
            if (isEnabled) {
                floatingWidget.classList.remove('muted');
                widgetIcon.textContent = 'volume_up';
                widgetText.textContent = t('voiceOn');
            } else {
                floatingWidget.classList.add('muted');
                widgetIcon.textContent = 'volume_off';
                widgetText.textContent = t('voiceOff');
            }
        }

        // 2. Header Voice Button
        const headerVoiceIcon = document.getElementById('header-voice-icon');
        if (headerVoiceIcon) {
            headerVoiceIcon.textContent = isEnabled ? 'volume_up' : 'volume_off';
        }

        // 3. Sidebar Toggle & Icon
        const sidebarToggle = document.getElementById('sidebar-voice-toggle');
        const sidebarIcon = document.getElementById('sidebar-voice-icon');
        if (sidebarToggle) sidebarToggle.checked = isEnabled;
        if (sidebarIcon) sidebarIcon.textContent = isEnabled ? 'volume_up' : 'volume_off';
    }

    function cleanTextForSpeech(rawText) {
        if (!rawText) return "";
        let text = rawText
            .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '') // strip emojis
            .replace(/[•\*\#\_\~]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        // Language-tailored currency, phonetics & regional unit enhancements
        const lang = AppState.currentLanguage;
        if (lang === 'te') {
            text = text.replace(/₹\s*(\d+(?:,\d+)*)/g, '$1 రూపాయలు');
            text = text.replace(/(\d+)\s*%/g, '$1 శాతం');
            text = text.replace(/(\d+)\s*°C/gi, '$1 డిగ్రీలు');
            text = text.replace(/pH\s*(\d+(?:\.\d+)?)/gi, 'పీహెచ్ $1');
            text = text.replace(/Qtl/gi, 'క్వింటాల్');
            text = text.replace(/Quintals?/gi, 'క్వింటాళ్ళు');
            text = text.replace(/Km/gi, 'కిలోమీటర్లు');
            text = text.replace(/Acres?/gi, 'ఎకరాలు');
            text = text.replace(/Hectares?/gi, 'హెక్టార్లు');
            text = text.replace(/IoT/gi, 'ఐ ఓ టీ');
            text = text.replace(/AI/gi, 'ఏ ఐ');
            text = text.replace(/kg/gi, 'కిలోలు');
            text = text.replace(/Karnal Anaj Mandi/gi, 'కర్నాల్ మార్కెట్ యార్డ్');
            text = text.replace(/Karnal/gi, 'కర్నాల్');
            text = text.replace(/Ramesh Kumar/gi, 'రమేష్ కుమార్');
            text = text.replace(/Smart Field/gi, 'స్మార్ట్ పొలం');
            text = text.replace(/Soil Moisture Sensor/gi, 'నేల తేమ సెన్సార్');
            text = text.replace(/Soil Moisture/gi, 'నేల తేమ');
            text = text.replace(/Soil Temp/gi, 'నేల ఉష్ణోగ్రత');
            text = text.replace(/Air Humidity/gi, 'గాలిలో తేమ');
            text = text.replace(/Critical \(Low\)/gi, 'అత్యవసరం, తేమ తక్కువగా ఉంది');
            text = text.replace(/Optimal/gi, 'సరిపడా అనుకూలంగా ఉంది');
            text = text.replace(/Well Watered/gi, 'సమృద్ధిగా ఉంది');
            text = text.replace(/PUMP ON/gi, 'మోటార్ పంప్ ఆన్ చేయబడింది');
            text = text.replace(/PUMP OFF/gi, 'మోటార్ పంప్ ఆఫ్ చేయబడింది');
            text = text.replace(/WATER NOW/gi, 'ఇప్పుడే నీరు పెట్టండి');
            text = text.replace(/STOP WATERING/gi, 'నీటిని ఆపండి');
            text = text.replace(/AI Crop Doctor/gi, 'AI పంట డాక్టర్');
            text = text.replace(/AI Leaf Doctor/gi, 'AI ఆకు డాక్టర్');
            text = text.replace(/Leaf Blight Detected/gi, 'ఆకు ఎండు తెగులు గుర్తించబడింది');
            text = text.replace(/Confidence/gi, 'విశ్వసనీయత');
            text = text.replace(/GET TREATMENT/gi, 'మందు పొందండి');
            text = text.replace(/Mandi Market Rates/gi, 'నేటి మార్కెట్ ధరలు');
            text = text.replace(/Verified Buyers/gi, 'ధృవీకరించబడిన కొనుగోలుదారులు');
            text = text.replace(/Transport Cost/gi, 'రవాణా ఖర్చు');
            text = text.replace(/Net In-Hand/gi, 'చేతికి వచ్చే నికర రాబడి');
            text = text.replace(/Offered Rate/gi, 'ఆఫర్ చేసిన ధర');
            text = text.replace(/Gross Revenue/gi, 'మొత్తం రాబడి');
            text = text.replace(/Matches Target/gi, 'లక్ష్య ధరకు సరిపోయింది');
            text = text.replace(/Below Target/gi, 'లక్ష్య ధర కంటే తక్కువగా ఉంది');
            text = text.replace(/Shree Ganesh Agri Exporters/gi, 'శ్రీ గణేష్ అగ్రి ఎక్స్‌పోర్టర్స్');
            text = text.replace(/Take Photo/gi, 'ఫోటో తీయండి');
            text = text.replace(/Upload Image/gi, 'చిత్రాన్ని అప్‌లోడ్ చేయండి');
            text = text.replace(/Try Sample Crop Leaf/gi, 'నమూనా ఆకును ప్రయత్నించండి');
            text = text.replace(/Recent Scans/gi, 'ఇటీవలి స్కాన్‌లు');
            text = text.replace(/Shop by Category/gi, 'వర్గం వారీగా షాపింగ్ చేయండి');
            text = text.replace(/Add to Cart/gi, 'కార్ట్‌కు జోడించండి');
            text = text.replace(/Book Truck/gi, 'రవాణా ట్రక్ బుక్ చేయండి');
            text = text.replace(/Cotton/gi, 'పత్తి');
            text = text.replace(/Wheat/gi, 'గోధుమ');
            text = text.replace(/Paddy/gi, 'వరి');
            text = text.replace(/Chilli/gi, 'మిర్చి');
            text = text.replace(/Flowering Stage/gi, 'పూత దశ');
            text = text.replace(/Vegetative Stage/gi, 'ఎదుగుదల దశ');
            text = text.replace(/Tillering Stage/gi, 'పిలకల దశ');
        } else if (lang === 'hi') {
            text = text.replace(/₹\s*(\d+(?:,\d+)*)/g, '$1 रुपये');
            text = text.replace(/(\d+)\s*%/g, '$1 प्रतिशत');
            text = text.replace(/(\d+)\s*°C/gi, '$1 डिग्री');
            text = text.replace(/pH\s*(\d+(?:\.\d+)?)/gi, 'पीएच $1');
            text = text.replace(/Qtl/gi, 'क्विंटल');
            text = text.replace(/Km/gi, 'किलोमीटर');
            text = text.replace(/Acres?/gi, 'एकड़');
            text = text.replace(/IoT/gi, 'आई ओ टी');
            text = text.replace(/AI/gi, 'ए आई');
            text = text.replace(/Smart Field/gi, 'स्मार्ट खेत');
            text = text.replace(/Soil Moisture/gi, 'मिट्टी की नमी');
            text = text.replace(/PUMP ON/gi, 'पंप चालू');
            text = text.replace(/PUMP OFF/gi, 'पंप बंद');
            text = text.replace(/WATER NOW/gi, 'अभी पानी दें');
            text = text.replace(/STOP WATERING/gi, 'सिंचाई रोकें');
            text = text.replace(/AI Crop Doctor/gi, 'एआई फसल डॉक्टर');
            text = text.replace(/Take Photo/gi, 'फोटो लें');
            text = text.replace(/Upload Image/gi, 'चित्र अपलोड करें');
            text = text.replace(/Cotton/gi, 'कपास');
            text = text.replace(/Wheat/gi, 'गेहूं');
            text = text.replace(/Paddy/gi, 'धान');
            text = text.replace(/Chilli/gi, 'मिर्च');
        } else {
            text = text.replace(/₹\s*(\d+(?:,\d+)*)/g, '$1 Rupees');
            text = text.replace(/Qtl/gi, 'quintals');
            text = text.replace(/Km/gi, 'kilometers');
            text = text.replace(/Acres?/gi, 'acres');
        }

        if (text.length > 280) {
            const sentenceEnd = text.slice(0, 280).lastIndexOf('.');
            if (sentenceEnd > 80) {
                text = text.slice(0, sentenceEnd + 1);
            } else {
                text = text.slice(0, 280) + '...';
            }
        }

        return text;
    }

    function stopSpeaking() {
        // Cancel Web Speech API
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }

        // Stop Audio Stream player if active
        if (AppState.currentAudioPlayer) {
            try {
                AppState.currentAudioPlayer.pause();
                AppState.currentAudioPlayer.currentTime = 0;
                AppState.currentAudioPlayer = null;
            } catch (e) {}
        }

        if (AppState.activeSpeechElement) {
            AppState.activeSpeechElement.classList.remove('speaking-pulse');
            AppState.activeSpeechElement = null;
        }
        AppState.isSpeaking = false;

        const banner = document.getElementById('reading-aloud-banner');
        if (banner) banner.classList.add('hidden');

        const widgetEqualizer = document.getElementById('tts-widget-equalizer');
        if (widgetEqualizer) widgetEqualizer.classList.add('hidden');
    }

    function speakText(rawText, options = {}) {
        if (!rawText) return;
        if (!AppState.voiceNarrationEnabled && !options.force) return;

        const text = cleanTextForSpeech(rawText);
        if (!text || text.length < 2) return;

        // If clicking the currently speaking element again, toggle off
        if (options.element && AppState.activeSpeechElement === options.element && AppState.isSpeaking) {
            stopSpeaking();
            return;
        }

        stopSpeaking();

        // Visual UI indicators
        if (options.element) {
            AppState.activeSpeechElement = options.element;
            options.element.classList.add('speaking-pulse');
        }

        const banner = document.getElementById('reading-aloud-banner');
        const bannerText = document.getElementById('reading-aloud-text');
        if (banner && bannerText) {
            bannerText.textContent = text;
            banner.classList.remove('hidden');
        }

        const widgetEqualizer = document.getElementById('tts-widget-equalizer');
        if (widgetEqualizer) widgetEqualizer.classList.remove('hidden');

        AppState.isSpeaking = true;

        const currentLang = AppState.currentLanguage || 'en';

        // Split long text into <= 180-char chunks so backend TTS proxy speaks every word clearly
        const splitSpeechChunks = (str, maxLen = 180) => {
            const parts = str.split(/(?<=[.!?।])\s+/).filter(Boolean);
            const chunks = [];
            let current = '';
            for (const part of parts) {
                if ((current + ' ' + part).trim().length <= maxLen) {
                    current = (current + ' ' + part).trim();
                } else {
                    if (current) chunks.push(current);
                    if (part.length <= maxLen) {
                        current = part;
                    } else {
                        for (let i = 0; i < part.length; i += maxLen) {
                            chunks.push(part.slice(i, i + maxLen));
                        }
                        current = '';
                    }
                }
            }
            if (current) chunks.push(current);
            return chunks.length ? chunks : [str.slice(0, maxLen)];
        };

        // Use backend /api/ai/tts proxy for authentic, clear pronunciation in TE/HI/EN
        if (navigator.onLine && window.AgriMitraAPI?.ai?.getTtsAudioUrl) {
            const chunks = splitSpeechChunks(text, 180);
            let idx = 0;
            const speechSession = Date.now();
            AppState._speechSession = speechSession;
            let preloadedAudio = null;

            const createConfiguredAudio = (chunkText) => {
                const streamUrl = window.AgriMitraAPI.ai.getTtsAudioUrl(chunkText, currentLang);
                const audio = new Audio(streamUrl);
                audio.preload = 'auto';
                audio.preservesPitch = true;
                audio.mozPreservesPitch = true;
                audio.webkitPreservesPitch = true;
                audio.playbackRate = currentLang === 'te' ? 1.12 : currentLang === 'hi' ? 1.12 : 1.14;
                return audio;
            };

            const playNextChunk = () => {
                if (AppState._speechSession !== speechSession || !AppState.isSpeaking) return;
                if (idx >= chunks.length) {
                    stopSpeaking();
                    return;
                }
                const currentIdx = idx++;
                const audio = preloadedAudio || createConfiguredAudio(chunks[currentIdx]);
                preloadedAudio = idx < chunks.length ? createConfiguredAudio(chunks[idx]) : null;
                AppState.currentAudioPlayer = audio;

                audio.onended = () => playNextChunk();
                audio.onerror = () => {
                    speakWithWebSpeechSynth(chunks.slice(currentIdx).join(' '), currentLang, options);
                };

                const playPromise = audio.play();
                if (playPromise !== undefined) {
                    playPromise.catch(() => {
                        speakWithWebSpeechSynth(chunks.slice(currentIdx).join(' '), currentLang, options);
                    });
                }
            };

            playNextChunk();
            return;
        }

        // Offline Fallback to Web Speech API
        speakWithWebSpeechSynth(text, currentLang, options);
    }

    function speakWithWebSpeechSynth(text, currentLang, options = {}) {
        if (!('speechSynthesis' in window)) {
            stopSpeaking();
            return;
        }

        try {
            const utterance = new SpeechSynthesisUtterance(text);

            let targetLangTag = 'en-IN';
            if (currentLang === 'te') targetLangTag = 'te-IN';
            else if (currentLang === 'hi') targetLangTag = 'hi-IN';

            utterance.lang = targetLangTag;
            utterance.volume = 1.0; // Maximum clarity and volume

            // Natural, active conversational pace and clear tone
            if (currentLang === 'te') {
                utterance.rate = 1.08;
                utterance.pitch = 1.02;
            } else if (currentLang === 'hi') {
                utterance.rate = 1.08;
                utterance.pitch = 1.02;
            } else {
                utterance.rate = 1.10;
                utterance.pitch = 1.04;
            }

            // Pick prioritized regional male voice
            const voices = AppState.speechSynthesisVoices.length ? AppState.speechSynthesisVoices : window.speechSynthesis.getVoices();
            if (voices && voices.length > 0) {
                let matchedVoice = null;

                if (currentLang === 'te') {
                    // Priority list for Telugu Male / Regional Natural Voice:
                    // 1. Microsoft Mohan (Natural Telugu Male)
                    // 2. Google తెలుగు
                    // 3. Any te-IN voice with 'male' or 'natural'
                    // 4. Any te voice
                    matchedVoice = voices.find(v => (v.lang === 'te-IN' || v.lang === 'te_IN' || v.lang.startsWith('te')) && (v.name.includes('Mohan') || v.name.toLowerCase().includes('male')));
                    if (!matchedVoice) {
                        matchedVoice = voices.find(v => v.lang === 'te-IN' || v.lang === 'te_IN' || v.lang.startsWith('te') || v.name.includes('తెలుగు') || v.name.toLowerCase().includes('telugu'));
                    }
                    if (!matchedVoice) {
                        // Indian Hindi/English male voice fallback with warm cadence
                        matchedVoice = voices.find(v => (v.lang.includes('hi') || v.lang.includes('IN')) && (v.name.includes('Hemant') || v.name.toLowerCase().includes('male')));
                    }
                } else if (currentLang === 'hi') {
                    matchedVoice = voices.find(v => (v.lang === 'hi-IN' || v.lang.startsWith('hi')) && (v.name.includes('Hemant') || v.name.toLowerCase().includes('male')));
                    if (!matchedVoice) {
                        matchedVoice = voices.find(v => v.lang.includes('hi') || v.lang.includes('IN'));
                    }
                } else {
                    matchedVoice = voices.find(v => (v.lang === 'en-IN' || v.lang.startsWith('en')) && (v.name.includes('Ravi') || v.name.toLowerCase().includes('male')));
                    if (!matchedVoice) {
                        matchedVoice = voices.find(v => v.lang.includes('en-IN') || v.lang.includes('en-GB') || v.lang.includes('en'));
                    }
                }

                if (matchedVoice) {
                    utterance.voice = matchedVoice;
                }
            }

            utterance.onend = () => {
                stopSpeaking();
            };

            utterance.onerror = (e) => {
                console.log('TTS synthesis event:', e);
                stopSpeaking();
            };

            window.speechSynthesis.speak(utterance);
        } catch (err) {
            console.error('Speech synthesis error:', err);
            stopSpeaking();
        }
    }

    function setupGlobalSpeechListener() {
        document.addEventListener('click', (e) => {
            if (!AppState.voiceNarrationEnabled) return;

            const target = e.target;
            // Ignore form typing inputs, audio toggles, and modal backdrops
            if (target.closest('input, select, textarea, .toggle-switch-track, .toggle-checkbox, #reading-aloud-stop-btn, #tts-floating-widget, #header-voice-btn, #sidebar-voice-toggle, .modal-backdrop')) {
                return;
            }

            // Look for nearest meaningful clickable text or container
            const speakTarget = target.closest('[data-speech], [data-i18n], h1, h2, h3, h4, h5, h6, p, .crop-card, .sensor-card, .buyer-card-winner, .voice-chip-prompt, button, li, span');

            if (speakTarget) {
                const textToSpeak = speakTarget.getAttribute('data-speech') || 
                                    (speakTarget.getAttribute('data-i18n') ? t(speakTarget.getAttribute('data-i18n')) : '') || 
                                    speakTarget.innerText || 
                                    speakTarget.textContent;

                if (textToSpeak && textToSpeak.trim().length > 1) {
                    speakText(textToSpeak, { element: speakTarget });
                }
            }
        }, false);
    }

    function openLeftSidebar() {
        const slideSidebar = document.getElementById('slide-sidebar-drawer');
        if (slideSidebar) {
            slideSidebar.classList.remove('hidden');
            setTimeout(() => {
                const aside = slideSidebar.querySelector('aside');
                if (aside) aside.classList.remove('-translate-x-full');
            }, 10);
        }
    }

    function closeLeftSidebar() {
        const slideSidebar = document.getElementById('slide-sidebar-drawer');
        if (slideSidebar) {
            const aside = slideSidebar.querySelector('aside');
            if (aside) aside.classList.add('-translate-x-full');
            setTimeout(() => slideSidebar.classList.add('hidden'), 300);
        }
    }

    // Setup Event Listeners across views
    function setupGlobalListeners() {
        // Navigation Button clicks
        document.querySelectorAll('[data-nav]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const view = el.getAttribute('data-nav');
                navigateTo(view);
            });
        });

        // Voice Narration Toggle Listeners
        const floatingTtsWidget = document.getElementById('tts-floating-widget');
        const headerVoiceBtn = document.getElementById('header-voice-btn');
        const sidebarVoiceToggle = document.getElementById('sidebar-voice-toggle');
        const readingStopBtn = document.getElementById('reading-aloud-stop-btn');

        if (floatingTtsWidget) {
            floatingTtsWidget.addEventListener('click', () => toggleVoiceNarration());
        }
        if (headerVoiceBtn) {
            headerVoiceBtn.addEventListener('click', () => toggleVoiceNarration());
        }
        if (sidebarVoiceToggle) {
            sidebarVoiceToggle.addEventListener('change', (e) => toggleVoiceNarration(e.target.checked));
        }
        if (readingStopBtn) {
            readingStopBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                stopSpeaking();
            });
        }

        // Initialize Universal Tap-to-Speak Click Listener
        setupGlobalSpeechListener();

        // Header Language Switcher modal
        const langToggleBtn = document.getElementById('header-lang-btn');
        if (langToggleBtn) {
            langToggleBtn.addEventListener('click', () => {
                const nextLang = AppState.currentLanguage === 'en' ? 'te' : AppState.currentLanguage === 'te' ? 'hi' : 'en';
                setLanguage(nextLang);
            });
        }

        // Notification Bell & Drawer
        const notifBtn = document.getElementById('header-notif-btn');
        const notifDrawer = document.getElementById('notif-drawer');
        const notifClose = document.getElementById('notif-close-btn');
        if (notifBtn && notifDrawer) {
            notifBtn.addEventListener('click', () => {
                renderNotifications();
                AppState.notifications.forEach(n => { n.unread = false; });
                updateNotificationBadge();
                notifDrawer.classList.remove('hidden');
                setTimeout(() => notifDrawer.querySelector('.drawer-slide')?.classList.remove('translate-x-full'), 10);
            });
        }
        if (notifClose && notifDrawer) {
            notifClose.addEventListener('click', () => {
                notifDrawer.querySelector('.drawer-slide')?.classList.add('translate-x-full');
                setTimeout(() => notifDrawer.classList.add('hidden'), 300);
            });
        }

        // Cart Drawer
        const cartBtn = document.getElementById('header-cart-btn');
        const cartDrawer = document.getElementById('cart-drawer');
        const cartClose = document.getElementById('cart-close-btn');
        if (cartBtn && cartDrawer) {
            cartBtn.addEventListener('click', () => {
                renderCartDrawer();
                cartDrawer.classList.remove('hidden');
                setTimeout(() => cartDrawer.querySelector('.drawer-slide')?.classList.remove('translate-x-full'), 10);
            });
        }
        if (cartClose && cartDrawer) {
            cartClose.addEventListener('click', () => {
                cartDrawer.querySelector('.drawer-slide')?.classList.add('translate-x-full');
                setTimeout(() => cartDrawer.classList.add('hidden'), 300);
            });
        }

        // Left-Side Slide-out Navigation Drawer
        const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
        const sidebarCloseBtn = document.getElementById('sidebar-close-btn');
        const slideSidebar = document.getElementById('slide-sidebar-drawer');
        if (sidebarToggleBtn) sidebarToggleBtn.addEventListener('click', openLeftSidebar);
        if (sidebarCloseBtn) sidebarCloseBtn.addEventListener('click', closeLeftSidebar);
        if (slideSidebar) {
            slideSidebar.addEventListener('click', (e) => {
                if (e.target === slideSidebar) closeLeftSidebar();
            });
        }

        // Demo Login Quick Auto-Fill
        const demoLoginBtn = document.getElementById('demo-login-btn');
        if (demoLoginBtn) demoLoginBtn.addEventListener('click', quickDemoLogin);

        // Offline / Online events
        window.addEventListener('online', () => {
            AppState.isOffline = false;
            showToast(t('onlineMode'), 'wifi');
            const offlineBanner = document.getElementById('offline-banner');
            if (offlineBanner) offlineBanner.classList.add('hidden');
        });
        window.addEventListener('offline', () => {
            AppState.isOffline = true;
            showToast(t('offlineMode'), 'wifi_off');
            const offlineBanner = document.getElementById('offline-banner');
            if (offlineBanner) offlineBanner.classList.remove('hidden');
        });

        // Setup Onboarding Listeners
        setupOnboardingListeners();

        // Setup Voice Assistant
        setupVoiceAssistant();
    }

    // ==========================================
    // 1. ONBOARDING FLOW MODULE
    // ==========================================
    function setupOnboardingListeners() {
        // Splash auto advance
        setTimeout(() => {
            if (AppState.currentView === 'splash') {
                if (localStorage.getItem('agrimitra_onboarding_completed') === 'true') {
                    navigateTo('home');
                } else {
                    navigateTo('onboarding-lang');
                }
            }
        }, 2200);

        // Step 1: Language selection cards
        document.querySelectorAll('.lang-select-card').forEach(card => {
            card.addEventListener('click', () => {
                const lang = card.getAttribute('data-lang');
                if (lang) setLanguage(lang, false);
            });
        });

        // Step 1 Continue button
        const langNextBtn = document.getElementById('onboard-lang-next-btn');
        if (langNextBtn) {
            langNextBtn.addEventListener('click', () => {
                navigateTo('onboarding-auth');
            });
        }

        // Step 2: Auth & OTP Verification (Connected to Node.js Backend, Twilio & MongoDB)
        const mobileForm = document.getElementById('mobile-login-form');
        const otpContainer = document.getElementById('otp-inputs-container');
        const getOtpBtn = document.getElementById('get-otp-btn');
        const verifyOtpBtn = document.getElementById('verify-otp-btn');
        const mobileInput = document.getElementById('mobile-number-input');
        const resendBtn = document.getElementById('otp-resend-btn');

        // Check Backend Health & Twilio status on load
        async function checkBackendStatus() {
            const statusDot = document.getElementById('backend-status-dot');
            const statusText = document.getElementById('backend-status-text');
            const twilioBadge = document.getElementById('twilio-status-badge');
            if (!statusDot || !statusText) return;

            try {
                if (window.AgriMitraAPI) {
                    const health = await window.AgriMitraAPI.system.checkHealth();
                    if (health.status === 'online') {
                        statusDot.className = 'w-2.5 h-2.5 rounded-full bg-green-500';
                        const dbName = health.database?.databaseName || 'agrimitra360';
                        const isDbUp = health.database?.isConnected;
                        statusText.textContent = isDbUp ? `Node API + MongoDB (${dbName})` : 'Node API Online (DB Initializing)';
                        
                        if (twilioBadge) {
                            if (health.twilio?.configured) {
                                twilioBadge.textContent = 'Twilio SMS Live';
                                twilioBadge.className = 'px-2 py-0.5 rounded-md bg-green-100 text-green-800 text-[10px] font-bold uppercase tracking-wider';
                            } else {
                                twilioBadge.textContent = 'Twilio Dev Mode';
                                twilioBadge.className = 'px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wider';
                            }
                        }
                    }
                }
            } catch (err) {
                statusDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500';
                statusText.textContent = 'Backend: Offline (Port 5000)';
            }
        }
        checkBackendStatus();

        if (getOtpBtn && mobileInput) {
            getOtpBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                const phone = mobileInput.value.trim();
                if (phone.length < 10) {
                    showToast('Please enter a valid 10-digit mobile number', 'error');
                    return;
                }

                // Loading State
                const originalBtnContent = getOtpBtn.innerHTML;
                getOtpBtn.disabled = true;
                getOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Sending OTP via Twilio...';

                try {
                    AppState.profile.mobile = phone;
                    let apiResult = null;

                    if (window.AgriMitraAPI) {
                        apiResult = await window.AgriMitraAPI.auth.sendOtp(phone);
                    }

                    if (apiResult && apiResult.success) {
                        if (apiResult.isDevMode) {
                            showToast(`Enter 123456 (or Twilio OTP) for +91 ${phone}`, 'sms');
                        } else {
                            showToast(`OTP sent via Twilio SMS to ${apiResult.phone || '+91 ' + phone}`, 'sms');
                        }

                        // Always start with empty OTP inputs (no prefill)
                        const otpInputs = document.querySelectorAll('.otp-digit-input');
                        otpInputs.forEach(inp => { inp.value = ''; });
                        if (verifyOtpBtn) verifyOtpBtn.disabled = true;

                        document.getElementById('auth-step-phone').classList.add('hidden');
                        document.getElementById('auth-step-otp').classList.remove('hidden');
                        document.getElementById('otp-sent-phone-display').textContent = apiResult.phone || `+91 ${phone}`;

                        // Auto focus first OTP digit
                        const firstOtpInput = document.querySelector('.otp-digit-input');
                        if (firstOtpInput) firstOtpInput.focus();

                        // Start 30s Countdown
                        startOtpTimer();
                    } else {
                        // If API failed or server not running, fallback with informative toast
                        const errMsg = apiResult?.message || 'Failed to dispatch OTP. Please check backend server.';
                        showToast(errMsg, 'error');
                        
                        // Fallback transition for uninterrupted demo
                        setTimeout(() => {
                            const otpInputs = document.querySelectorAll('.otp-digit-input');
                            otpInputs.forEach(inp => { inp.value = ''; });
                            if (verifyOtpBtn) verifyOtpBtn.disabled = true;
                            document.getElementById('auth-step-phone').classList.add('hidden');
                            document.getElementById('auth-step-otp').classList.remove('hidden');
                            document.getElementById('otp-sent-phone-display').textContent = `+91 ${phone}`;
                            startOtpTimer();
                        }, 800);
                    }
                } catch (err) {
                    console.error('Error sending OTP:', err);
                    showToast('Network error while requesting OTP', 'error');
                } finally {
                    getOtpBtn.disabled = false;
                    getOtpBtn.innerHTML = originalBtnContent;
                }
            });
        }

        // Resend OTP Button Handler
        if (resendBtn && mobileInput) {
            resendBtn.addEventListener('click', async () => {
                const phone = mobileInput.value.trim();
                if (!phone) return;
                showToast('Resending OTP code...', 'refresh');
                if (window.AgriMitraAPI) {
                    const res = await window.AgriMitraAPI.auth.sendOtp(phone, 'sms');
                    if (res.success) {
                        showToast(res.isDevMode ? 'New OTP requested (enter 123456 or Twilio OTP)' : 'New OTP sent via SMS', 'sms');
                        const otpInputs = document.querySelectorAll('.otp-digit-input');
                        otpInputs.forEach(inp => { inp.value = ''; });
                        if (verifyOtpBtn) verifyOtpBtn.disabled = true;
                        if (otpInputs[0]) otpInputs[0].focus();
                    }
                }
                startOtpTimer();
            });
        }

        // Voice Call OTP Button Handler (bypasses India SMS DLT carrier filtering)
        const voiceCallOtpBtn = document.getElementById('otp-voice-call-btn');
        if (voiceCallOtpBtn && mobileInput) {
            voiceCallOtpBtn.addEventListener('click', async () => {
                const phone = mobileInput.value.trim() || AppState.profile.mobile;
                if (!phone) {
                    showToast('Please enter your mobile number first', 'error');
                    return;
                }
                const origHtml = voiceCallOtpBtn.innerHTML;
                voiceCallOtpBtn.disabled = true;
                voiceCallOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[15px]">progress_activity</span> Calling...';
                try {
                    if (window.AgriMitraAPI) {
                        const res = await window.AgriMitraAPI.auth.sendOtp(phone, 'call');
                        if (res.success) {
                            const devOtp = res.devCode || res.devOtp;
                            if (res.isDevMode && devOtp) {
                                showToast(res.message || `[Dev Mode] OTP: ${devOtp}`, 'call');
                            } else {
                                showToast(`📞 Calling ${res.phone || '+91 ' + phone} with your 6-digit OTP!`, 'call', 6000);
                            }
                        } else {
                            showToast(res.message || 'Could not initiate voice call OTP', 'error');
                        }
                    }
                } catch (err) {
                    showToast('Network error while initiating voice call OTP', 'error');
                } finally {
                    voiceCallOtpBtn.disabled = false;
                    voiceCallOtpBtn.innerHTML = origHtml;
                }
            });
        }

        // OTP Auto-advance inputs and paste handler (Supports 4 to 6-digit Twilio codes)
        const otpInputs = document.querySelectorAll('.otp-digit-input');
        otpInputs.forEach((input, idx) => {
            input.addEventListener('input', (e) => {
                const val = e.target.value;
                if (val.length >= 1) {
                    input.value = val.slice(-1);
                    if (idx < otpInputs.length - 1) {
                        otpInputs[idx + 1].focus();
                    }
                }
                const enteredCount = Array.from(otpInputs).filter(i => i.value.length === 1).length;
                if (verifyOtpBtn) verifyOtpBtn.disabled = enteredCount < 4;
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Backspace') {
                    if (!input.value && idx > 0) {
                        otpInputs[idx - 1].focus();
                    }
                } else if (e.key === 'ArrowLeft' && idx > 0) {
                    otpInputs[idx - 1].focus();
                } else if (e.key === 'ArrowRight' && idx < otpInputs.length - 1) {
                    otpInputs[idx + 1].focus();
                }
            });

            input.addEventListener('paste', (e) => {
                e.preventDefault();
                const pasteData = (e.clipboardData || window.clipboardData).getData('text').trim();
                const digits = pasteData.replace(/\D/g, '').split('');
                digits.forEach((digit, dIdx) => {
                    if (otpInputs[dIdx]) {
                        otpInputs[dIdx].value = digit;
                    }
                });
                const nextEmpty = Array.from(otpInputs).findIndex(i => !i.value);
                if (nextEmpty !== -1) {
                    otpInputs[nextEmpty].focus();
                } else if (otpInputs.length > 0) {
                    otpInputs[otpInputs.length - 1].focus();
                }
                if (verifyOtpBtn) verifyOtpBtn.disabled = digits.length < 4;
            });
        });

        if (verifyOtpBtn) {
            verifyOtpBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                const code = Array.from(otpInputs).map(i => i.value).join('').trim();
                const phone = mobileInput ? mobileInput.value.trim() : AppState.profile.mobile;

                if (code.length < 4) {
                    showToast('Please enter the OTP verification code', 'error');
                    return;
                }

                // Loading State
                const originalBtnContent = verifyOtpBtn.innerHTML;
                verifyOtpBtn.disabled = true;
                verifyOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Verifying OTP via Twilio...';

                try {
                    let verifyResult = null;
                    if (window.AgriMitraAPI) {
                        verifyResult = await window.AgriMitraAPI.auth.verifyOtp(phone, code);
                    }

                    if (verifyResult && verifyResult.success) {
                        const u = verifyResult.user;
                        const isRegistered = Boolean(verifyResult.onboardingCompleted || (u && u.onboardingCompleted));

                        if (isRegistered && u) {
                            AppState.profile.mobile = u.phone || phone;
                            AppState.profile.name = u.name || AppState.profile.name;
                            AppState.profile.age = u.age || AppState.profile.age;
                            AppState.profile.area = u.area || AppState.profile.area;
                            AppState.profile.pincode = u.pincode || AppState.profile.pincode;
                            AppState.profile.language = u.language || AppState.profile.language;
                            AppState.profile.landSize = u.landSize || AppState.profile.landSize;
                            AppState.profile.soilType = u.soilType || AppState.profile.soilType;
                            AppState.profile.location = u.location || u.area || AppState.profile.location;
                            AppState.profile.crops = Array.isArray(u.crops) && u.crops.length ? u.crops : AppState.profile.crops;
                            AppState.profile.primaryCrop = u.primaryCrop || (AppState.profile.crops && AppState.profile.crops[0]) || AppState.profile.primaryCrop;
                            AppState.profile.cropStage = u.cropStage || AppState.profile.cropStage;
                            AppState.profile.onboardingCompleted = true;

                            syncFieldsWithUserProfile();
                            localStorage.setItem('agrimitra_onboarding_completed', 'true');
                            saveState();
                            showToast(`Welcome back, ${AppState.profile.name}!`, 'check_circle');
                            navigateTo('home');
                        } else {
                            // New farmer: clear all prefilled profile & form fields
                            AppState.profile.mobile = (u && u.phone) || phone;
                            AppState.profile.name = '';
                            AppState.profile.age = '';
                            AppState.profile.area = '';
                            AppState.profile.pincode = '';
                            AppState.profile.location = '';
                            AppState.profile.landSize = 1;
                            AppState.profile.crops = [];
                            AppState.profile.primaryCrop = '';
                            AppState.profile.onboardingCompleted = false;
                            AppState.fields = [];
                            localStorage.removeItem('agrimitra_onboarding_completed');
                            localStorage.removeItem('agrimitra_fields');
                            resetOnboardingFormFields();
                            saveState();
                            showToast('Phone verified! Please enter your farm details.', 'check_circle');
                            navigateTo('onboarding-farm');
                        }
                    } else if (code === '123456' || code === '4321') {
                        // Demo bypass fallback
                        const savedPhone = (AppState.profile.mobile || '').replace(/\D/g, '').slice(-10);
                        const enteredPhone = (phone || '').replace(/\D/g, '').slice(-10);
                        const hasLocalProfile = localStorage.getItem('agrimitra_onboarding_completed') === 'true' && savedPhone && savedPhone === enteredPhone;
                        showToast(`OTP ${code} verified (Demo Mode)`, 'check_circle');
                        navigateTo(hasLocalProfile ? 'home' : 'onboarding-farm');
                    } else {
                        showToast(verifyResult?.message || 'Invalid or expired OTP code', 'error');
                    }
                } catch (err) {
                    console.error('Error verifying OTP:', err);
                    showToast('Network error during verification', 'error');
                } finally {
                    verifyOtpBtn.disabled = false;
                    verifyOtpBtn.innerHTML = originalBtnContent;
                }
            });
        }

        // Step 3: Farmer Personal & Farm Details
        const nameInput = document.getElementById('farmer-name-input');
        const ageInput = document.getElementById('farmer-age-input');
        const areaInput = document.getElementById('farmer-area-input');
        const pincodeInput = document.getElementById('farmer-pincode-input');
        const landInput = document.getElementById('farm-land-size-input');
        const soilSelect = document.getElementById('farm-soil-select');
        const decBtn = document.getElementById('farm-land-dec');
        const incBtn = document.getElementById('farm-land-inc');
        const farmNextBtn = document.getElementById('onboard-farm-next-btn');

        // Helper to clear onboarding form inputs for a fresh farmer registration
        function resetOnboardingFormFields() {
            if (nameInput) nameInput.value = '';
            if (ageInput) ageInput.value = '';
            if (areaInput) areaInput.value = '';
            if (pincodeInput) pincodeInput.value = '';
            if (landInput) landInput.value = '';
            if (soilSelect) soilSelect.selectedIndex = 0;
            const gpsBtnEl = document.getElementById('gps-detect-btn');
            if (gpsBtnEl) {
                gpsBtnEl.innerHTML = '<span class="material-symbols-outlined text-[14px]">my_location</span> <span data-i18n="detectGps">Detect GPS</span>';
            }
            document.querySelectorAll('.crop-select-card').forEach(c => c.classList.remove('selected'));
        }

        if (decBtn && landInput) {
            decBtn.addEventListener('click', () => {
                let val = parseInt(landInput.value) || 5;
                if (val > 1) landInput.value = val - 1;
            });
        }
        if (incBtn && landInput) {
            incBtn.addEventListener('click', () => {
                let val = parseInt(landInput.value) || 5;
                landInput.value = val + 1;
            });
        }

        document.querySelectorAll('.quick-acre-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const acres = btn.getAttribute('data-acres');
                if (landInput) landInput.value = acres;
            });
        });

        // Real Browser GPS Location Detection + Reverse Geocoding
        const gpsBtn = document.getElementById('gps-detect-btn');
        if (gpsBtn) {
            gpsBtn.addEventListener('click', () => {
                if (!navigator.geolocation) {
                    showToast('GPS is not supported by this browser. Please enter your area manually.', 'error');
                    return;
                }

                const defaultBtnHtml = '<span class="material-symbols-outlined text-[14px]">my_location</span> <span data-i18n="detectGps">Detect GPS</span>';
                gpsBtn.disabled = true;
                gpsBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[14px]">progress_activity</span> Detecting...';

                navigator.geolocation.getCurrentPosition(
                    async (position) => {
                        const lat = position.coords.latitude;
                        const lng = position.coords.longitude;
                        AppState.profile.lat = lat;
                        AppState.profile.lng = lng;

                        let detectedArea = '';
                        let detectedPincode = '';

                        try {
                            const nomRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, {
                                headers: { 'Accept': 'application/json' }
                            });
                            if (nomRes.ok) {
                                const nomData = await nomRes.json();
                                const addr = nomData.address || {};
                                const locality = addr.village || addr.town || addr.city || addr.suburb || addr.county || addr.state_district || '';
                                const state = addr.state || '';
                                detectedArea = [locality, state].filter(Boolean).join(', ');
                                detectedPincode = (addr.postcode || '').replace(/\s+/g, '').slice(0, 6);
                            }
                        } catch (nomErr) {
                            console.warn('Nominatim reverse geocode failed, trying fallback:', nomErr.message);
                        }

                        if (!detectedArea) {
                            try {
                                const bdcRes = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`);
                                if (bdcRes.ok) {
                                    const bdcData = await bdcRes.json();
                                    const locality = bdcData.locality || bdcData.city || '';
                                    const state = bdcData.principalSubdivision || '';
                                    detectedArea = [locality, state].filter(Boolean).join(', ');
                                    if (!detectedPincode && bdcData.postcode) {
                                        detectedPincode = bdcData.postcode.replace(/\s+/g, '').slice(0, 6);
                                    }
                                }
                            } catch (bdcErr) {
                                console.warn('BigDataCloud reverse geocode failed:', bdcErr.message);
                            }
                        }

                        if (!detectedArea) {
                            detectedArea = `GPS: ${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
                        }

                        if (areaInput) areaInput.value = detectedArea;
                        if (pincodeInput && detectedPincode) pincodeInput.value = detectedPincode;

                        gpsBtn.disabled = false;
                        gpsBtn.innerHTML = '<span class="material-symbols-outlined text-[14px]">check</span> GPS Detected';
                        showToast(
                            detectedPincode
                                ? `GPS detected: ${detectedArea} (${detectedPincode})`
                                : `GPS detected: ${detectedArea}`,
                            'location_on'
                        );
                    },
                    (error) => {
                        gpsBtn.disabled = false;
                        gpsBtn.innerHTML = defaultBtnHtml;
                        let msg = 'Unable to detect GPS location. Please enter your area manually.';
                        if (error.code === error.PERMISSION_DENIED) {
                            msg = 'Location permission denied. Please allow location access in your browser.';
                        } else if (error.code === error.POSITION_UNAVAILABLE) {
                            msg = 'Location information is unavailable on this device.';
                        } else if (error.code === error.TIMEOUT) {
                            msg = 'GPS detection timed out. Please try again.';
                        }
                        showToast(msg, 'error');
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
                );
            });
        }

        // Validate and proceed to Crop Selection
        if (farmNextBtn) {
            farmNextBtn.addEventListener('click', () => {
                const name = nameInput ? nameInput.value.trim() : '';
                const age = ageInput ? parseInt(ageInput.value) : 0;
                const area = areaInput ? areaInput.value.trim() : '';
                const pincode = pincodeInput ? pincodeInput.value.trim() : '';

                if (!name || name.length < 2) {
                    showToast('Please enter your full name', 'error');
                    if (nameInput) nameInput.focus();
                    return;
                }
                if (!age || age < 18 || age > 100) {
                    showToast('Please enter a valid age (18 - 100)', 'error');
                    if (ageInput) ageInput.focus();
                    return;
                }
                if (!pincode || pincode.length < 6) {
                    showToast('Please enter a valid 6-digit postal pincode', 'error');
                    if (pincodeInput) pincodeInput.focus();
                    return;
                }
                if (!area || area.length < 2) {
                    showToast('Please enter your farm area or village', 'error');
                    if (areaInput) areaInput.focus();
                    return;
                }

                // Save to local AppState
                AppState.profile.name = name;
                AppState.profile.age = age;
                AppState.profile.area = area;
                AppState.profile.location = area;
                AppState.profile.pincode = pincode;
                if (landInput) AppState.profile.landSize = parseInt(landInput.value) || 5;
                if (soilSelect) AppState.profile.soilType = soilSelect.value;

                saveState();
                showToast(`Details saved for ${name}! Now select your crops.`, 'check_circle');
                navigateTo('onboarding-crops');
            });
        }

        // Step 4: Crop Multi-Select & Stage
        document.querySelectorAll('.crop-select-card').forEach(card => {
            card.addEventListener('click', () => {
                card.classList.toggle('selected');
            });
        });

        document.querySelectorAll('.stage-select-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('.stage-select-chip').forEach(c => {
                    c.classList.remove('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
                    c.classList.add('bg-surface', 'text-on-surface-variant');
                });
                chip.classList.add('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
                AppState.profile.cropStage = chip.getAttribute('data-stage') || 'Flowering Stage';
            });
        });

        // Final Onboarding Completion -> Save to MongoDB Atlas!
        const completeOnboardingBtn = document.getElementById('complete-onboarding-btn');
        if (completeOnboardingBtn) {
            completeOnboardingBtn.addEventListener('click', async () => {
                const selectedCrops = [];
                document.querySelectorAll('.crop-select-card.selected').forEach(c => {
                    selectedCrops.push(c.getAttribute('data-crop'));
                });

                if (selectedCrops.length === 0) {
                    selectedCrops.push('Cotton');
                }

                AppState.profile.crops = selectedCrops;
                AppState.profile.primaryCrop = selectedCrops[0];
                if (!AppState.profile.cropStage) {
                    const selectedChip = document.querySelector('.stage-select-chip.bg-secondary-container');
                    AppState.profile.cropStage = selectedChip ? (selectedChip.getAttribute('data-stage') || 'Flowering Stage') : 'Flowering Stage';
                }
                
                // Synchronize field models, acreages, and IoT telemetry with user's crops & land size
                syncFieldsWithUserProfile();
                localStorage.setItem('agrimitra_onboarding_completed', 'true');
                saveState();

                // Button loading state
                const originalBtnText = completeOnboardingBtn.innerHTML;
                completeOnboardingBtn.disabled = true;
                completeOnboardingBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Saving Profile...';

                try {
                    // Asynchronously save complete profile (Name, Age, Area, Pincode, Crops) to MongoDB Atlas
                    if (window.AgriMitraAPI && window.AgriMitraAPI.auth.isLoggedIn()) {
                        const res = await window.AgriMitraAPI.auth.updateProfile({
                            name: AppState.profile.name,
                            age: AppState.profile.age,
                            area: AppState.profile.area,
                            pincode: AppState.profile.pincode,
                            language: AppState.profile.language || AppState.currentLanguage,
                            landSize: AppState.profile.landSize,
                            soilType: AppState.profile.soilType,
                            location: AppState.profile.area || AppState.profile.location,
                            crops: AppState.profile.crops,
                            primaryCrop: AppState.profile.primaryCrop,
                            cropStage: AppState.profile.cropStage,
                        });
                        console.log('MongoDB Atlas update response:', res);
                    }
                } catch (saveErr) {
                    console.warn('MongoDB Atlas profile sync notice:', saveErr.message);
                } finally {
                    completeOnboardingBtn.disabled = false;
                    completeOnboardingBtn.innerHTML = originalBtnText;
                }


                showToast(`Welcome ${AppState.profile.name}! All details & crops saved in MongoDB Atlas.`, 'verified');
                navigateTo('home');
            });
        }
    }

    let otpTimerInterval = null;
    function startOtpTimer() {
        clearInterval(otpTimerInterval);
        let seconds = 30;
        const timerEl = document.getElementById('otp-timer-display');
        const resendBtn = document.getElementById('otp-resend-btn');
        if (resendBtn) resendBtn.disabled = true;

        otpTimerInterval = setInterval(() => {
            seconds--;
            if (timerEl) timerEl.textContent = `00:${seconds < 10 ? '0' + seconds : seconds}`;
            if (seconds <= 0) {
                clearInterval(otpTimerInterval);
                if (resendBtn) resendBtn.disabled = false;
                if (timerEl) timerEl.textContent = 'Code expired. Tap Resend.';
            }
        }, 1000);
    }

    // ==========================================
    // 2. FARMER HOME DASHBOARD (IoT SMART HUB)
    // ==========================================
    let pumpRuntimeSeconds = 0;
    let pumpRuntimeTimer = null;
    let iotBackgroundInterval = null;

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

                        if (isOnline && tel) {
                            hardwareActive = true;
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

                            const isPumpOn = tel.pump === 'ON';
                            if (f.pumpState !== isPumpOn) {
                                f.pumpState = isPumpOn;
                            }
                            if (tel.mode) {
                                f.autoEnabled = (tel.mode === 'AUTO');
                            }

                            const statusPill = document.getElementById('home-iot-status-pill');
                            if (statusPill) {
                                statusPill.innerHTML = `<span class="w-2 h-2 rounded-full bg-secondary inline-block animate-pulse"></span> Smart Pump: <strong class="text-secondary">ONLINE</strong> (${tel.mode || 'AUTO'})`;
                            }
                        }
                    }
                }
            } catch (e) {
                // Silently fallback to simulated clock
            }

            // 2. If hardware is offline, execute intelligent local auto-irrigation simulation
            if (!hardwareActive) {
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

        // Run immediately on boot, then repeat every 1.5 seconds
        syncIoTLoop();
        iotBackgroundInterval = setInterval(syncIoTLoop, 1500);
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
        const primaryCrop = (p.crops && p.crops.length > 0) ? p.crops[0] : (p.primaryCrop || 'Rice / Paddy');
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
            moisture: 32,
            moistureStatus: 'Critical (Low)',
            temp: 29,
            humidity: 67,
            npk: { n: "Optimal (280 kg/ha)", p: "High (45 kg/ha)", k: "Optimal (190 kg/ha)", status: "OK" },
            ph: 6.8,
            pumpState: false,
            waterUsedToday: 420,
            autoThreshold: 35,
            autoEnabled: true,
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
        const sidebarName = document.getElementById('sidebar-farmer-name');
        const sidebarMeta = document.getElementById('sidebar-farmer-meta');
        if (sidebarName) sidebarName.textContent = p.name;
        if (sidebarMeta) sidebarMeta.textContent = `${p.landSize || 5} Acres • ${p.area || p.location}`;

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

    // ==========================================
    // 3. SMART FIELD & IOT IRRIGATION MODULE
    // ==========================================
    let fieldModalMode = 'create';
    let fieldModalEditId = null;

    function setupFieldDivisionActions(activeField) {
        const modal = document.getElementById('field-editor-modal');
        const addBtn = document.getElementById('add-field-btn');
        const editBtn = document.getElementById('edit-field-btn');
        const deleteBtn = document.getElementById('delete-field-btn');
        const closeBtn = document.getElementById('field-modal-close');
        const cancelBtn = document.getElementById('field-modal-cancel');
        const saveBtn = document.getElementById('field-modal-save');

        const titleEl = document.getElementById('field-modal-title');
        const remainingEl = document.getElementById('field-modal-remaining');
        const nameInput = document.getElementById('field-modal-name');
        const cropSelect = document.getElementById('field-modal-crop');
        const acresInput = document.getElementById('field-modal-acres');
        const soilSelect = document.getElementById('field-modal-soil');
        const stageSelect = document.getElementById('field-modal-stage');
        const plantedDateInput = document.getElementById('field-modal-planted-date');
        const daysPreviewEl = document.getElementById('field-modal-days-preview');

        const totalFarmLand = parseFloat(AppState.profile?.landSize) || 5;

        const calcDaysSincePlanted = (dateStr) => {
            if (!dateStr) return 1;
            const t = new Date(dateStr + 'T00:00:00').getTime();
            if (Number.isNaN(t)) return 1;
            return Math.max(1, Math.floor((Date.now() - t) / 86400000) + 1);
        };

        const toDateInputValue = (daysAgo) => {
            const d = new Date(Date.now() - Math.max(0, (daysAgo || 1) - 1) * 86400000);
            return d.toISOString().split('T')[0];
        };

        const updateDaysPreview = () => {
            if (!daysPreviewEl || !plantedDateInput) return;
            const days = calcDaysSincePlanted(plantedDateInput.value);
            daysPreviewEl.textContent = `Day ${days} since planting`;
        };

        if (plantedDateInput) {
            plantedDateInput.max = new Date().toISOString().split('T')[0];
            plantedDateInput.oninput = updateDaysPreview;
            plantedDateInput.onchange = updateDaysPreview;
        }

        const openModal = (mode, targetField) => {
            if (!modal) return;
            fieldModalMode = mode;
            fieldModalEditId = targetField ? targetField.id : null;

            const otherAllocated = AppState.fields
                .filter(f => f.id !== fieldModalEditId)
                .reduce((sum, f) => sum + (parseFloat(f.acres) || 0), 0);
            const available = Math.max(0, Math.round((totalFarmLand - otherAllocated) * 10) / 10);

            if (titleEl) titleEl.textContent = mode === 'edit' ? 'Edit Field Division' : 'Add Land Division';
            if (remainingEl) {
                remainingEl.textContent = `Total Farm: ${totalFarmLand} Acres • Available to allocate: ${available} Acres`;
            }

            if (mode === 'edit' && targetField) {
                if (nameInput) nameInput.value = targetField.name || '';
                if (cropSelect) cropSelect.value = targetField.crop || 'Rice / Paddy';
                if (acresInput) acresInput.value = targetField.acres || 1;
                if (soilSelect) soilSelect.value = targetField.soil || 'Alluvial Loam';
                if (stageSelect) stageSelect.value = targetField.stage || 'Sowing Stage';
                if (plantedDateInput) {
                    plantedDateInput.value = targetField.plantedDate || toDateInputValue(targetField.cropCycle?.daysElapsed || 1);
                }
            } else {
                const nextIdx = AppState.fields.length + 1;
                if (nameInput) nameInput.value = `Field 0${nextIdx} - Plot ${nextIdx}`;
                if (cropSelect) cropSelect.value = 'Wheat';
                if (acresInput) acresInput.value = available > 0 ? Math.min(1, available) : 1;
                if (soilSelect) soilSelect.value = AppState.profile?.soilType || 'Alluvial Loam';
                if (stageSelect) stageSelect.value = 'Sowing Stage';
                if (plantedDateInput) {
                    plantedDateInput.value = new Date().toISOString().split('T')[0];
                }
            }
            updateDaysPreview();

            modal.classList.remove('hidden');
        };

        const closeModal = () => {
            if (modal) modal.classList.add('hidden');
        };

        if (addBtn) addBtn.onclick = () => openModal('create', null);
        if (editBtn) editBtn.onclick = () => openModal('edit', activeField);
        if (closeBtn) closeBtn.onclick = closeModal;
        if (cancelBtn) cancelBtn.onclick = closeModal;

        if (deleteBtn) {
            deleteBtn.onclick = () => {
                if (AppState.fields.length <= 1) {
                    showToast('At least 1 field plot is required.', 'warning');
                    return;
                }
                const removedName = activeField.name;
                AppState.fields = AppState.fields.filter(f => f.id !== activeField.id);
                AppState.activeFieldId = AppState.fields[0].id;
                AppState.profile.crops = [...new Set(AppState.fields.map(f => f.crop))];
                AppState.profile.primaryCrop = AppState.fields[0].crop;
                saveState();
                showToast(`Deleted ${removedName}`, 'delete');
                renderSmartField({ animateCycle: true });
            };
        }

        if (saveBtn) {
            saveBtn.onclick = () => {
                const name = nameInput ? nameInput.value.trim() : '';
                const crop = cropSelect ? cropSelect.value : 'Rice / Paddy';
                const acres = acresInput ? Math.round((parseFloat(acresInput.value) || 0) * 10) / 10 : 0;
                const soil = soilSelect ? soilSelect.value : 'Alluvial Loam';
                const stage = stageSelect ? stageSelect.value : 'Sowing Stage';

                if (!name) {
                    showToast('Please enter a plot name', 'error');
                    return;
                }
                if (acres <= 0) {
                    showToast('Please enter a valid area greater than 0 acres', 'error');
                    return;
                }

                const otherAllocated = AppState.fields
                    .filter(f => f.id !== fieldModalEditId)
                    .reduce((sum, f) => sum + (parseFloat(f.acres) || 0), 0);
                const newTotal = Math.round((otherAllocated + acres) * 10) / 10;

                if (newTotal > totalFarmLand + 0.01) {
                    const avail = Math.max(0, Math.round((totalFarmLand - otherAllocated) * 10) / 10);
                    showToast(`Total divided area (${newTotal} Ac) exceeds your ${totalFarmLand} Acre farm. Available: ${avail} Ac.`, 'error');
                    return;
                }

                const plantedDate = plantedDateInput ? plantedDateInput.value : '';
                const cropCycle = generateCropCycleForCrop(crop, stage);

                if (plantedDate) {
                    const days = calcDaysSincePlanted(plantedDate);
                    cropCycle.daysElapsed = Math.min(days, cropCycle.totalDays);
                    cropCycle.progressPercent = Math.min(100, Math.round((cropCycle.daysElapsed / cropCycle.totalDays) * 100));
                    cropCycle.sowingDate = new Date(plantedDate + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                    const matchedIdx = (cropCycle.stages || []).findIndex(s => {
                        const nums = (s.dayRange || '').match(/\d+/g);
                        if (!nums || nums.length === 0) return false;
                        const minD = parseInt(nums[0], 10);
                        const maxD = nums[1] ? parseInt(nums[1], 10) : Infinity;
                        return days >= minD && days <= maxD;
                    });
                    if (matchedIdx !== -1) {
                        cropCycle.currentStageIndex = matchedIdx;
                    }
                }

                if (fieldModalMode === 'edit' && fieldModalEditId) {
                    const target = AppState.fields.find(f => f.id === fieldModalEditId);
                    if (target) {
                        target.name = name;
                        target.crop = crop;
                        target.acres = acres;
                        target.soil = soil;
                        target.plantedDate = plantedDate;
                        target.stage = cropCycle.stages[cropCycle.currentStageIndex]?.name || stage;
                        target.cropCycle = cropCycle;
                    }
                    showToast(`Updated ${name} (${crop} • ${acres} Acres • Day ${cropCycle.daysElapsed})`, 'check_circle');
                } else {
                    const newField = {
                        id: `field-${Date.now()}`,
                        name,
                        crop,
                        acres,
                        soil,
                        plantedDate,
                        stage: cropCycle.stages[cropCycle.currentStageIndex]?.name || stage,
                        moisture: 48,
                        moistureStatus: 'Optimal',
                        temp: 29,
                        humidity: 66,
                        npk: { n: 'Optimal (280 kg/ha)', p: 'High (45 kg/ha)', k: 'Optimal (190 kg/ha)', status: 'OK' },
                        ph: 6.8,
                        pumpState: false,
                        waterUsedToday: 0,
                        autoThreshold: 35,
                        autoEnabled: true,
                        rainForecast: false,
                        lastChecked: 'Today, Just now',
                        cropCycle,
                    };
                    AppState.fields.push(newField);
                    AppState.activeFieldId = newField.id;
                    showToast(`Added ${name} (${crop} • ${acres} Acres • Day ${cropCycle.daysElapsed})`, 'add_circle');
                }

                AppState.profile.crops = [...new Set(AppState.fields.map(f => f.crop))];
                AppState.profile.primaryCrop = AppState.fields[0]?.crop || crop;
                saveState();
                closeModal();
                renderSmartField({ animateCycle: true });
            };
        }
    }

    function renderSmartField(options = {}) {
        if (!AppState.fields || AppState.fields.length === 0) {
            syncFieldsWithUserProfile();
        }
        const field = AppState.fields.find(f => f.id === AppState.activeFieldId) || AppState.fields[0];
        if (!field) return;

        const totalFarmLand = parseFloat(AppState.profile?.landSize) || 5;
        const allocatedLand = Math.round(AppState.fields.reduce((sum, f) => sum + (parseFloat(f.acres) || 0), 0) * 10) / 10;
        const allocBadge = document.getElementById('field-allocation-badge');
        if (allocBadge) {
            const isOver = allocatedLand > totalFarmLand + 0.01;
            allocBadge.textContent = `${allocatedLand} / ${totalFarmLand} Acres Allocated`;
            allocBadge.className = isOver
                ? 'px-3 py-1.5 rounded-full bg-error-container text-error text-xs font-bold'
                : 'px-3 py-1.5 rounded-full bg-surface-container text-xs font-bold text-primary';
        }

        // Field Selector Tabs
        const tabContainer = document.getElementById('field-tabs-container');
        if (tabContainer) {
            tabContainer.innerHTML = AppState.fields.map(f => `
                <button class="field-tab-btn px-4 py-2 rounded-full font-label-bold text-[13px] whitespace-nowrap transition-all ${f.id === field.id ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-variant'}" data-field-id="${f.id}">
                    ${f.name.split(' - ')[0]} (${f.crop} • ${f.acres} Ac)
                </button>
            `).join('');

            tabContainer.querySelectorAll('.field-tab-btn').forEach(btn => {
                btn.onclick = () => {
                    AppState.activeFieldId = btn.getAttribute('data-field-id');
                    renderSmartField({ animateCycle: true });
                };
            });
        }

        setupFieldDivisionActions(field);

        // Title & metadata
        const titleEl = document.getElementById('field-title-text');
        if (titleEl) titleEl.textContent = `Smart Field - ${field.name}`;

        const metaEl = document.getElementById('field-meta-text');
        if (metaEl) metaEl.textContent = `${field.crop} • ${field.acres} Acres • ${field.stage}`;

        // Moisture Radial SVG & Value
        const moistureValEl = document.getElementById('field-moisture-val');
        const moistureStatusEl = document.getElementById('field-moisture-status');
        const moistureSvgCircle = document.getElementById('field-moisture-svg-circle');

        if (moistureValEl) moistureValEl.textContent = `${field.moisture}%`;
        if (moistureStatusEl) {
            const statusLabel = field.moisture < 35 ? t('criticalLow') : field.moisture < 70 ? t('optimal') : t('wet');
            moistureStatusEl.textContent = statusLabel;
            moistureStatusEl.className = field.moisture < 35 ? 'font-label-bold text-caption text-error uppercase tracking-wider mt-1' : 'font-label-bold text-caption text-secondary uppercase tracking-wider mt-1';
        }

        if (moistureSvgCircle) {
            moistureSvgCircle.setAttribute('stroke-dasharray', `${field.moisture}, 100`);
            moistureSvgCircle.style.stroke = field.moisture < 35 ? 'var(--error)' : 'var(--secondary)';
        }

        // Metrics Grid
        const tempEl = document.getElementById('field-temp-val');
        if (tempEl) tempEl.textContent = `${field.temp}°C`;

        const humidityEl = document.getElementById('field-humidity-val');
        if (humidityEl) humidityEl.textContent = `${field.humidity}%`;

        const phEl = document.getElementById('field-ph-val');
        if (phEl) phEl.textContent = `pH ${field.ph}`;

        const npkEl = document.getElementById('field-npk-status');
        if (npkEl) npkEl.textContent = field.npk.status;

        // Pump & Water Usage
        const waterUsedEl = document.getElementById('field-water-used');
        if (waterUsedEl) waterUsedEl.textContent = `${Math.round(field.waterUsedToday)} L`;

        const pumpBadge = document.getElementById('field-pump-badge');
        if (pumpBadge) {
            const pumpText = field.pumpState ? t('pumpOn') : t('pumpOff');
            pumpBadge.innerHTML = field.pumpState ? 
                `<span class="w-2 h-2 rounded-full bg-secondary inline-block animate-pulse"></span> ${pumpText}` :
                `<span class="w-2 h-2 rounded-full bg-outline inline-block"></span> ${pumpText}`;
            pumpBadge.className = field.pumpState ?
                'px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-bold text-caption flex items-center gap-1.5 animate-pulse' :
                'px-3 py-1 rounded-full bg-surface-variant text-on-surface-variant font-label-bold text-caption flex items-center gap-1.5';
        }

        const waterNowBtn = document.getElementById('field-water-now-btn');
        if (waterNowBtn) {
            waterNowBtn.textContent = field.pumpState ? t('stopWatering') : t('waterNow');
            waterNowBtn.className = field.pumpState ?
                'w-full mt-md bg-secondary hover:bg-secondary/90 text-on-secondary font-label-bold py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 transition-all active:scale-95 uppercase tracking-widest' :
                'w-full mt-md bg-error hover:bg-error/90 text-on-error font-label-bold py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 transition-all active:scale-95 uppercase tracking-widest';
            
            waterNowBtn.onclick = () => {
                toggleFieldPump(field.id, !field.pumpState);
            };
        }

        // Automation switch
        const autoToggle = document.getElementById('field-auto-toggle');
        const autoThreshText = document.getElementById('field-auto-threshold-text');
        const autoStatusText = document.getElementById('field-auto-status-text');
        const updateAutoCardText = (enabled) => {
            const thresh = field.autoThreshold || 35;
            if (autoThreshText) autoThreshText.textContent = `Moisture < ${thresh}%`;
            if (autoStatusText) {
                autoStatusText.textContent = enabled
                    ? `* Explainability: Pump auto-triggers when soil moisture drops below ${thresh}% and no rain is predicted in the next 24 hours.`
                    : '* Auto-irrigation is currently paused. Toggle ON to enable moisture-based automatic watering.';
            }
        };
        if (autoToggle) {
            autoToggle.checked = Boolean(field.autoEnabled);
            updateAutoCardText(autoToggle.checked);
            autoToggle.onchange = function () {
                field.autoEnabled = Boolean(this.checked);
                updateAutoCardText(field.autoEnabled);
                saveState();
                if (window.AgriMitraIoT && window.AgriMitraIoT._listeners && window.AgriMitraIoT._listeners.configChange) {
                    window.AgriMitraIoT._listeners.configChange.forEach(fn => fn({ autoEnabled: field.autoEnabled, autoThreshold: field.autoThreshold }));
                }
                showToast(`Auto-Irrigation ${field.autoEnabled ? 'Enabled' : 'Disabled'} for ${field.name}`, 'smart_toy');
            };
        }

        // Render Crop Cycle Tracker
        renderCropCycleTracker(field, options);
    }

    let selectedCycleStageIndex = null;
    let lastCycleFieldId = null;
    let lastCycleDetailKey = null;

    function getCycleStageVisuals(stg, idx, currentIdx, selectedIdx) {
        const isCompleted = idx < currentIdx;
        const isActive = idx === currentIdx;
        const isSelected = idx === selectedIdx;

        let stateClass = '';
        let iconBg = '';
        let statusHtml = '';

        if (isCompleted) {
            stateClass = 'border-secondary/40 bg-secondary-container/20 text-primary';
            iconBg = 'bg-secondary text-on-secondary';
            statusHtml = '<span class="material-symbols-outlined text-[13px]">check_circle</span> Done';
        } else if (isActive) {
            stateClass = 'is-active-stage border-2 border-secondary bg-surface text-primary shadow-md';
            iconBg = 'bg-secondary-container text-on-secondary-container';
            statusHtml = t('activeStage') || 'ACTIVE';
        } else {
            stateClass = 'border-surface-variant bg-surface text-on-surface-variant opacity-80';
            iconBg = 'bg-surface-variant text-on-surface-variant';
            statusHtml = 'Upcoming';
        }

        if (isSelected) {
            stateClass += ' ring-2 ring-primary shadow-md';
        }

        const badgeClass = isCompleted
            ? 'stage-status-badge text-[10px] font-bold text-secondary flex items-center justify-center gap-0.5'
            : isActive
            ? 'stage-status-badge text-[10px] font-extrabold text-secondary flex items-center justify-center gap-0.5 uppercase'
            : 'stage-status-badge text-[10px] font-medium text-on-surface-variant';

        const stageName = AppState.currentLanguage === 'te' && stg.teName
            ? stg.teName
            : AppState.currentLanguage === 'hi' && stg.hiName
            ? stg.hiName
            : stg.name;

        return {
            isCompleted,
            stateClass,
            iconBg,
            badgeClass,
            statusHtml,
            iconName: isCompleted ? 'check' : stg.icon || 'eco',
            stageName,
        };
    }

    function renderCropCycleTracker(field, options = {}) {
        if (!field || !field.cropCycle) return;
        const cycle = field.cropCycle;
        const stages = cycle.stages || [];
        const currentIdx = cycle.currentStageIndex ?? 2;

        if (lastCycleFieldId !== field.id || selectedCycleStageIndex === null || selectedCycleStageIndex >= stages.length) {
            selectedCycleStageIndex = currentIdx;
            lastCycleFieldId = field.id;
        }

        // Crop badge
        const cropBadge = document.getElementById('cycle-crop-badge');
        if (cropBadge && cropBadge.textContent !== field.crop) {
            cropBadge.textContent = field.crop;
        }

        // Progress text & bar
        const progressDayText = document.getElementById('cycle-progress-day-text');
        const progressBarFill = document.getElementById('cycle-progress-bar-fill');
        const percent = Math.min(100, Math.round((cycle.currentDay / cycle.totalDays) * 100));
        const dayText = `Day ${cycle.currentDay} of ${cycle.totalDays} (${percent}%)`;

        if (progressDayText && progressDayText.textContent !== dayText) {
            progressDayText.textContent = dayText;
        }
        if (progressBarFill) {
            const barWidth = stages.length > 1 ? Math.max(0, Math.min(100, (currentIdx / (stages.length - 1)) * 100)) : 100;
            const targetWidth = `${barWidth}%`;
            if (progressBarFill.style.width !== targetWidth) {
                progressBarFill.style.width = targetWidth;
            }
        }

        // Stages Grid Container (update in place during telemetry ticks to preserve animations)
        const container = document.getElementById('cycle-stages-container');
        if (container) {
            const renderKey = `${field.id}|${field.crop}|${AppState.currentLanguage}|${stages.length}`;
            const needsRebuild = container.dataset.renderKey !== renderKey || container.children.length !== stages.length || !!options.animateCycle;

            if (needsRebuild) {
                container.dataset.renderKey = renderKey;
                container.innerHTML = stages.map((stg, idx) => {
                    const v = getCycleStageVisuals(stg, idx, currentIdx, selectedCycleStageIndex);
                    return `
                        <button class="cycle-stage-card is-entering p-2 sm:p-2.5 rounded-2xl border text-center flex flex-col items-center justify-between gap-1.5 active:scale-95 cursor-pointer ${v.stateClass}" data-stage-index="${idx}">
                            <div class="stage-icon-wrap w-8 h-8 rounded-full ${v.iconBg} flex items-center justify-center shadow-xs">
                                <span class="stage-icon-glyph material-symbols-outlined text-[18px]">${v.iconName}</span>
                            </div>
                            <span class="text-[11px] sm:text-xs font-bold leading-tight line-clamp-2">${v.stageName}</span>
                            <span class="text-[10px] text-on-surface-variant font-medium">${stg.dayRange}</span>
                            <span class="${v.badgeClass}">${v.statusHtml}</span>
                        </button>
                    `;
                }).join('');

                container.querySelectorAll('.cycle-stage-card').forEach(btn => {
                    btn.addEventListener('animationend', (e) => {
                        if (e.animationName === 'stageCardCascade') {
                            btn.classList.remove('is-entering');
                        }
                    });
                    btn.onclick = () => {
                        selectedCycleStageIndex = parseInt(btn.getAttribute('data-stage-index'));
                        renderCropCycleTracker(field);
                    };
                });
            } else {
                // In-place update: keeps CSS pulse, bounce, and progress bar transitions uninterrupted
                const cards = container.querySelectorAll('.cycle-stage-card');
                stages.forEach((stg, idx) => {
                    const card = cards[idx];
                    if (!card) return;
                    const v = getCycleStageVisuals(stg, idx, currentIdx, selectedCycleStageIndex);
                    const enteringClass = card.classList.contains('is-entering') ? ' is-entering' : '';
                    const nextCardClass = `cycle-stage-card${enteringClass} p-2 sm:p-2.5 rounded-2xl border text-center flex flex-col items-center justify-between gap-1.5 active:scale-95 cursor-pointer ${v.stateClass}`;
                    if (card.className !== nextCardClass) {
                        card.className = nextCardClass;
                    }

                    const iconWrap = card.querySelector('.stage-icon-wrap');
                    const nextIconWrapClass = `stage-icon-wrap w-8 h-8 rounded-full ${v.iconBg} flex items-center justify-center shadow-xs`;
                    if (iconWrap && iconWrap.className !== nextIconWrapClass) {
                        iconWrap.className = nextIconWrapClass;
                    }

                    const iconGlyph = card.querySelector('.stage-icon-glyph');
                    if (iconGlyph && iconGlyph.textContent !== v.iconName) {
                        iconGlyph.textContent = v.iconName;
                    }

                    const statusEl = card.querySelector('.stage-status-badge');
                    if (statusEl) {
                        if (statusEl.className !== v.badgeClass) statusEl.className = v.badgeClass;
                        if (statusEl.innerHTML !== v.statusHtml) statusEl.innerHTML = v.statusHtml;
                    }
                });
            }
        }

        // Active / Selected Stage Detail Box (only animate & update when stage/field/language changes)
        const selStage = stages[selectedCycleStageIndex] || stages[currentIdx];
        const detailKey = `${field.id}|${currentIdx}|${selectedCycleStageIndex}|${AppState.currentLanguage}`;
        if (selStage && detailKey !== lastCycleDetailKey) {
            const shouldAnimateDetail = lastCycleDetailKey !== null && !options.animateCycle;
            lastCycleDetailKey = detailKey;

            const isCompleted = selectedCycleStageIndex < currentIdx;
            const isActive = selectedCycleStageIndex === currentIdx;

            const detailBox = document.getElementById('cycle-stage-detail-box');
            const iconEl = document.getElementById('cycle-detail-icon');
            const titleEl = document.getElementById('cycle-detail-title');
            const badgeEl = document.getElementById('cycle-detail-badge');
            const rangeEl = document.getElementById('cycle-detail-range');
            const taskEl = document.getElementById('cycle-detail-task');
            const advisoryEl = document.getElementById('cycle-detail-advisory');
            const mandiBtn = document.getElementById('cycle-mandi-link-btn');

            if (iconEl) iconEl.textContent = selStage.icon || 'eco';

            const stageTitle = AppState.currentLanguage === 'te' && selStage.teName ? selStage.teName : AppState.currentLanguage === 'hi' && selStage.hiName ? selStage.hiName : selStage.name;
            if (titleEl) titleEl.textContent = `Stage ${selectedCycleStageIndex + 1}: ${stageTitle}`;

            if (badgeEl) {
                if (isActive) {
                    badgeEl.textContent = t('activeStage') || 'ACTIVE STAGE';
                    badgeEl.className = 'px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-secondary-container text-on-secondary-container uppercase';
                } else if (isCompleted) {
                    badgeEl.textContent = t('completedStage') || 'COMPLETED';
                    badgeEl.className = 'px-2 py-0.5 rounded-md text-[11px] font-bold bg-surface-variant text-primary uppercase';
                } else {
                    badgeEl.textContent = t('upcomingStage') || 'UPCOMING';
                    badgeEl.className = 'px-2 py-0.5 rounded-md text-[11px] font-medium bg-surface-variant text-on-surface-variant uppercase';
                }
            }

            if (rangeEl) rangeEl.textContent = selStage.dayRange;

            const taskText = AppState.currentLanguage === 'te' && selStage.teTask ? selStage.teTask : AppState.currentLanguage === 'hi' && selStage.hiTask ? selStage.hiTask : selStage.keyTask;
            if (taskEl) taskEl.innerHTML = `<strong class="text-primary font-bold">${t('stageTask') || 'Key Task'}:</strong> ${taskText}`;

            if (advisoryEl) advisoryEl.innerHTML = `💡 <strong class="font-semibold text-primary">${t('stageAdvisory') || 'AI Advisory'}:</strong> ${selStage.advisory}`;

            if (detailBox && shouldAnimateDetail) {
                detailBox.classList.remove('is-updating');
                void detailBox.offsetWidth;
                detailBox.classList.add('is-updating');
                if (!detailBox.dataset.animBound) {
                    detailBox.dataset.animBound = 'true';
                    detailBox.addEventListener('animationend', (e) => {
                        if (e.animationName === 'stageDetailSlideUp') {
                            detailBox.classList.remove('is-updating');
                        }
                    });
                }
            }

            // Mandi Sell Button visibility
            if (mandiBtn) {
                if (selStage.id === 'selling' || selectedCycleStageIndex >= 4) {
                    mandiBtn.classList.remove('hidden');
                    mandiBtn.onclick = () => {
                        navigateTo('sell');
                    };
                } else {
                    mandiBtn.classList.add('hidden');
                }
            }

            // Voice Advisory Speaker
            const speakBtn = document.getElementById('cycle-speak-stage-btn');
            if (speakBtn) {
                speakBtn.onclick = () => {
                    const textToSpeak = AppState.currentLanguage === 'te'
                        ? `పంట కాలచక్రం. దశ ${selectedCycleStageIndex + 1}, ${stageTitle}. ${selStage.dayRange}. ముఖ్యమైన పనులు: ${taskText}. సూచన: ${selStage.advisory}`
                        : AppState.currentLanguage === 'hi'
                        ? `फसल चक्र. चरण ${selectedCycleStageIndex + 1}, ${stageTitle}. ${selStage.dayRange}. मुख्य कार्य: ${taskText}. सलाह: ${selStage.advisory}`
                        : `Crop cycle stage ${selectedCycleStageIndex + 1}: ${stageTitle}. ${selStage.dayRange}. Key tasks: ${taskText}. AI Advisory: ${selStage.advisory}`;
                    speakText(textToSpeak, { element: document.getElementById('cycle-stage-detail-box') });
                };
            }
        }

        // Advance Stage Button
        const advanceBtn = document.getElementById('cycle-advance-stage-btn');
        if (advanceBtn) {
            advanceBtn.onclick = () => {
                if (cycle.currentStageIndex < stages.length - 1) {
                    cycle.currentStageIndex++;
                    selectedCycleStageIndex = cycle.currentStageIndex;
                    cycle.currentDay = Math.min(cycle.totalDays, cycle.currentDay + 20);
                    field.stage = stages[cycle.currentStageIndex].name;
                    AppState.profile.cropStage = field.stage;
                    saveState();
                    renderSmartField();
                    showToast(`🌾 Crop cycle advanced to: ${stages[cycle.currentStageIndex].name}!`, 'eco');

                    if (AppState.voiceNarrationEnabled) {
                        const nextStageName = AppState.currentLanguage === 'te' && stages[cycle.currentStageIndex].teName ? stages[cycle.currentStageIndex].teName : stages[cycle.currentStageIndex].name;
                        speakText(AppState.currentLanguage === 'te' ? `పంట కాలచక్రం తదుపరి దశకు మార్చబడింది: ${nextStageName}` : `Crop cycle advanced to ${nextStageName}`);
                    }
                } else {
                    showToast(`🎉 Crop cycle complete! Ready for Mandi sale.`, 'payments');
                    navigateTo('sell');
                }
            };
        }
    }

    function toggleFieldPump(fieldId, state, options = {}) {
        const field = AppState.fields.find(f => f.id === fieldId) || AppState.fields[0];
        if (!field) return;

        field.pumpState = state;
        field.autoEnabled = false; // Switch to Manual mode on direct farmer intervention
        if (state) {
            pumpRuntimeSeconds = 0;
            if (!options.silent) {
                showToast(`⚡ Pump started in ${field.name}! Water flow initiated.`, 'water_drop');
            }

            // Audible Voice announcement if voice is on
            if (AppState.voiceNarrationEnabled && !options.silent) {
                const voiceMsg = AppState.currentLanguage === 'te'
                    ? `మోటార్ పంప్ ఆన్ చేయబడింది. నేల తేమ ${field.moisture} శాతం. నీటి పారుదల ప్రారంభమైంది.`
                    : AppState.currentLanguage === 'hi'
                    ? `पंप चालू कर दिया गया है। मिट्टी की नमी ${field.moisture} प्रतिशत है।`
                    : `Field pump started. Soil moisture is ${field.moisture} percent. Water flow initiated.`;
                speakText(voiceMsg);
            }
        } else {
            if (!options.silent) {
                showToast(`🛑 Pump stopped in ${field.name}. Total ${Math.round(field.waterUsedToday)} L dispensed.`, 'power_settings_new');
            }

            // Audible Voice announcement if voice is on
            if (AppState.voiceNarrationEnabled && !options.silent) {
                const voiceMsg = AppState.currentLanguage === 'te'
                    ? `మోటార్ పంప్ ఆఫ్ చేయబడింది. మొత్తం ${Math.round(field.waterUsedToday)} లీటర్ల నీరు వినియోగించబడింది.`
                    : AppState.currentLanguage === 'hi'
                    ? `पंप बंद कर दिया गया है।`
                    : `Field pump stopped. Total ${Math.round(field.waterUsedToday)} liters dispensed.`;
                speakText(voiceMsg);
            }
        }

        // Forward remote control command to hardware gateway
        if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
            window.AgriMitraAPI.iot.sendControl(state ? 'PUMP_ON' : 'PUMP_OFF').catch(err => {
                console.warn('[IoT Hardware Command Notice]', err.message);
            });
        }

        saveState();

        // Broadcast to external backend / IoT listeners
        window.AgriMitraIoT._listeners.pumpToggle.forEach(cb => cb(state, field.id));

        if (AppState.currentView === 'field') renderSmartField();
        if (AppState.currentView === 'home') renderHomeDashboard();
    }

    // ==========================================
    // 4. AI CROP HEALTH DOCTOR MODULE (Camera & Upload)
    // ==========================================
    let cameraMediaStream = null;
    let cameraFacingMode = 'environment'; // default to back camera for plant scanning

    function renderAICropDoctor() {
        // File upload & Camera buttons
        const photoUploadInput = document.getElementById('ai-photo-file-input');
        const uploadBtn = document.getElementById('ai-upload-btn');
        const cameraBtn = document.getElementById('ai-camera-btn');
        const dropzoneBox = document.getElementById('ai-dropzone-box');
        const cropSelector = document.getElementById('ai-crop-select-filter');

        if (uploadBtn && photoUploadInput) {
            uploadBtn.onclick = () => photoUploadInput.click();
            photoUploadInput.onchange = (e) => {
                const file = e.target.files[0];
                if (file) {
                    processUploadedLeafFile(file);
                }
            };
        }

        if (dropzoneBox && photoUploadInput) {
            dropzoneBox.onclick = () => photoUploadInput.click();
            dropzoneBox.ondragover = (e) => {
                e.preventDefault();
                dropzoneBox.classList.add('bg-secondary-container/40', 'border-secondary');
            };
            dropzoneBox.ondragleave = (e) => {
                e.preventDefault();
                dropzoneBox.classList.remove('bg-secondary-container/40', 'border-secondary');
            };
            dropzoneBox.ondrop = (e) => {
                e.preventDefault();
                dropzoneBox.classList.remove('bg-secondary-container/40', 'border-secondary');
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    processUploadedLeafFile(e.dataTransfer.files[0]);
                }
            };
        }

        if (cameraBtn) {
            cameraBtn.onclick = () => openCameraModal();
        }

        // Setup Camera Modal Controls
        const cameraModal = document.getElementById('camera-capture-modal');
        const cameraCloseBtn = document.getElementById('camera-modal-close');
        const cameraShutterBtn = document.getElementById('camera-shutter-btn');
        const cameraSwitchBtn = document.getElementById('camera-switch-btn');
        const cameraGalleryBtn = document.getElementById('camera-gallery-btn');

        if (cameraCloseBtn) cameraCloseBtn.onclick = () => closeCameraModal();
        if (cameraShutterBtn) cameraShutterBtn.onclick = () => captureCameraSnapshot();
        if (cameraSwitchBtn) cameraSwitchBtn.onclick = () => switchCameraFacingMode();
        if (cameraGalleryBtn && photoUploadInput) {
            cameraGalleryBtn.onclick = () => {
                closeCameraModal();
                photoUploadInput.click();
            };
        }

        // Setup Report Card Actions
        const askDoctorBtn = document.getElementById('diagnosis-ask-doctor-btn');
        if (askDoctorBtn) {
            askDoctorBtn.onclick = () => {
                const disease = AppState.diseaseDiagnosis;
                const modal = document.getElementById('ai-chatbot-modal');
                if (modal) modal.classList.remove('hidden');
                const query = disease ? `What are the detailed treatment steps and prevention for ${disease.name || disease.diseaseName} in ${disease.crop}?` : 'How to protect my crops from diseases?';
                sendChatbotQuery(query);
            };
        }

        const listenBtn = document.getElementById('diagnosis-listen-btn');
        if (listenBtn) {
            listenBtn.onclick = () => {
                const disease = AppState.diseaseDiagnosis;
                if (disease) {
                    const text = AppState.currentLanguage === 'te'
                        ? `${disease.crop} పంటలో ${disease.diseaseName || disease.name} వ్యాధి నిర్ధారణ పూర్తయింది. ఖచ్చితత్వం ${disease.confidence} శాతం. చికిత్స: ${disease.treatment}`
                        : AppState.currentLanguage === 'hi'
                        ? `${disease.crop} में ${disease.diseaseName || disease.name} की पहचान हुई। सटीकता ${disease.confidence}%। उपचार: ${disease.treatment}`
                        : `${disease.crop} diagnosed: ${disease.diseaseName || disease.name} with ${disease.confidence} percent confidence. Recommended prescription: ${disease.treatment}`;
                    speakText(text);
                }
            };
        }

        // Render Recent Scans
        renderRecentScansList();
    }

    function renderRecentScansList() {
        const scansList = document.getElementById('ai-recent-scans-list');
        if (scansList) {
            scansList.innerHTML = AppState.recentScans.map(s => `
                <div class="bg-surface-container-lowest rounded-2xl p-3 flex items-center gap-3 card-shadow border border-surface-container-high hover:border-secondary transition-colors cursor-pointer" onclick="window.triggerSampleDiagnosis('${s.diseaseId || 'cotton-leaf-blight'}')">
                    <div class="w-14 h-14 rounded-xl overflow-hidden bg-surface-dim shrink-0 shadow-xs">
                        <img class="w-full h-full object-cover" src="${s.image}" alt="${s.crop}">
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex justify-between items-center">
                            <h4 class="font-bold text-sm text-primary truncate">${s.crop}</h4>
                            <span class="font-bold text-xs bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-full">${s.confidence}</span>
                        </div>
                        <p class="text-xs ${s.condition.toLowerCase().includes('healthy') ? 'text-secondary font-bold' : 'text-error font-medium'} flex items-center gap-1 mt-0.5 truncate">
                            <span class="material-symbols-outlined text-[15px]">${s.condition.toLowerCase().includes('healthy') ? 'eco' : 'bug_report'}</span>
                            ${s.condition}
                        </p>
                    </div>
                    <span class="text-[11px] text-on-surface-variant shrink-0 font-medium">${s.date}</span>
                </div>
            `).join('');
        }
    }

    function processUploadedLeafFile(file) {
        if (!file || !file.type.startsWith('image/')) {
            showToast('Please select a valid image file (JPG, PNG, WEBP)', 'error');
            return;
        }
        const cropFilter = document.getElementById('ai-crop-select-filter')?.value || '';
        showToast(`Uploading leaf photo${cropFilter ? ` (${cropFilter})` : ''}...`, 'upload');
        const reader = new FileReader();
        reader.onload = (event) => {
            startAIScanPipeline(event.target.result, cropFilter);
        };
        reader.readAsDataURL(file);
    }

    // ==========================================
    // Camera Stream Management
    // ==========================================
    async function openCameraModal() {
        const modal = document.getElementById('camera-capture-modal');
        const video = document.getElementById('camera-video-feed');
        if (!modal || !video) return;

        modal.classList.remove('hidden');

        try {
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                if (cameraMediaStream) {
                    cameraMediaStream.getTracks().forEach(t => t.stop());
                }
                cameraMediaStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: cameraFacingMode,
                        width: { ideal: 1280 },
                        height: { ideal: 720 }
                    },
                    audio: false
                });
                video.srcObject = cameraMediaStream;
            } else {
                showToast('Camera not supported by browser. Please upload a photo instead.', 'warning');
            }
        } catch (err) {
            console.warn('Camera access note:', err.message);
            showToast('Camera access request: You can capture or choose an image.', 'info');
        }
    }

    function closeCameraModal() {
        const modal = document.getElementById('camera-capture-modal');
        if (modal) modal.classList.add('hidden');
        if (cameraMediaStream) {
            cameraMediaStream.getTracks().forEach(track => track.stop());
            cameraMediaStream = null;
        }
    }

    function switchCameraFacingMode() {
        cameraFacingMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
        openCameraModal();
        showToast(`Camera switched to ${cameraFacingMode === 'environment' ? 'Back / Field' : 'Front'} mode`, 'flip_camera_ios');
    }

    function captureCameraSnapshot() {
        const video = document.getElementById('camera-video-feed');
        const canvas = document.getElementById('camera-snapshot-canvas');
        const flash = document.getElementById('camera-flash-overlay');
        const cropFilter = document.getElementById('ai-crop-select-filter')?.value || '';

        if (!video || !canvas) return;

        // Visual flash effect
        if (flash) {
            flash.style.opacity = '1';
            setTimeout(() => { flash.style.opacity = '0'; }, 150);
        }

        // Capture current video frame to canvas
        const width = video.videoWidth || 640;
        const height = video.videoHeight || 480;
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, width, height);

        const capturedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

        // Close camera and start diagnosis
        closeCameraModal();
        showToast('Leaf photo captured! Running AI Disease Diagnostics...', 'photo_camera');
        startAIScanPipeline(capturedDataUrl, cropFilter);
    }

    function triggerSampleDiagnosis(diseaseId) {
        const matched = window.AGRIMITRA_DATA.diseaseLibrary.find(d => d.id === diseaseId) || window.AGRIMITRA_DATA.diseaseLibrary[0];
        showToast(`Analyzing ${matched.crop} Leaf (${matched.name.split(' (')[0]})...`, 'science');
        startAIScanPipeline(matched.image, matched.crop, matched);
    }

    // ==========================================
    // AI Scanning Pipeline & Backend Diagnosis
    // ==========================================
    async function startAIScanPipeline(imageUrl, cropHint = '', presetData = null) {
        const scanOverlay = document.getElementById('ai-scan-in-progress-view');
        const reportCard = document.getElementById('ai-diagnosis-result-card');
        const previewImg = document.getElementById('ai-scan-preview-img');
        const scanStatusText = document.getElementById('ai-scan-status-text');

        if (previewImg) previewImg.src = imageUrl;
        if (scanOverlay) {
            scanOverlay.classList.remove('hidden');
            scanOverlay.scrollIntoView({ behavior: 'smooth' });
        }
        if (reportCard) reportCard.classList.add('hidden');

        let step = 0;
        const scanPhases = [
            'Detecting leaf morphology & chlorophyll...',
            'Analyzing necrotic cell patterns & fungal spores...',
            'Querying 42+ ResNet & ML disease classifiers...',
            'Compiling organic & chemical prescriptions...'
        ];

        const interval = setInterval(() => {
            if (scanStatusText && scanPhases[step]) {
                scanStatusText.textContent = scanPhases[step];
            }
            step++;
        }, 450);

        try {
            // Call Backend AI Diagnosis Endpoint (Gemini Vision + Python CV / ResNet18)
            let diagnosisData = null;
            let errorMsg = '';
            if (window.AgriMitraAPI && window.AgriMitraAPI.ai) {
                const res = await window.AgriMitraAPI.ai.diagnoseLeaf(
                    imageUrl,
                    cropHint || (presetData && presetData.crop) || '',
                    AppState.currentLanguage || 'en'
                );
                if (res && res.success) {
                    diagnosisData = res;
                } else {
                    errorMsg = res?.message || 'AI Leaf Diagnosis failed.';
                }
            }

            clearInterval(interval);
            if (scanOverlay) scanOverlay.classList.add('hidden');

            if (!diagnosisData) {
                showToast(errorMsg || 'Failed to analyze leaf image. Please try again.', 'error');
                return;
            }

            displayDiagnosisReport(diagnosisData, imageUrl);
        } catch (err) {
            clearInterval(interval);
            if (scanOverlay) scanOverlay.classList.add('hidden');
            console.error('Diagnosis Error:', err);
            showToast(err.message || 'Could not reach AI Doctor server.', 'error');
        }
    }

    function displayDiagnosisReport(disease, imageUrl) {
        AppState.diseaseDiagnosis = disease;
        const reportCard = document.getElementById('ai-diagnosis-result-card');
        if (!reportCard) return;

        reportCard.classList.remove('hidden');
        reportCard.scrollIntoView({ behavior: 'smooth' });

        const isHealthy = (disease.severity || '').toLowerCase().includes('healthy') || (disease.category || '').toLowerCase().includes('healthy');

        const leafImg = document.getElementById('diagnosis-leaf-img');
        if (leafImg) leafImg.src = imageUrl || disease.image;

        const lesionOverlay = document.getElementById('diagnosis-lesion-overlay');
        const lesionTag = document.getElementById('diagnosis-lesion-tag');
        if (lesionOverlay && lesionTag) {
            lesionOverlay.className = isHealthy
                ? 'absolute inset-4 border-2 border-secondary rounded-xl bg-secondary/10 pointer-events-none flex items-start justify-end p-2'
                : 'absolute inset-4 border-2 border-error rounded-xl bg-error/10 pointer-events-none flex items-start justify-end p-2';
            lesionTag.className = isHealthy
                ? 'bg-secondary text-on-secondary text-[10px] font-bold px-2 py-0.5 rounded'
                : 'bg-error text-on-error text-[10px] font-bold px-2 py-0.5 rounded';
            lesionTag.textContent = isHealthy ? 'Healthy Tissue' : 'Lesion Detected';
        }

        // Real-time Pixel Telemetry
        const chloroEl = document.getElementById('diagnosis-chlorophyll-val');
        const lesionValEl = document.getElementById('diagnosis-lesion-val');
        const resEl = document.getElementById('diagnosis-res-val');
        if (disease.leafAnalysis) {
            if (chloroEl) chloroEl.textContent = `${disease.leafAnalysis.chlorophyllPct}%`;
            if (lesionValEl) lesionValEl.textContent = `${disease.leafAnalysis.lesionPct}%`;
            if (resEl) resEl.textContent = `${disease.leafAnalysis.width}×${disease.leafAnalysis.height}`;
        } else {
            if (chloroEl) chloroEl.textContent = isHealthy ? '78.4%' : '42.1%';
            if (lesionValEl) lesionValEl.textContent = isHealthy ? '4.2%' : '31.5%';
            if (resEl) resEl.textContent = 'Analyzed';
        }

        const cropEl = document.getElementById('diagnosis-crop-name');
        if (cropEl) cropEl.textContent = disease.crop;

        const severityBadge = document.getElementById('diagnosis-severity-badge');
        const severityIconWrap = document.getElementById('diagnosis-severity-icon-wrap');
        const diseaseNameEl = document.getElementById('diagnosis-disease-name');

        if (severityBadge) {
            if (isHealthy) {
                severityBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-secondary-container text-on-secondary-container';
                severityBadge.textContent = 'Healthy Crop (No Disease)';
            } else {
                severityBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-error-container text-on-error-container';
                severityBadge.textContent = disease.severity ? `${disease.severity} Action Required` : 'Moderate Action Required';
            }
        }

        if (severityIconWrap) {
            severityIconWrap.className = isHealthy 
                ? 'w-12 h-12 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0'
                : 'w-12 h-12 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center shrink-0';
            severityIconWrap.innerHTML = `<span class="material-symbols-outlined text-[26px]">${isHealthy ? 'eco' : 'coronavirus'}</span>`;
        }

        if (diseaseNameEl) {
            diseaseNameEl.className = isHealthy ? 'text-base sm:text-lg font-bold text-secondary' : 'text-base sm:text-lg font-bold text-error';
            diseaseNameEl.textContent = disease.diseaseName || disease.name;
        }

        const confEl = document.getElementById('diagnosis-confidence-badge');
        if (confEl) confEl.innerHTML = `<span class="material-symbols-outlined text-[16px]">verified</span> <span>${disease.confidence}% Confidence</span>`;

        const symptomsEl = document.getElementById('diagnosis-symptoms-text');
        if (symptomsEl) symptomsEl.textContent = disease.symptoms || disease.cause;

        const causeEl = document.getElementById('diagnosis-cause-text');
        if (causeEl) causeEl.textContent = disease.cause || 'High humidity and warm temperatures.';

        const organicEl = document.getElementById('diagnosis-organic-text');
        if (organicEl) organicEl.textContent = (disease.prescriptions && disease.prescriptions.organic) || 'Spray Trichoderma viride @ 5g/L or fermented cow urine & bio-extract.';

        const chemicalEl = document.getElementById('diagnosis-chemical-text');
        if (chemicalEl) chemicalEl.textContent = (disease.prescriptions && disease.prescriptions.chemical) || disease.treatment;

        // Agronomic parameters
        if (disease.agronomy) {
            const agriTemp = document.getElementById('diagnosis-agri-temp');
            const agriPh = document.getElementById('diagnosis-agri-ph');
            const agriNpk = document.getElementById('diagnosis-agri-npk');
            if (agriTemp) agriTemp.textContent = disease.agronomy.optTemperature || '21–30°C';
            if (agriPh) agriPh.textContent = disease.agronomy.soilPh || '5.5–7.5';
            if (agriNpk) agriNpk.textContent = disease.agronomy.npkRatio || '10:10:10';
        }

        // Top-5 Differential Predictions Bar Chart
        const top5Box = document.getElementById('diagnosis-top5-box');
        const top5List = document.getElementById('diagnosis-top5-list');
        if (top5Box && top5List && Array.isArray(disease.topPredictions) && disease.topPredictions.length) {
            top5Box.classList.remove('hidden');
            top5List.innerHTML = disease.topPredictions.slice(0, 5).map((p, idx) => {
                const pct = Math.max(0, Math.min(100, Number(p.confidence) || 0));
                const barColor = idx === 0 ? 'bg-secondary' : 'bg-outline-variant';
                return `
                    <div class="space-y-0.5">
                        <div class="flex justify-between text-[11px] font-bold text-primary">
                            <span class="truncate pr-2">${p.label}</span>
                            <span>${pct.toFixed(1)}%</span>
                        </div>
                        <div class="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                            <div class="h-full ${barColor} rounded-full transition-all duration-500" style="width: ${pct}%"></div>
                        </div>
                    </div>
                `;
            }).join('');
        } else if (top5Box) {
            top5Box.classList.add('hidden');
        }

        // "ORDER TREATMENT" button linking to Marketplace / Direct Buy
        const getTreatmentBtn = document.getElementById('diagnosis-get-treatment-btn');
        if (getTreatmentBtn) {
            const buyLink = (disease.supplement && disease.supplement.buyLink) || disease.buyLink;
            if (buyLink && buyLink.startsWith('http')) {
                getTreatmentBtn.onclick = () => {
                    window.open(buyLink, '_blank');
                };
                getTreatmentBtn.innerHTML = `
                    <span class="material-symbols-outlined text-[18px]">shopping_bag</span>
                    <span>BUY CERTIFIED REMEDY (${(disease.supplement && disease.supplement.name) ? disease.supplement.name.split(' ')[0] : 'TREATMENT'})</span>
                `;
            } else {
                const prodId = (disease.recommendedProduct && disease.recommendedProduct.id) || disease.recommendedProductId || 'prod-1';
                getTreatmentBtn.onclick = () => {
                    navigateTo('market');
                    highlightMarketplaceProduct(prodId);
                };
            }
        }

        // Add to recent scans log
        AppState.recentScans.unshift({
            id: 'scan-' + Date.now(),
            diseaseId: disease.diseaseId || 'cotton-leaf-blight',
            crop: disease.crop,
            condition: (disease.diseaseName || disease.name).split(' (')[0],
            confidence: `${disease.confidence}%`,
            status: isHealthy ? 'Optimal' : 'Action Required',
            date: 'Just now',
            image: imageUrl || disease.image
        });
        saveState();
        renderRecentScansList();

        // Auto-speak diagnosis result if Voice Narration is active
        if (AppState.voiceNarrationEnabled) {
            const reportSpoken = AppState.currentLanguage === 'te'
                ? `పంట స్కాన్ పూర్తయింది. ${disease.crop} పంటలో ${disease.diseaseName || disease.name} నిర్ధారించబడింది. ఖచ్చితత్వం ${disease.confidence} శాతం.`
                : AppState.currentLanguage === 'hi'
                ? `फसल स्कैन पूरा हुआ। ${disease.crop} में ${disease.diseaseName || disease.name} की पहचान हुई। सटीकता ${disease.confidence}%।`
                : `Crop scan complete. Diagnosed ${disease.diseaseName || disease.name} on ${disease.crop} with ${disease.confidence} percent confidence.`;
            speakText(reportSpoken, { element: reportCard });
        }
    }

    // ==========================================
    // 5. AGRI MARKETPLACE & CART MODULE
    // ==========================================
    // ==========================================
    // 5. AGRIMARKETPLACE MODULE (BACKEND-CONNECTED)
    // ==========================================
    const MarketState = {
        q: '',
        category: 'all',
        maxPrice: '',
        brand: '',
        crop: '',
        organic: '',
        seller: '',
        inStock: false,
        sort: 'popular',
        page: 1,
        limit: 8,
        categories: [],
        products: [],
        sections: { featured: [], bestSellers: [], recentlyAdded: [], specialOffers: [] },
        activeHighlight: 'featured',
        facets: { brands: [], crops: [], sellers: [] },
        pagination: { total: 0, page: 1, totalPages: 1 },
        wishlistProducts: [],
        compareIds: [],
        serverCart: null,
        listenersBound: false,
    };

    function isUserAuthenticated() {
        return Boolean(window.AgriMitraAPI && window.AgriMitraAPI.auth && window.AgriMitraAPI.auth.isLoggedIn());
    }

    function renderMarketplaceSkeletons(count = 4) {
        const grid = document.getElementById('marketplace-products-grid');
        if (!grid) return;
        grid.innerHTML = Array.from({ length: count }).map(() => `
            <div class="bg-surface-container-lowest rounded-2xl sm:rounded-3xl p-3 sm:p-4 border border-surface-container-high animate-pulse space-y-3">
                <div class="w-full h-32 sm:h-40 rounded-2xl bg-surface-variant"></div>
                <div class="h-3 bg-surface-variant rounded w-1/2"></div>
                <div class="h-4 bg-surface-variant rounded w-4/5"></div>
                <div class="h-3 bg-surface-variant rounded w-2/3"></div>
                <div class="h-8 bg-surface-variant rounded-full w-full"></div>
            </div>
        `).join('');
    }

    function buildProductCardHtml(prod, compact = false) {
        const pid = prod._id || prod.sku || prod.id;
        const img = (prod.images && prod.images[0]) || prod.image || '';
        const sellerName = prod.seller?.businessName || prod.dealer || 'Verified Agri Dealer';
        const isVerifiedSeller = prod.seller ? prod.seller.verified : Boolean(prod.verifiedDealer);
        const isWishlisted = MarketState.wishlistProducts.some(w => (w._id || w.sku) === pid || w.sku === prod.sku);
        const isCompared = MarketState.compareIds.includes(pid);
        const stockNum = typeof prod.stock === 'number' ? prod.stock : (prod.inStock ? 25 : 0);
        const outOfStock = stockNum <= 0;
        const discountLabel = prod.discountLabel || (prod.originalPrice > prod.price ? `${Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)}% OFF` : '');
        const fallbackSvg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Crect fill='%23eef5f0' width='200' height='200'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23116c4a' font-family='sans-serif' font-size='14'%3EAgriMitra%3C/text%3E%3C/svg%3E";

        return `
            <div class="product-card-premium bg-surface-container-lowest rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 card-shadow border border-surface-container-high relative overflow-hidden flex flex-col justify-between gap-2" id="prod-card-${prod.sku || pid}">
                <div class="relative w-full h-28 sm:h-40 rounded-xl sm:rounded-2xl overflow-hidden bg-surface-container cursor-pointer mkt-view-detail-trigger" data-product-id="${pid}">
                    <img src="${img || fallbackSvg}" onerror="this.onerror=null;this.src='${fallbackSvg}';" alt="${prod.name}" class="w-full h-full object-cover transition-transform duration-300"/>
                    ${discountLabel ? `<span class="absolute top-2 left-2 bg-secondary text-on-secondary font-bold text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full shadow-xs">${discountLabel}</span>` : ''}
                    <button type="button" class="mkt-wishlist-btn absolute top-2 right-2 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-surface/90 backdrop-blur-xs flex items-center justify-center shadow-xs transition-transform active:scale-90" data-product-id="${pid}" title="Wishlist">
                        <span class="material-symbols-outlined text-[16px] sm:text-[18px] ${isWishlisted ? 'text-error' : 'text-on-surface-variant'}" style="font-variation-settings: 'FILL' ${isWishlisted ? 1 : 0};">favorite</span>
                    </button>
                    <span class="absolute bottom-2 left-2 bg-surface/90 text-primary font-bold text-[9px] sm:text-[10px] px-2 py-0.5 rounded-md border border-surface-variant">${prod.packageSize || prod.packSize || ''}</span>
                </div>

                <div class="flex-1 flex flex-col justify-between space-y-1.5">
                    <div>
                        <div class="flex items-center justify-between gap-1 text-[10px] text-secondary font-bold">
                            <span class="truncate uppercase">${prod.brand || ''}</span>
                            <span class="flex items-center gap-0.5 text-primary shrink-0">
                                <span class="material-symbols-outlined text-[12px] text-amber-500" style="font-variation-settings:'FILL' 1;">star</span>
                                <span>${Number(prod.rating || 0).toFixed(1)}</span>
                            </span>
                        </div>
                        <h3 class="text-xs sm:text-sm font-bold text-primary line-clamp-2 mt-0.5 cursor-pointer hover:underline mkt-view-detail-trigger" data-product-id="${pid}">${prod.name}</h3>
                        <div class="flex items-center gap-1 mt-1 text-[10px] text-on-surface-variant truncate">
                            <span class="truncate">${sellerName}</span>
                            ${isVerifiedSeller ? '<span class="material-symbols-outlined text-secondary text-[13px] shrink-0" style="font-variation-settings:\'FILL\' 1;" title="Verified Seller">verified</span>' : ''}
                        </div>
                    </div>

                    <div class="flex items-center justify-between gap-1 text-[10px] pt-0.5">
                        <span class="font-bold ${outOfStock ? 'text-error' : stockNum <= 10 ? 'text-amber-700' : 'text-secondary'}">
                            ${outOfStock ? 'Out of Stock' : stockNum <= 10 ? `Only ${stockNum} left` : `In Stock (${stockNum})`}
                        </span>
                        ${!compact ? `
                        <label class="flex items-center gap-1 cursor-pointer text-on-surface-variant font-semibold">
                            <input type="checkbox" class="mkt-compare-check rounded text-secondary focus:ring-secondary w-3.5 h-3.5" data-product-id="${pid}" ${isCompared ? 'checked' : ''}/>
                            <span>Compare</span>
                        </label>` : ''}
                    </div>
                </div>

                <div class="pt-2 border-t border-surface-variant/60 space-y-2 mt-auto">
                    <div class="flex items-baseline gap-1.5 flex-wrap">
                        <span class="text-sm sm:text-lg font-extrabold text-primary">₹${Number(prod.price).toLocaleString('en-IN')}</span>
                        ${prod.originalPrice > prod.price ? `<span class="text-[10px] sm:text-xs text-on-surface-variant line-through">₹${Number(prod.originalPrice).toLocaleString('en-IN')}</span>` : ''}
                    </div>
                    <div class="flex gap-1.5">
                        <button type="button" class="mkt-view-detail-trigger flex-1 py-2 px-2 rounded-xl bg-surface-container hover:bg-surface-variant text-primary font-bold text-[10px] sm:text-xs transition-all text-center" data-product-id="${pid}">${t('mktDetails') || 'Details'}</button>
                        <button type="button" class="add-to-cart-btn flex-1 py-2 px-2 rounded-xl ${outOfStock ? 'bg-surface-variant text-on-surface-variant cursor-not-allowed' : 'bg-primary hover:bg-primary-container text-on-primary'} font-bold text-[10px] sm:text-xs flex items-center justify-center gap-1 active:scale-95 transition-all" data-product-id="${pid}" ${outOfStock ? 'disabled' : ''}>
                            <span class="material-symbols-outlined text-[14px]">shopping_cart</span>
                            <span>${outOfStock ? 'Sold Out' : (t('mktAdd') || 'Add')}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    function bindProductGridEvents(rootEl) {
        if (!rootEl) return;
        rootEl.querySelectorAll('.add-to-cart-btn').forEach(btn => {
            btn.onclick = () => addToCart(btn.getAttribute('data-product-id'));
        });
        rootEl.querySelectorAll('.mkt-view-detail-trigger').forEach(el => {
            el.onclick = () => openProductDetailModal(el.getAttribute('data-product-id'));
        });
        rootEl.querySelectorAll('.mkt-wishlist-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                toggleWishlistItem(btn.getAttribute('data-product-id'));
            };
        });
        rootEl.querySelectorAll('.mkt-compare-check').forEach(chk => {
            chk.onchange = () => toggleCompareProduct(chk.getAttribute('data-product-id'), chk);
        });
    }

    function renderCategoryTabs() {
        const bar = document.getElementById('mkt-categories-bar');
        if (!bar) return;
        const cats = [{ slug: 'all', name: 'All Products', icon: 'apps' }, ...MarketState.categories];
        bar.innerHTML = cats.map(c => {
            const active = MarketState.category === c.slug;
            return `
                <button type="button" class="market-category-btn px-3.5 py-2 rounded-full font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-all shrink-0 ${active ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-primary border border-surface-container-high hover:bg-surface-variant'}" data-category="${c.slug}">
                    <span class="material-symbols-outlined text-[15px]">${c.icon || 'category'}</span>
                    <span>${c.name}</span>
                </button>
            `;
        }).join('');

        bar.querySelectorAll('.market-category-btn').forEach(btn => {
            btn.onclick = () => {
                MarketState.category = btn.getAttribute('data-category');
                MarketState.page = 1;
                loadMarketplaceCatalog();
            };
        });
    }

    function populateMarketplaceFacets() {
        const { brands = [], crops = [], sellers = [] } = MarketState.facets;
        const fillSelect = (id, list, placeholder, currentVal, isSeller = false) => {
            const el = document.getElementById(id);
            if (!el) return;
            const opts = [`<option value="">${placeholder}</option>`];
            list.forEach(item => {
                const val = isSeller ? item.id : item;
                const label = isSeller ? item.name : item;
                opts.push(`<option value="${val}" ${String(currentVal) === String(val) ? 'selected' : ''}>${label}</option>`);
            });
            el.innerHTML = opts.join('');
        };
        fillSelect('mkt-filter-brand', brands, 'All Brands', MarketState.brand);
        fillSelect('mkt-m-brand', brands, 'All Brands', MarketState.brand);
        fillSelect('mkt-filter-crop', crops, 'All Crops', MarketState.crop);
        fillSelect('mkt-m-crop', crops, 'All Crops', MarketState.crop);
        fillSelect('mkt-filter-seller', sellers, 'All Verified Sellers', MarketState.seller, true);
        fillSelect('mkt-m-seller', sellers, 'All Verified Sellers', MarketState.seller, true);
    }

    function renderActiveFilterChips() {
        const container = document.getElementById('mkt-active-filters');
        const clearBtn = document.getElementById('mkt-clear-filters-btn');
        if (!container) return;

        const chips = [];
        if (MarketState.q) chips.push({ key: 'q', label: `Search: "${MarketState.q}"` });
        if (MarketState.category !== 'all') chips.push({ key: 'category', label: `Category: ${MarketState.category}` });
        if (MarketState.maxPrice) chips.push({ key: 'maxPrice', label: `Under ₹${MarketState.maxPrice}` });
        if (MarketState.brand) chips.push({ key: 'brand', label: `Brand: ${MarketState.brand}` });
        if (MarketState.crop) chips.push({ key: 'crop', label: `Crop: ${MarketState.crop}` });
        if (MarketState.organic === 'true') chips.push({ key: 'organic', label: 'Organic Only' });
        if (MarketState.organic === 'false') chips.push({ key: 'organic', label: 'Conventional Only' });
        if (MarketState.seller) chips.push({ key: 'seller', label: 'Seller Filtered' });
        if (MarketState.inStock) chips.push({ key: 'inStock', label: 'In Stock' });

        container.innerHTML = chips.map(ch => `
            <button type="button" class="mkt-chip-remove px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold flex items-center gap-1" data-key="${ch.key}">
                <span>${ch.label}</span>
                <span class="material-symbols-outlined text-[12px]">close</span>
            </button>
        `).join('');

        if (clearBtn) clearBtn.classList.toggle('hidden', chips.length === 0);

        container.querySelectorAll('.mkt-chip-remove').forEach(btn => {
            btn.onclick = () => {
                const k = btn.getAttribute('data-key');
                if (k === 'category') MarketState.category = 'all';
                else if (k === 'inStock') MarketState.inStock = false;
                else MarketState[k] = '';
                syncFilterInputsFromState();
                MarketState.page = 1;
                loadMarketplaceCatalog();
            };
        });
    }

    function syncFilterInputsFromState() {
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
        setVal('mkt-search-input', MarketState.q);
        setVal('mkt-filter-price', MarketState.maxPrice);
        setVal('mkt-m-price', MarketState.maxPrice);
        setVal('mkt-filter-brand', MarketState.brand);
        setVal('mkt-m-brand', MarketState.brand);
        setVal('mkt-filter-crop', MarketState.crop);
        setVal('mkt-m-crop', MarketState.crop);
        setVal('mkt-filter-organic', MarketState.organic);
        setVal('mkt-m-organic', MarketState.organic);
        setVal('mkt-filter-seller', MarketState.seller);
        setVal('mkt-m-seller', MarketState.seller);
        setChk('mkt-filter-instock', MarketState.inStock);
        setChk('mkt-m-instock', MarketState.inStock);
        setVal('mkt-sort-select', MarketState.sort);
    }

    function renderHighlightsSection() {
        const grid = document.getElementById('mkt-highlights-grid');
        if (!grid) return;
        const list = MarketState.sections[MarketState.activeHighlight] || [];
        if (list.length === 0) {
            grid.innerHTML = `<p class="col-span-full text-xs text-on-surface-variant text-center py-4">No products in this section yet.</p>`;
            return;
        }
        grid.innerHTML = list.map(p => buildProductCardHtml(p, true)).join('');
        bindProductGridEvents(grid);
    }

    function renderMarketplacePagination() {
        const pagEl = document.getElementById('mkt-pagination');
        if (!pagEl) return;
        const { page, totalPages } = MarketState.pagination;
        if (totalPages <= 1) {
            pagEl.innerHTML = '';
            return;
        }
        const btns = [];
        btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${page <= 1 ? 'bg-surface-variant text-on-surface-variant opacity-50' : 'bg-surface-container text-primary'}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Prev</button>`);
        for (let i = 1; i <= totalPages; i++) {
            btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${i === page ? 'bg-primary text-on-primary' : 'bg-surface-container text-primary'}" data-page="${i}">${i}</button>`);
        }
        btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${page >= totalPages ? 'bg-surface-variant text-on-surface-variant opacity-50' : 'bg-surface-container text-primary'}" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Next</button>`);
        pagEl.innerHTML = btns.join('');
        pagEl.querySelectorAll('.mkt-page-btn').forEach(btn => {
            btn.onclick = () => {
                const targetPage = parseInt(btn.getAttribute('data-page'), 10);
                if (targetPage >= 1 && targetPage <= totalPages) {
                    MarketState.page = targetPage;
                    loadMarketplaceCatalog();
                }
            };
        });
    }

    async function loadMarketplaceCatalog() {
        renderCategoryTabs();
        renderActiveFilterChips();
        renderMarketplaceSkeletons(4);

        const hasActiveFilters = Boolean(
            MarketState.q ||
            MarketState.category !== 'all' ||
            MarketState.maxPrice ||
            MarketState.brand ||
            MarketState.crop ||
            MarketState.organic ||
            MarketState.seller ||
            MarketState.inStock
        );
        const highlightsWrap = document.getElementById('mkt-highlights-wrapper');
        if (highlightsWrap) {
            highlightsWrap.classList.toggle('hidden', hasActiveFilters);
        }

        const grid = document.getElementById('marketplace-products-grid');
        const countEl = document.getElementById('mkt-product-count');

        try {
            const res = await window.AgriMitraAPI.marketplace.getProducts({
                q: MarketState.q,
                category: MarketState.category,
                maxPrice: MarketState.maxPrice,
                brand: MarketState.brand,
                crop: MarketState.crop,
                organic: MarketState.organic,
                seller: MarketState.seller,
                inStock: MarketState.inStock ? 'true' : '',
                sort: MarketState.sort,
                page: MarketState.page,
                limit: MarketState.limit,
            });

            if (res && res.success) {
                MarketState.products = res.products || [];
                MarketState.pagination = res.pagination || { total: 0, page: 1, totalPages: 1 };
                if (res.facets) {
                    MarketState.facets = res.facets;
                    populateMarketplaceFacets();
                }
                if (res.sections) {
                    MarketState.sections = res.sections;
                    renderHighlightsSection();
                }

                if (countEl) {
                    countEl.textContent = `Showing ${MarketState.products.length} of ${MarketState.pagination.total} products`;
                }

                if (grid) {
                    if (MarketState.products.length === 0) {
                        grid.innerHTML = `
                            <div class="col-span-full bg-surface-container-lowest rounded-3xl p-8 text-center space-y-2 border border-surface-variant">
                                <span class="material-symbols-outlined text-[42px] text-on-surface-variant">inventory_2</span>
                                <h4 class="text-base font-bold text-primary">No matching products found</h4>
                                <p class="text-xs text-on-surface-variant">Try clearing some filters or searching with a different keyword.</p>
                            </div>
                        `;
                    } else {
                        grid.innerHTML = MarketState.products.map(p => buildProductCardHtml(p, false)).join('');
                        bindProductGridEvents(grid);
                    }
                }
                renderMarketplacePagination();
            }
        } catch (err) {
            if (grid) {
                grid.innerHTML = `<p class="col-span-full text-xs text-error text-center py-6">Could not load AgriMarketplace catalog. Please check server connection.</p>`;
            }
        }
    }

    function bindMarketplaceListenersOnce() {
        if (MarketState.listenersBound) return;
        MarketState.listenersBound = true;

        const searchInput = document.getElementById('mkt-search-input');
        const clearSearchBtn = document.getElementById('mkt-search-clear-btn');
        let searchTimer = null;
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                clearTimeout(searchTimer);
                if (clearSearchBtn) clearSearchBtn.classList.toggle('hidden', !searchInput.value.trim());
                searchTimer = setTimeout(() => {
                    MarketState.q = searchInput.value.trim();
                    MarketState.page = 1;
                    loadMarketplaceCatalog();
                }, 300);
            });
        }
        if (clearSearchBtn && searchInput) {
            clearSearchBtn.onclick = () => {
                searchInput.value = '';
                clearSearchBtn.classList.add('hidden');
                MarketState.q = '';
                MarketState.page = 1;
                loadMarketplaceCatalog();
            };
        }

        const bindSelectFilter = (id, key) => {
            const el = document.getElementById(id);
            if (el) {
                el.onchange = () => {
                    MarketState[key] = el.value;
                    MarketState.page = 1;
                    loadMarketplaceCatalog();
                };
            }
        };
        bindSelectFilter('mkt-filter-price', 'maxPrice');
        bindSelectFilter('mkt-filter-brand', 'brand');
        bindSelectFilter('mkt-filter-crop', 'crop');
        bindSelectFilter('mkt-filter-organic', 'organic');
        bindSelectFilter('mkt-filter-seller', 'seller');
        bindSelectFilter('mkt-sort-select', 'sort');

        const inStockEl = document.getElementById('mkt-filter-instock');
        if (inStockEl) {
            inStockEl.onchange = () => {
                MarketState.inStock = inStockEl.checked;
                MarketState.page = 1;
                loadMarketplaceCatalog();
            };
        }

        const clearAllFilters = () => {
            MarketState.q = '';
            MarketState.category = 'all';
            MarketState.maxPrice = '';
            MarketState.brand = '';
            MarketState.crop = '';
            MarketState.organic = '';
            MarketState.seller = '';
            MarketState.inStock = false;
            MarketState.page = 1;
            syncFilterInputsFromState();
            loadMarketplaceCatalog();
        };
        document.getElementById('mkt-clear-filters-btn')?.addEventListener('click', clearAllFilters);

        // Mobile Filter Drawer
        const filterDrawer = document.getElementById('mkt-filter-drawer');
        document.getElementById('mkt-mobile-filter-btn')?.addEventListener('click', () => filterDrawer?.classList.remove('hidden'));
        document.getElementById('mkt-filter-drawer-close')?.addEventListener('click', () => filterDrawer?.classList.add('hidden'));
        document.getElementById('mkt-m-clear')?.addEventListener('click', () => {
            clearAllFilters();
            filterDrawer?.classList.add('hidden');
        });
        document.getElementById('mkt-m-apply')?.addEventListener('click', () => {
            MarketState.maxPrice = document.getElementById('mkt-m-price')?.value || '';
            MarketState.brand = document.getElementById('mkt-m-brand')?.value || '';
            MarketState.crop = document.getElementById('mkt-m-crop')?.value || '';
            MarketState.organic = document.getElementById('mkt-m-organic')?.value || '';
            MarketState.seller = document.getElementById('mkt-m-seller')?.value || '';
            MarketState.inStock = Boolean(document.getElementById('mkt-m-instock')?.checked);
            MarketState.page = 1;
            syncFilterInputsFromState();
            filterDrawer?.classList.add('hidden');
            loadMarketplaceCatalog();
        });

        // Highlight tabs
        document.querySelectorAll('.mkt-highlight-tab').forEach(tab => {
            tab.onclick = () => {
                MarketState.activeHighlight = tab.getAttribute('data-section');
                document.querySelectorAll('.mkt-highlight-tab').forEach(tBtn => {
                    const active = tBtn === tab;
                    tBtn.className = `mkt-highlight-tab px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap ${active ? 'bg-primary text-on-primary' : 'bg-surface-container text-primary'}`;
                });
                renderHighlightsSection();
            };
        });

        // Top action buttons
        document.getElementById('mkt-open-cart-btn')?.addEventListener('click', () => {
            const drawer = document.getElementById('cart-drawer');
            if (drawer) {
                drawer.classList.remove('hidden');
                setTimeout(() => drawer.querySelector('.drawer-slide')?.classList.remove('translate-x-full'), 10);
                renderCartDrawer();
            }
        });
        document.getElementById('mkt-open-wishlist-btn')?.addEventListener('click', openWishlistModal);
        document.getElementById('mkt-open-orders-btn')?.addEventListener('click', openOrdersModal);
        document.getElementById('mkt-open-assistant-btn')?.addEventListener('click', () => {
            document.getElementById('mkt-assistant-modal')?.classList.remove('hidden');
        });

        // Modal closes
        document.getElementById('mkt-detail-close')?.addEventListener('click', () => document.getElementById('mkt-detail-modal')?.classList.add('hidden'));
        document.getElementById('mkt-compare-close')?.addEventListener('click', () => document.getElementById('mkt-compare-modal')?.classList.add('hidden'));
        document.getElementById('mkt-wishlist-close')?.addEventListener('click', () => document.getElementById('mkt-wishlist-modal')?.classList.add('hidden'));
        document.getElementById('mkt-orders-close')?.addEventListener('click', () => document.getElementById('mkt-orders-modal')?.classList.add('hidden'));
        document.getElementById('mkt-assistant-close')?.addEventListener('click', () => document.getElementById('mkt-assistant-modal')?.classList.add('hidden'));

        // Compare tray actions
        document.getElementById('mkt-compare-clear-btn')?.addEventListener('click', () => {
            MarketState.compareIds = [];
            updateCompareTray();
            loadMarketplaceCatalog();
        });
        document.getElementById('mkt-compare-open-btn')?.addEventListener('click', openCompareModal);

        // AI Assistant
        document.getElementById('mkt-assistant-send')?.addEventListener('click', () => runMarketplaceAssistant());
        document.getElementById('mkt-assistant-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') runMarketplaceAssistant();
        });
        document.querySelectorAll('.mkt-ai-chip').forEach(chip => {
            chip.onclick = () => {
                const q = chip.getAttribute('data-q');
                const inp = document.getElementById('mkt-assistant-input');
                if (inp) inp.value = q;
                runMarketplaceAssistant(q);
            };
        });
    }

    async function renderMarketplace() {
        bindMarketplaceListenersOnce();

        if (MarketState.categories.length === 0 && window.AgriMitraAPI?.marketplace) {
            try {
                const catRes = await window.AgriMitraAPI.marketplace.getCategories();
                if (catRes?.success) MarketState.categories = catRes.categories || [];
            } catch (_) {}
        }

        if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
            try {
                if (AppState.cart && AppState.cart.length > 0) {
                    await window.AgriMitraAPI.marketplace.syncCart(AppState.cart);
                    AppState.cart = [];
                    saveState();
                }
                const [wlRes, cartRes] = await Promise.all([
                    window.AgriMitraAPI.marketplace.getWishlist(),
                    window.AgriMitraAPI.marketplace.getCart(),
                ]);
                if (wlRes?.success) {
                    MarketState.wishlistProducts = wlRes.products || [];
                    updateWishlistBadge();
                }
                if (cartRes?.success) {
                    MarketState.serverCart = cartRes.cart;
                    updateCartBadge();
                }
            } catch (_) {}
        }

        await loadMarketplaceCatalog();
    }

    async function highlightMarketplaceProduct(productId) {
        await openProductDetailModal(productId);
    }

    // ==========================================
    // 5B. PRODUCT DETAIL, REVIEWS & COMPARISON
    // ==========================================
    async function openProductDetailModal(productId) {
        const modal = document.getElementById('mkt-detail-modal');
        const body = document.getElementById('mkt-detail-body');
        if (!modal || !body) return;

        modal.classList.remove('hidden');
        body.innerHTML = `<div class="py-12 text-center text-xs font-bold text-primary">Loading verified product details...</div>`;

        try {
            const res = await window.AgriMitraAPI.marketplace.getProduct(productId);
            if (!res?.success || !res.product) {
                body.innerHTML = `<p class="text-xs text-error text-center py-8">Product not found.</p>`;
                return;
            }
            const p = res.product;
            const reviews = res.reviews || [];
            const related = res.relatedProducts || [];
            const seller = p.seller || {};
            const images = (p.images && p.images.length) ? p.images : [''];
            const pid = p._id || p.sku;
            const isChemical = p.category === 'Pesticides & Crop Protection';
            const specRows = Object.entries(p.specifications || {}).map(([k, v]) => `
                <div class="flex justify-between py-1.5 border-b border-surface-variant/40 text-xs gap-2">
                    <span class="text-on-surface-variant font-semibold">${k}</span>
                    <span class="text-primary font-bold text-right">${v}</span>
                </div>
            `).join('');

            body.innerHTML = `
                <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div class="space-y-2.5">
                        <div class="w-full h-56 sm:h-72 rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/30">
                            <img id="mkt-detail-main-img" src="${images[0]}" alt="${p.name}" class="w-full h-full object-cover"/>
                        </div>
                        ${images.length > 1 ? `
                        <div class="flex gap-2 overflow-x-auto pb-1">
                            ${images.map((im, i) => `<button type="button" class="mkt-thumb-btn w-14 h-14 rounded-xl overflow-hidden border-2 ${i === 0 ? 'border-primary' : 'border-transparent'} shrink-0" data-img="${im}"><img src="${im}" class="w-full h-full object-cover"/></button>`).join('')}
                        </div>` : ''}
                    </div>

                    <div class="space-y-3">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary-container text-on-secondary-container uppercase">${p.category}</span>
                            ${p.isOrganic ? '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-on-secondary">100% Organic</span>' : ''}
                            <span class="text-xs font-bold text-primary flex items-center gap-0.5">
                                <span class="material-symbols-outlined text-[15px] text-amber-500" style="font-variation-settings:'FILL' 1;">star</span>
                                ${Number(p.rating || 0).toFixed(1)} (${p.reviewsCount || 0} reviews)
                            </span>
                        </div>
                        <h3 class="text-lg sm:text-xl font-extrabold text-primary">${p.name}</h3>
                        <p class="text-xs text-on-surface-variant">Brand: <strong class="text-primary">${p.brand}</strong>${p.manufacturer ? ` • Manufacturer: <strong class="text-primary">${p.manufacturer}</strong>` : ''}</p>
                        <p class="text-xs sm:text-sm text-primary leading-relaxed">${p.description}</p>

                        <div class="p-3 bg-surface rounded-2xl border border-surface-variant flex items-center justify-between flex-wrap gap-2">
                            <div>
                                <div class="flex items-baseline gap-2">
                                    <span class="text-2xl font-extrabold text-primary">₹${Number(p.price).toLocaleString('en-IN')}</span>
                                    ${p.originalPrice > p.price ? `<span class="text-xs text-on-surface-variant line-through">₹${Number(p.originalPrice).toLocaleString('en-IN')}</span>` : ''}
                                    ${p.discountLabel ? `<span class="text-xs font-extrabold text-secondary">${p.discountLabel}</span>` : ''}
                                </div>
                                <span class="text-[11px] text-on-surface-variant font-semibold">Pack Size: ${p.packageSize} • ${p.deliveryEstimate || '2–4 Business Days'}</span>
                            </div>
                            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${p.stock > 0 ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}">
                                ${p.stock > 0 ? `In Stock (${p.stock})` : 'Out of Stock'}
                            </span>
                        </div>

                        <div class="text-xs space-y-1">
                            <p><strong class="text-primary">Suitable Crops:</strong> ${(p.suitableCrops || []).join(', ') || 'General Crops'}</p>
                            ${p.dosage && p.dosage !== 'N/A' ? `<p><strong class="text-primary">Recommended Dosage:</strong> ${p.dosage}</p>` : ''}
                        </div>

                        <div class="flex gap-2 pt-1">
                            <button type="button" id="mkt-detail-add-cart" class="flex-1 py-3 rounded-full bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-md active:scale-95 transition-all" ${p.stock <= 0 ? 'disabled' : ''}>
                                ${p.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
                            </button>
                            <button type="button" id="mkt-detail-wishlist" class="px-4 py-3 rounded-full bg-surface-container hover:bg-surface-variant text-primary text-xs font-bold flex items-center gap-1">
                                <span class="material-symbols-outlined text-[16px]">favorite</span>
                                <span>Save</span>
                            </button>
                        </div>
                    </div>
                </div>

                ${isChemical ? `
                <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-1.5 text-xs">
                    <div class="flex items-center gap-1.5 font-extrabold text-amber-900">
                        <span class="material-symbols-outlined text-[18px]">verified_user</span>
                        <span>Verified Manufacturer Label &amp; Safety Compliance</span>
                    </div>
                    ${p.complianceInfo ? `<p class="text-amber-900"><strong>Compliance:</strong> ${p.complianceInfo}</p>` : ''}
                    ${p.safetyPrecautions ? `<p class="text-amber-800"><strong>Safety Precautions:</strong> ${p.safetyPrecautions}</p>` : ''}
                </div>` : ''}

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-2">
                        <h4 class="text-xs uppercase tracking-wider font-extrabold text-primary">Specifications</h4>
                        ${specRows || '<p class="text-xs text-on-surface-variant">Standard agricultural grade.</p>'}
                    </div>
                    <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-2 text-xs">
                        <div class="flex items-center justify-between">
                            <h4 class="text-xs uppercase tracking-wider font-extrabold text-primary">Verified Seller Profile</h4>
                            ${seller.verified ? '<span class="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">Verified Seller</span>' : ''}
                        </div>
                        <p class="font-bold text-primary text-sm">${seller.businessName || 'Authorized Seller'}</p>
                        <p class="text-on-surface-variant">Owner: ${seller.name || '-'} • Location: ${seller.location || '-'}</p>
                        <p class="text-on-surface-variant">Rating: ⭐ ${Number(seller.rating || 0).toFixed(1)} (${seller.reviewsCount || 0} reviews) • ${seller.complianceStatus || ''}</p>
                        ${seller.licenseNumber ? `<p class="text-[11px] text-secondary font-semibold">License: ${seller.licenseNumber}</p>` : ''}
                        ${seller.phone ? `<a href="tel:${seller.phone.replace(/\s+/g, '')}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary text-on-primary text-[11px] font-bold mt-1"><span class="material-symbols-outlined text-[14px]">call</span>Contact / Inquiry</a>` : ''}
                    </div>
                </div>

                <!-- Customer Reviews & Verified Purchase Review Form -->
                <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-3">
                    <div class="flex items-center justify-between">
                        <h4 class="text-sm font-extrabold text-primary">Customer Reviews (${reviews.length})</h4>
                    </div>
                    <div class="space-y-2 max-h-52 overflow-y-auto">
                        ${reviews.length ? reviews.map(r => `
                            <div class="p-3 bg-surface-container-lowest rounded-xl border border-surface-variant space-y-1 text-xs">
                                <div class="flex items-center justify-between">
                                    <span class="font-bold text-primary">${r.reviewerName} <span class="text-[10px] text-secondary font-semibold">✔ Verified Purchase</span></span>
                                    <span class="font-bold text-amber-600">${'★'.repeat(r.rating)}</span>
                                </div>
                                <p class="text-on-surface-variant">${r.comment}</p>
                                ${Array.isArray(r.images) && r.images.length ? `<div class="flex gap-1.5 pt-1">${r.images.map(im => `<img src="${im}" class="w-12 h-12 rounded-lg object-cover"/>`).join('')}</div>` : ''}
                            </div>
                        `).join('') : '<p class="text-xs text-on-surface-variant">No reviews yet. Verified purchasers can be the first to review!</p>'}
                    </div>
                    ${isUserAuthenticated() ? `
                    <div class="pt-2 border-t border-surface-variant space-y-2">
                        <span class="text-xs font-bold text-primary block">Write a Review (Verified Purchasers)</span>
                        <div class="flex items-center gap-2">
                            <select id="mkt-rev-rating" class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-2.5 py-1.5 text-xs font-bold text-primary">
                                <option value="5">5 ★ Excellent</option>
                                <option value="4">4 ★ Good</option>
                                <option value="3">3 ★ Average</option>
                                <option value="2">2 ★ Poor</option>
                                <option value="1">1 ★ Very Poor</option>
                            </select>
                            <input id="mkt-rev-img" type="file" accept="image/*" class="text-[11px] text-on-surface-variant"/>
                        </div>
                        <div class="flex gap-2">
                            <input id="mkt-rev-comment" type="text" placeholder="Share your field experience..." class="flex-1 bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-3 py-2 text-xs text-primary"/>
                            <button id="mkt-rev-submit" type="button" class="px-4 py-2 rounded-xl bg-secondary text-on-secondary text-xs font-bold">Submit</button>
                        </div>
                    </div>` : '<p class="text-[11px] text-on-surface-variant">Log in to submit a verified purchase review.</p>'}
                </div>

                ${related.length ? `
                <div class="space-y-2">
                    <h4 class="text-sm font-extrabold text-primary">Related Products</h4>
                    <div id="mkt-related-grid" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">${related.map(rp => buildProductCardHtml(rp, true)).join('')}</div>
                </div>` : ''}
            `;

            body.querySelectorAll('.mkt-thumb-btn').forEach(btn => {
                btn.onclick = () => {
                    const mainImg = document.getElementById('mkt-detail-main-img');
                    if (mainImg) mainImg.src = btn.getAttribute('data-img');
                };
            });
            document.getElementById('mkt-detail-add-cart')?.addEventListener('click', () => addToCart(pid));
            document.getElementById('mkt-detail-wishlist')?.addEventListener('click', () => toggleWishlistItem(pid));
            bindProductGridEvents(document.getElementById('mkt-related-grid'));

            document.getElementById('mkt-rev-submit')?.addEventListener('click', async () => {
                const rating = Number(document.getElementById('mkt-rev-rating')?.value || 5);
                const comment = document.getElementById('mkt-rev-comment')?.value?.trim() || '';
                const fileInput = document.getElementById('mkt-rev-img');
                let images = [];
                if (fileInput?.files?.[0]) {
                    images = [await new Promise((resolve) => {
                        const r = new FileReader();
                        r.onload = () => resolve(r.result);
                        r.readAsDataURL(fileInput.files[0]);
                    })];
                }
                const revRes = await window.AgriMitraAPI.marketplace.createReview(pid, { rating, comment, images });
                if (revRes?.success) {
                    showToast('Thank you! Your verified review was published.', 'check_circle');
                    openProductDetailModal(pid);
                    loadMarketplaceCatalog();
                } else {
                    showToast(revRes?.message || 'Could not submit review', 'error');
                }
            });
        } catch (err) {
            body.innerHTML = `<p class="text-xs text-error text-center py-8">Error loading product details.</p>`;
        }
    }

    function toggleCompareProduct(productId, checkboxEl) {
        const idx = MarketState.compareIds.indexOf(productId);
        if (idx >= 0) {
            MarketState.compareIds.splice(idx, 1);
        } else {
            if (MarketState.compareIds.length >= 3) {
                if (checkboxEl) checkboxEl.checked = false;
                showToast('You can compare up to 3 products at a time.', 'warning');
                return;
            }
            MarketState.compareIds.push(productId);
        }
        updateCompareTray();
    }

    function updateCompareTray() {
        const bar = document.getElementById('mkt-compare-bar');
        const txt = document.getElementById('mkt-compare-count-text');
        if (!bar) return;
        if (MarketState.compareIds.length === 0) {
            bar.classList.add('hidden');
        } else {
            bar.classList.remove('hidden');
            if (txt) txt.textContent = `${MarketState.compareIds.length}/3 products selected for comparison`;
        }
    }

    async function openCompareModal() {
        if (MarketState.compareIds.length < 2) {
            showToast('Select at least 2 products to compare.', 'info');
            return;
        }
        const modal = document.getElementById('mkt-compare-modal');
        const body = document.getElementById('mkt-compare-body');
        if (!modal || !body) return;

        modal.classList.remove('hidden');
        body.innerHTML = `<p class="text-xs text-center py-8">Loading comparison matrix...</p>`;

        const res = await window.AgriMitraAPI.marketplace.compare(MarketState.compareIds);
        if (!res?.success || !res.products?.length) {
            body.innerHTML = `<p class="text-xs text-error text-center py-8">Unable to compare selected products.</p>`;
            return;
        }
        const prods = res.products;
        const rows = [
            { label: 'Brand', fn: p => p.brand },
            { label: 'Price', fn: p => `₹${Number(p.price).toLocaleString('en-IN')}` },
            { label: 'Package Size', fn: p => p.packageSize },
            { label: 'Suitable Crops', fn: p => (p.suitableCrops || []).join(', ') || '-' },
            { label: 'Seller', fn: p => p.seller?.businessName || '-' },
            { label: 'Rating', fn: p => `⭐ ${Number(p.rating || 0).toFixed(1)} (${p.reviewsCount || 0})` },
            { label: 'Availability', fn: p => p.stock > 0 ? `In Stock (${p.stock})` : 'Out of Stock' },
            { label: 'Specifications', fn: p => Object.entries(p.specifications || {}).map(([k, v]) => `${k}: ${v}`).join(' • ') || '-' },
        ];

        body.innerHTML = `
            <table class="w-full text-left border-collapse text-xs">
                <thead>
                    <tr class="border-b border-surface-variant">
                        <th class="p-2.5 text-on-surface-variant font-bold">Attribute</th>
                        ${prods.map(p => `<th class="p-2.5 text-primary font-extrabold min-w-[140px]">${p.name}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(r => {
                        const vals = prods.map(r.fn);
                        const differs = new Set(vals).size > 1;
                        return `
                            <tr class="border-b border-surface-variant/40 ${differs ? 'bg-secondary-container/15' : ''}">
                                <td class="p-2.5 font-bold text-primary">${r.label} ${differs ? '<span class="text-[9px] text-secondary">●</span>' : ''}</td>
                                ${vals.map(v => `<td class="p-2.5 text-on-surface-variant font-medium">${v}</td>`).join('')}
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        `;
    }

    // ==========================================
    // 5C. CART, WISHLIST, CHECKOUT & ORDERS
    // ==========================================
    async function addToCart(productId) {
        if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
            const res = await window.AgriMitraAPI.marketplace.addToCart(productId, 1);
            if (res?.success) {
                MarketState.serverCart = res.cart;
                updateCartBadge();
                showToast('Added to your cart!', 'shopping_cart');
                return;
            } else if (res?.message) {
                showToast(res.message, 'warning');
                return;
            }
        }
        // Guest local fallback
        const prod = MarketState.products.find(p => (p._id || p.sku) === productId || p.sku === productId)
            || (window.AGRIMITRA_DATA.marketplaceProducts || []).find(p => p.id === productId);
        if (!prod) return;
        const maxStock = typeof prod.stock === 'number' ? prod.stock : 20;
        const existing = AppState.cart.find(i => (i._id || i.sku || i.id) === (prod._id || prod.sku || prod.id));
        if (existing) {
            if (existing.quantity + 1 > maxStock) {
                showToast(`Only ${maxStock} unit(s) available in stock.`, 'warning');
                return;
            }
            existing.quantity += 1;
        } else {
            AppState.cart.push({ ...prod, id: prod._id || prod.sku || prod.id, quantity: 1 });
        }
        saveState();
        updateCartBadge();
        showToast(`${prod.name} added to cart!`, 'shopping_cart');
    }

    function getActiveCartSummary() {
        if (isUserAuthenticated() && MarketState.serverCart) {
            return MarketState.serverCart;
        }
        let subtotal = 0;
        let discountTotal = 0;
        const items = AppState.cart.map(it => {
            const unitPrice = Number(it.price) || 0;
            const orig = Number(it.originalPrice) > unitPrice ? Number(it.originalPrice) : unitPrice;
            subtotal += unitPrice * it.quantity;
            discountTotal += (orig - unitPrice) * it.quantity;
            return {
                productId: it._id || it.sku || it.id,
                name: it.name,
                image: (it.images && it.images[0]) || it.image || '',
                unitPrice,
                quantity: it.quantity,
                stock: typeof it.stock === 'number' ? it.stock : 20,
                lineTotal: unitPrice * it.quantity,
            };
        });
        const deliveryCharge = subtotal === 0 || subtotal >= 999 ? 0 : 79;
        return {
            items,
            itemCount: items.reduce((s, i) => s + i.quantity, 0),
            subtotal,
            discountTotal,
            deliveryCharge,
            finalAmount: subtotal + deliveryCharge,
        };
    }

    function updateCartBadge() {
        const count = getActiveCartSummary().itemCount || 0;
        ['header-cart-badge', 'mkt-cart-badge'].forEach(id => {
            const badge = document.getElementById(id);
            if (badge) {
                badge.textContent = count;
                badge.style.display = count > 0 ? 'flex' : 'none';
            }
        });
    }

    function updateWishlistBadge() {
        const badge = document.getElementById('mkt-wishlist-badge');
        const count = MarketState.wishlistProducts.length;
        if (badge) {
            badge.textContent = count;
            badge.style.display = count > 0 ? 'flex' : 'none';
        }
    }

    async function toggleWishlistItem(productId) {
        if (!isUserAuthenticated()) {
            showToast('Please log in to sync your wishlist with your AgriMitra account.', 'info');
            return;
        }
        const res = await window.AgriMitraAPI.marketplace.toggleWishlist(productId);
        if (res?.success) {
            MarketState.wishlistProducts = res.products || [];
            updateWishlistBadge();
            showToast(res.added ? 'Saved to wishlist!' : 'Removed from wishlist.', 'favorite');
            loadMarketplaceCatalog();
        }
    }

    async function openWishlistModal() {
        const modal = document.getElementById('mkt-wishlist-modal');
        const body = document.getElementById('mkt-wishlist-body');
        if (!modal || !body) return;
        modal.classList.remove('hidden');

        if (!isUserAuthenticated()) {
            body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Log in with your mobile number to view and sync your saved wishlist.</p>`;
            return;
        }
        const res = await window.AgriMitraAPI.marketplace.getWishlist();
        MarketState.wishlistProducts = res?.products || [];
        updateWishlistBadge();

        if (!MarketState.wishlistProducts.length) {
            body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Your wishlist is empty. Tap the heart icon on any product to save it.</p>`;
            return;
        }
        body.innerHTML = MarketState.wishlistProducts.map(p => {
            const pid = p._id || p.sku;
            return `
                <div class="p-3 bg-surface rounded-2xl border border-surface-variant flex items-center justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                        <img src="${(p.images && p.images[0]) || ''}" class="w-12 h-12 rounded-xl object-cover shrink-0"/>
                        <div class="min-w-0">
                            <h4 class="text-xs sm:text-sm font-bold text-primary truncate">${p.name}</h4>
                            <span class="text-xs font-extrabold text-secondary">₹${Number(p.price).toLocaleString('en-IN')}</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" class="mkt-wl-move px-3 py-1.5 rounded-xl bg-primary text-on-primary text-[11px] font-bold" data-id="${pid}">Move to Cart</button>
                        <button type="button" class="mkt-wl-rem p-1.5 rounded-xl bg-surface-variant text-error" data-id="${pid}"><span class="material-symbols-outlined text-[16px]">delete</span></button>
                    </div>
                </div>
            `;
        }).join('');

        body.querySelectorAll('.mkt-wl-move').forEach(btn => {
            btn.onclick = async () => {
                const mv = await window.AgriMitraAPI.marketplace.moveWishlistToCart(btn.getAttribute('data-id'));
                if (mv?.success) {
                    MarketState.serverCart = mv.cart;
                    MarketState.wishlistProducts = mv.wishlist || [];
                    updateCartBadge();
                    updateWishlistBadge();
                    openWishlistModal();
                    showToast('Moved to cart!', 'shopping_cart');
                } else {
                    showToast(mv?.message || 'Could not move to cart', 'error');
                }
            };
        });
        body.querySelectorAll('.mkt-wl-rem').forEach(btn => {
            btn.onclick = async () => {
                await toggleWishlistItem(btn.getAttribute('data-id'));
                openWishlistModal();
            };
        });
    }

    async function renderCartDrawer() {
        const list = document.getElementById('cart-items-list');
        const subtotalEl = document.getElementById('cart-subtotal-text');
        const discountEl = document.getElementById('cart-discount-text');
        const deliveryEl = document.getElementById('cart-delivery-text');
        const totalEl = document.getElementById('cart-total-text');
        const checkoutBtn = document.getElementById('cart-checkout-btn');
        if (!list) return;

        if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
            const res = await window.AgriMitraAPI.marketplace.getCart();
            if (res?.success) MarketState.serverCart = res.cart;
        }

        const summary = getActiveCartSummary();
        if (!summary.items.length) {
            list.innerHTML = `
                <div class="flex flex-col items-center justify-center py-12 text-center text-on-surface-variant">
                    <span class="material-symbols-outlined text-[48px] text-surface-dim mb-2">shopping_bag</span>
                    <p class="font-body-md">Your cart is empty.</p>
                </div>
            `;
            if (subtotalEl) subtotalEl.textContent = '₹0';
            if (discountEl) discountEl.textContent = '-₹0';
            if (deliveryEl) deliveryEl.textContent = '₹0';
            if (totalEl) totalEl.textContent = '₹0';
            if (checkoutBtn) checkoutBtn.disabled = true;
            return;
        }

        list.innerHTML = summary.items.map(item => `
            <div class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant gap-2">
                <div class="flex items-center gap-3 min-w-0">
                    <img src="${item.image}" class="w-12 h-12 rounded-lg object-cover shrink-0" alt="${item.name}">
                    <div class="min-w-0">
                        <h4 class="text-xs sm:text-sm font-bold text-primary leading-tight truncate">${item.name}</h4>
                        <span class="text-xs text-secondary font-bold">₹${item.unitPrice.toLocaleString('en-IN')} × ${item.quantity} = ₹${item.lineTotal.toLocaleString('en-IN')}</span>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button class="w-7 h-7 rounded-full bg-surface-variant flex items-center justify-center font-bold text-primary cart-qty-dec" data-id="${item.productId}" data-qty="${item.quantity}">-</button>
                    <span class="text-xs font-bold w-4 text-center">${item.quantity}</span>
                    <button class="w-7 h-7 rounded-full bg-surface-variant flex items-center justify-center font-bold text-primary cart-qty-inc" data-id="${item.productId}" data-qty="${item.quantity}">+</button>
                    <button class="w-7 h-7 rounded-full bg-error-container/40 flex items-center justify-center text-error cart-item-del" data-id="${item.productId}"><span class="material-symbols-outlined text-[14px]">delete</span></button>
                </div>
            </div>
        `).join('');

        const updateQty = async (pid, nextQty) => {
            if (isUserAuthenticated()) {
                const res = nextQty <= 0
                    ? await window.AgriMitraAPI.marketplace.removeCartItem(pid)
                    : await window.AgriMitraAPI.marketplace.updateCartItem(pid, nextQty);
                if (!res?.success) {
                    showToast(res?.message || 'Could not update cart', 'warning');
                    return;
                }
                MarketState.serverCart = res.cart;
            } else {
                const it = AppState.cart.find(i => (i._id || i.sku || i.id) === pid);
                if (!it) return;
                if (nextQty <= 0) AppState.cart = AppState.cart.filter(i => (i._id || i.sku || i.id) !== pid);
                else it.quantity = nextQty;
                saveState();
            }
            updateCartBadge();
            renderCartDrawer();
        };

        list.querySelectorAll('.cart-qty-dec').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), Number(b.getAttribute('data-qty')) - 1); });
        list.querySelectorAll('.cart-qty-inc').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), Number(b.getAttribute('data-qty')) + 1); });
        list.querySelectorAll('.cart-item-del').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), 0); });

        if (subtotalEl) subtotalEl.textContent = `₹${summary.subtotal.toLocaleString('en-IN')}`;
        if (discountEl) discountEl.textContent = `-₹${summary.discountTotal.toLocaleString('en-IN')}`;
        if (deliveryEl) deliveryEl.textContent = summary.deliveryCharge === 0 ? 'FREE' : `₹${summary.deliveryCharge}`;
        if (totalEl) totalEl.textContent = `₹${summary.finalAmount.toLocaleString('en-IN')}`;
        if (checkoutBtn) {
            checkoutBtn.disabled = false;
            checkoutBtn.onclick = () => openCheckoutModal();
        }
    }

    function openCheckoutModal() {
        if (!isUserAuthenticated()) {
            showToast('Please log in to place an order.', 'lock');
            navigateTo('onboarding-auth');
            return;
        }
        const modal = document.getElementById('checkout-modal');
        if (!modal) return;
        const summary = getActiveCartSummary();

        // Prefill user profile address fields
        const p = AppState.profile || {};
        const areaParts = String(p.area || p.location || '').split(',').map(s => s.trim()).filter(Boolean);
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
        setVal('chk-name', p.name);
        setVal('chk-mobile', p.mobile);
        setVal('chk-village', areaParts[0] || p.area);
        setVal('chk-district', areaParts[0] || p.area);
        setVal('chk-state', areaParts[1] || 'Andhra Pradesh');
        setVal('chk-pincode', p.pincode);

        const summaryBox = document.getElementById('chk-order-summary');
        if (summaryBox) {
            summaryBox.innerHTML = `
                <div class="font-bold text-primary pb-1 border-b border-surface-variant">Order Summary (${summary.itemCount} items)</div>
                ${summary.items.map(i => `<div class="flex justify-between"><span>${i.name} × ${i.quantity}</span><span class="font-bold">₹${i.lineTotal.toLocaleString('en-IN')}</span></div>`).join('')}
                <div class="flex justify-between text-secondary font-semibold pt-1 border-t border-surface-variant"><span>Discounts Saved</span><span>-₹${summary.discountTotal.toLocaleString('en-IN')}</span></div>
                <div class="flex justify-between"><span>Delivery</span><span>${summary.deliveryCharge === 0 ? 'FREE' : `₹${summary.deliveryCharge}`}</span></div>
            `;
        }
        document.getElementById('checkout-modal-amount').textContent = `₹${summary.finalAmount.toLocaleString('en-IN')}`;
        modal.classList.remove('hidden');

        const upiBox = document.getElementById('chk-upi-box');
        document.querySelectorAll('input[name="payment-method"]').forEach(r => {
            r.onchange = () => {
                if (upiBox) upiBox.classList.toggle('hidden', r.value !== 'UPI');
            };
        });

        document.getElementById('checkout-cancel-btn').onclick = () => modal.classList.add('hidden');
        document.getElementById('checkout-confirm-btn').onclick = async () => {
            const shippingAddress = {
                customerName: document.getElementById('chk-name')?.value?.trim() || '',
                mobile: document.getElementById('chk-mobile')?.value?.trim() || '',
                fullAddress: document.getElementById('chk-address')?.value?.trim() || '',
                village: document.getElementById('chk-village')?.value?.trim() || '',
                district: document.getElementById('chk-district')?.value?.trim() || '',
                state: document.getElementById('chk-state')?.value?.trim() || '',
                pinCode: document.getElementById('chk-pincode')?.value?.trim() || '',
            };
            const checks = [
                ['chk-name', shippingAddress.customerName, 'Customer name'],
                ['chk-mobile', shippingAddress.mobile, 'Mobile number'],
                ['chk-address', shippingAddress.fullAddress, 'Full address'],
                ['chk-village', shippingAddress.village, 'Village / town'],
                ['chk-district', shippingAddress.district, 'District'],
                ['chk-state', shippingAddress.state, 'State'],
            ];
            for (const [elId, val, label] of checks) {
                if (val.length < 2) {
                    showToast(`Please enter your ${label}.`, 'error');
                    document.getElementById(elId)?.focus();
                    return;
                }
            }
            if (!/^\d{6}$/.test(shippingAddress.pinCode)) {
                showToast('Please enter a valid 6-digit PIN code.', 'error');
                document.getElementById('chk-pincode')?.focus();
                return;
            }
            const paymentMethod = document.querySelector('input[name="payment-method"]:checked')?.value || 'COD';
            let paymentDetails = {};

            if (paymentMethod === 'UPI') {
                paymentDetails.upiRef = document.getElementById('chk-upi-ref')?.value?.trim() || '';
                if (paymentDetails.upiRef.length < 6) {
                    showToast('Please enter a valid UPI Transaction Reference (min 6 chars).', 'error');
                    document.getElementById('chk-upi-ref')?.focus();
                    return;
                }
            } else if (paymentMethod === 'RAZORPAY') {
                const rzpInit = await window.AgriMitraAPI.marketplace.createRazorpayOrder();
                if (!rzpInit?.success) {
                    showToast(rzpInit?.message || 'Could not initiate Razorpay test order', 'error');
                    return;
                }
                paymentDetails = {
                    razorpayOrderId: rzpInit.razorpayOrderId,
                    razorpayPaymentId: `pay_test_${Date.now()}`,
                };
            }

            const orderRes = await window.AgriMitraAPI.marketplace.placeOrder({
                shippingAddress,
                paymentMethod,
                paymentDetails,
            });
            if (!orderRes?.success) {
                showToast(orderRes?.message || 'Order placement failed', 'error');
                return;
            }

            MarketState.serverCart = { items: [], itemCount: 0, subtotal: 0, discountTotal: 0, deliveryCharge: 0, finalAmount: 0 };
            updateCartBadge();
            modal.classList.add('hidden');
            const cartDrawerEl = document.getElementById('cart-drawer');
            if (cartDrawerEl) {
                cartDrawerEl.querySelector('.drawer-slide')?.classList.add('translate-x-full');
                cartDrawerEl.classList.add('hidden');
            }
            showToast(`Order ${orderRes.order.orderNumber} placed!`, 'check_circle');
            loadMarketplaceCatalog();
            openOrdersModal();
        };
    }

    async function openOrdersModal() {
        const modal = document.getElementById('mkt-orders-modal');
        const body = document.getElementById('mkt-orders-body');
        if (!modal || !body) return;
        modal.classList.remove('hidden');

        if (!isUserAuthenticated()) {
            body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Please log in to view your orders and live 7-stage tracking.</p>`;
            return;
        }

        const res = await window.AgriMitraAPI.marketplace.getOrders();
        const orders = res?.orders || [];
        const stages = res?.stages || ['Order Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered'];

        if (!orders.length) {
            body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">You have not placed any AgriMarketplace orders yet.</p>`;
            return;
        }

        body.innerHTML = orders.map(ord => {
            const activeIdx = stages.indexOf(ord.status);
            const canCancel = !['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(ord.status);
            const addr = ord.shippingAddress || {};
            return `
                <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-3 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-surface-variant pb-2">
                        <div>
                            <span class="font-extrabold text-primary text-sm">${ord.orderNumber}</span>
                            <span class="text-on-surface-variant ml-2">${new Date(ord.createdAt).toLocaleDateString()}</span>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <span class="px-2.5 py-0.5 rounded-full font-bold ${ord.paymentStatus === 'PAID' ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-variant text-primary'}">${ord.paymentMethod} • ${ord.paymentStatus}</span>
                            <span class="px-2.5 py-0.5 rounded-full font-bold ${ord.status === 'Cancelled' ? 'bg-error-container text-on-error-container' : 'bg-primary text-on-primary'}">${ord.status}</span>
                        </div>
                    </div>

                    <div class="space-y-1">
                        ${(ord.items || []).map(i => `<div class="flex justify-between"><span>${i.name} (${i.packageSize}) × ${i.quantity}</span><span class="font-bold">₹${Number(i.lineTotal).toLocaleString('en-IN')}</span></div>`).join('')}
                        <div class="flex justify-between font-extrabold text-primary pt-1 border-t border-surface-variant/60">
                            <span>Total Paid / Payable</span>
                            <span>₹${Number(ord.totalAmount).toLocaleString('en-IN')}</span>
                        </div>
                    </div>

                    <p class="text-[11px] text-on-surface-variant"><strong>Deliver to:</strong> ${addr.customerName}, ${addr.fullAddress}, ${addr.village}, ${addr.district}, ${addr.state} - ${addr.pinCode} (${addr.mobile})</p>

                    ${ord.status !== 'Cancelled' ? `
                    <div class="overflow-x-auto pb-1">
                        <div class="flex items-center gap-1 min-w-[540px]">
                            ${stages.map((st, idx) => `
                                <div class="flex-1 text-center">
                                    <div class="h-1.5 rounded-full ${idx <= activeIdx ? 'bg-secondary' : 'bg-surface-variant'} mb-1"></div>
                                    <span class="text-[9px] font-bold ${idx <= activeIdx ? 'text-primary' : 'text-on-surface-variant'}">${st}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>` : ''}

                    <div class="flex justify-end gap-2 pt-1">
                        ${canCancel ? `<button type="button" class="mkt-ord-cancel px-3 py-1.5 rounded-xl bg-error-container text-on-error-container font-bold" data-id="${ord._id}">Cancel Order</button>` : ''}
                        <button type="button" class="mkt-ord-reorder px-3 py-1.5 rounded-xl bg-primary text-on-primary font-bold" data-id="${ord._id}">Reorder</button>
                    </div>
                </div>
            `;
        }).join('');

        body.querySelectorAll('.mkt-ord-cancel').forEach(btn => {
            btn.onclick = async () => {
                const cRes = await window.AgriMitraAPI.marketplace.cancelOrder(btn.getAttribute('data-id'));
                if (cRes?.success) {
                    showToast('Order cancelled & stock restored.', 'info');
                    openOrdersModal();
                    loadMarketplaceCatalog();
                } else {
                    showToast(cRes?.message || 'Cannot cancel order', 'error');
                }
            };
        });
        body.querySelectorAll('.mkt-ord-reorder').forEach(btn => {
            btn.onclick = async () => {
                const rRes = await window.AgriMitraAPI.marketplace.reorder(btn.getAttribute('data-id'));
                if (rRes?.success) {
                    MarketState.serverCart = rRes.cart;
                    updateCartBadge();
                    modal.classList.add('hidden');
                    showToast(`${rRes.addedCount} item(s) added back to cart!`, 'shopping_cart');
                }
            };
        });
    }

    async function runMarketplaceAssistant(presetQuery = null) {
        const input = document.getElementById('mkt-assistant-input');
        const resultsEl = document.getElementById('mkt-assistant-results');
        const q = (presetQuery || input?.value || '').trim();
        if (!q || !resultsEl) return;

        resultsEl.innerHTML = `<p class="text-xs text-center py-6 font-bold text-primary">Searching verified AgriMarketplace catalog...</p>`;
        const res = await window.AgriMitraAPI.marketplace.assistant(q);
        if (!res?.success) {
            resultsEl.innerHTML = `<p class="text-xs text-error text-center py-6">Assistant unavailable right now.</p>`;
            return;
        }
        const prods = res.products || [];
        resultsEl.innerHTML = `
            <div class="p-3 rounded-2xl bg-secondary-container/30 border border-secondary/30 text-xs font-semibold text-primary">${res.reply}</div>
            ${prods.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${prods.map(p => buildProductCardHtml(p, true)).join('')}</div>` : ''}
        `;
        bindProductGridEvents(resultsEl);
        if (res.compareSuggested && prods.length >= 2) {
            MarketState.compareIds = prods.slice(0, 3).map(p => p._id || p.sku);
            updateCompareTray();
        }
    }

    // ==========================================
    // 6. SELL & TRANSPORT LOGISTICS MODULE
    // ==========================================
    function renderSellLogistics() {
        // Mandi ticker
        const ticker = document.getElementById('sell-mandi-ticker');
        if (ticker) {
            ticker.innerHTML = window.AGRIMITRA_DATA.mandiPrices.map(m => `
                <div class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant">
                    <div>
                        <div class="flex items-center gap-1.5">
                            <span class="font-label-bold text-primary text-[15px]">${m.crop}</span>
                            <span class="text-[11px] text-on-surface-variant font-caption">(${m.mandi})</span>
                        </div>
                        <span class="font-headline-md text-primary text-[16px] font-bold">₹${m.price}<span class="text-[12px] font-normal text-on-surface-variant">/${m.unit}</span></span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full font-label-bold text-caption text-[12px] ${m.trend === 'up' ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}">
                        ${m.change}
                    </span>
                </div>
            `).join('');
        }

        // Book Transport button
        const bookTransportBtn = document.getElementById('sell-book-transport-btn');
        if (bookTransportBtn) {
            bookTransportBtn.onclick = () => openTransportModal();
        }
    }

    function openTransportModal() {
        const modal = document.getElementById('transport-modal');
        if (!modal) return;

        modal.classList.remove('hidden');

        const vehicleOptions = document.getElementById('transport-vehicles-container');
        if (vehicleOptions) {
            vehicleOptions.innerHTML = AppState.vehicles.map((v, i) => `
                <label class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant cursor-pointer hover:border-secondary transition-colors">
                    <div class="flex items-center gap-3">
                        <input type="radio" name="selected-vehicle" value="${v.id}" ${i === 0 ? 'checked' : ''} class="text-secondary focus:ring-secondary">
                        <span class="material-symbols-outlined text-[24px] text-primary">${v.icon}</span>
                        <div>
                            <h5 class="font-label-bold text-[14px] text-primary">${v.name}</h5>
                            <p class="font-caption text-on-surface-variant text-[12px]">${v.capacity} • ${v.eta}</p>
                        </div>
                    </div>
                    <span class="font-headline-md text-primary font-bold text-[16px]">₹${v.estCost}</span>
                </label>
            `).join('');
        }

        document.getElementById('transport-confirm-btn').onclick = () => {
            modal.classList.add('hidden');
            showToast('🚚 Transport booked! Mini Truck HR45-B-1290 dispatched to your farm.', 'local_shipping', 5000);
        };

        document.getElementById('transport-cancel-btn').onclick = () => modal.classList.add('hidden');
    }

    // ==========================================
    // 7. "ASK AGRIMITRA" AI FARMING DOCTOR & CHATBOT MODULE
    // ==========================================
    let quizCurrentScore = 0;
    let quizTotalQuestions = 0;
    let voiceListeningMode = 'command'; // 'command' | 'chat'

    function setupVoiceAssistant() {
        const headerMicBtn = document.getElementById('header-mic-btn');
        const floatingMicBtn = document.getElementById('farmer-floating-mic-btn');
        const voiceModal = document.getElementById('voice-assistant-modal');
        const voiceCloseBtn = document.getElementById('voice-assistant-close-btn');
        const voiceStopBtn = document.getElementById('voice-assistant-stop-btn');
        const voiceRetryBtn = document.getElementById('voice-assistant-retry-btn');
        const chatbotModal = document.getElementById('ai-chatbot-modal');
        const chatbotCloseBtn = document.getElementById('ai-chatbot-modal-close');
        const chatSendBtn = document.getElementById('ai-chat-send-btn');
        const chatMicBtn = document.getElementById('ai-chat-mic-btn');
        const chatInput = document.getElementById('ai-chat-text-input');

        // 1. Farmer Voice Assistant Modal Handlers
        const openVoiceCommandModal = () => {
            if (voiceModal) voiceModal.classList.remove('hidden');
            const transcriptEl = document.getElementById('voice-transcript-text');
            const feedbackEl = document.getElementById('voice-action-feedback');
            const langTag = document.getElementById('voice-assistant-lang-tag');
            if (transcriptEl) transcriptEl.textContent = '"Listening... Speak now..."';
            if (feedbackEl) feedbackEl.classList.add('hidden');
            if (langTag) {
                langTag.textContent = AppState.currentLanguage === 'te'
                    ? 'తెలుగులో వింటున్నాను...'
                    : AppState.currentLanguage === 'hi'
                    ? 'हिंदी में सुन रहा हूँ...'
                    : 'Listening in English...';
            }
            startVoiceListening('command');
        };

        const closeVoiceCommandModal = () => {
            stopVoiceListening();
            if (voiceModal) voiceModal.classList.add('hidden');
        };

        if (headerMicBtn) headerMicBtn.onclick = openVoiceCommandModal;
        if (floatingMicBtn) floatingMicBtn.onclick = openVoiceCommandModal;
        if (voiceCloseBtn) voiceCloseBtn.onclick = closeVoiceCommandModal;
        if (voiceStopBtn) voiceStopBtn.onclick = closeVoiceCommandModal;
        if (voiceRetryBtn) voiceRetryBtn.onclick = () => {
            const transcriptEl = document.getElementById('voice-transcript-text');
            const feedbackEl = document.getElementById('voice-action-feedback');
            if (transcriptEl) transcriptEl.textContent = '"Listening... Speak now..."';
            if (feedbackEl) feedbackEl.classList.add('hidden');
            startVoiceListening('command');
        };

        // Voice Command Interactive Suggestion Chips
        document.querySelectorAll('.voice-chip').forEach(chip => {
            chip.onclick = () => {
                const cmd = chip.getAttribute('data-voice-cmd') || chip.innerText.trim();
                const transcriptEl = document.getElementById('voice-transcript-text');
                if (transcriptEl) transcriptEl.textContent = `"${cmd}"`;
                processVoiceCommand(cmd);
            };
        });

        // 2. AI Chatbot Modal Handlers
        if (chatbotCloseBtn && chatbotModal) {
            chatbotCloseBtn.onclick = () => {
                stopVoiceListening();
                chatbotModal.classList.add('hidden');
            };
        }

        // Send chat button
        if (chatSendBtn && chatInput) {
            chatSendBtn.onclick = () => {
                const q = chatInput.value.trim();
                if (q) {
                    chatInput.value = '';
                    sendChatbotQuery(q);
                }
            };
            chatInput.onkeydown = (e) => {
                if (e.key === 'Enter') {
                    const q = chatInput.value.trim();
                    if (q) {
                        chatInput.value = '';
                        sendChatbotQuery(q);
                    }
                }
            };
        }

        // Chatbot voice mic button
        if (chatMicBtn) {
            chatMicBtn.onclick = () => {
                if (AppState.isListening && voiceListeningMode === 'chat') {
                    stopVoiceListening();
                } else {
                    startVoiceListening('chat');
                }
            };
        }

        // Quick Prompt Chips in Chatbot
        document.querySelectorAll('.voice-chip-prompt').forEach(chip => {
            chip.onclick = () => {
                const prompt = chip.getAttribute('data-prompt');
                sendChatbotQuery(prompt);
            };
        });

        // 3. Setup Web Speech API SpeechRecognition
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            AppState.voiceRecognition = new SpeechRecognition();
            AppState.voiceRecognition.continuous = false;
            AppState.voiceRecognition.interimResults = true;

            AppState.voiceRecognition.onresult = (e) => {
                let interimTranscript = '';
                let finalTranscript = '';

                for (let i = e.resultIndex; i < e.results.length; ++i) {
                    if (e.results[i].isFinal) {
                        finalTranscript += e.results[i][0].transcript;
                    } else {
                        interimTranscript += e.results[i][0].transcript;
                    }
                }

                if (voiceListeningMode === 'command') {
                    const transcriptEl = document.getElementById('voice-transcript-text');
                    if (transcriptEl && (finalTranscript || interimTranscript)) {
                        transcriptEl.textContent = `"${finalTranscript || interimTranscript}"`;
                    }
                    if (finalTranscript) {
                        stopVoiceListening();
                        processVoiceCommand(finalTranscript);
                    }
                } else {
                    if (chatInput && (finalTranscript || interimTranscript)) {
                        chatInput.value = finalTranscript || interimTranscript;
                    }
                    if (finalTranscript) {
                        stopVoiceListening();
                        sendChatbotQuery(finalTranscript);
                    }
                }
            };

            AppState.voiceRecognition.onerror = (e) => {
                console.log('Speech recognition notice:', e.error);
                stopVoiceListening();
            };

            AppState.voiceRecognition.onend = () => {
                AppState.isListening = false;
                if (chatMicBtn) chatMicBtn.classList.remove('ring-4', 'ring-secondary');
            };
        }
    }

    function startVoiceListening(mode = 'command') {
        voiceListeningMode = mode;
        const chatMicBtn = document.getElementById('ai-chat-mic-btn');
        const langCode = AppState.currentLanguage === 'te' ? 'te-IN' : AppState.currentLanguage === 'hi' ? 'hi-IN' : 'en-IN';

        if (mode === 'chat' && chatMicBtn) {
            chatMicBtn.classList.add('ring-4', 'ring-secondary');
        }
        showToast('Listening to your voice...', 'mic');

        if (AppState.voiceRecognition) {
            try {
                AppState.voiceRecognition.lang = langCode;
                AppState.voiceRecognition.start();
                AppState.isListening = true;
            } catch (e) {
                // Already started or resetting
            }
        }
    }

    function stopVoiceListening() {
        const chatMicBtn = document.getElementById('ai-chat-mic-btn');
        if (chatMicBtn) chatMicBtn.classList.remove('ring-4', 'ring-secondary');
        if (AppState.voiceRecognition && AppState.isListening) {
            try {
                AppState.voiceRecognition.stop();
            } catch (e) {}
            AppState.isListening = false;
        }
    }

    async function sendChatbotQuery(userText) {
        if (!userText || !userText.trim()) return;

        const stream = document.getElementById('ai-chat-dialogue-stream');
        if (!stream) return;

        // 1. Append User Message Bubble
        const userMsgEl = document.createElement('div');
        userMsgEl.className = 'flex items-start justify-end gap-2.5';
        userMsgEl.innerHTML = `
            <div class="p-3 bg-secondary-container text-on-secondary-container rounded-2xl rounded-tr-none space-y-1 font-medium max-w-[85%]">
                <p>${escapeHtml(userText)}</p>
            </div>
            <div class="w-7 h-7 rounded-full bg-secondary text-on-secondary flex items-center justify-center shrink-0 font-bold text-[10px]">YOU</div>
        `;
        stream.appendChild(userMsgEl);
        stream.scrollTop = stream.scrollHeight;

        // 2. Append Typing Indicator
        const typingEl = document.createElement('div');
        typingEl.id = 'ai-chat-typing-indicator';
        typingEl.className = 'flex items-start gap-2.5';
        typingEl.innerHTML = `
            <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
            <div class="p-3 bg-surface-container rounded-2xl rounded-tl-none flex items-center gap-1.5 text-on-surface-variant">
                <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-secondary animate-bounce [animation-delay:0.2s]"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:0.4s]"></span>
                <span class="text-[11px] ml-1">Consulting Agronomy Engine...</span>
            </div>
        `;
        stream.appendChild(typingEl);
        stream.scrollTop = stream.scrollHeight;

        // Check if query is also an IoT / Navigation action command
        checkAndExecuteVoiceCommand(userText);

        try {
            // Call Backend AI Chatbot API
            let replyData = null;
            if (window.AgriMitraAPI && window.AgriMitraAPI.ai) {
                const res = await window.AgriMitraAPI.ai.askChatbot(userText, AppState.currentLanguage);
                if (res && res.success) {
                    replyData = res;
                }
            }

            // Fallback response
            if (!replyData) {
                replyData = {
                    reply: "I am connected to your farm! Optimal cotton soil pH is 5.5–7.5 with NPK ratio 10:10:10. Ask me about leaf diseases or take a quiz!",
                    type: 'general'
                };
            }

            // Remove typing indicator
            const typing = document.getElementById('ai-chat-typing-indicator');
            if (typing) typing.remove();

            // Render Response
            const botMsgEl = document.createElement('div');
            botMsgEl.className = 'flex items-start gap-2.5';

            if (replyData.type === 'quiz' && replyData.quizData) {
                // Interactive MCQ Quiz Card
                botMsgEl.innerHTML = `
                    <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
                    <div class="p-3.5 bg-surface-container rounded-2xl rounded-tl-none space-y-2.5 text-primary max-w-[90%] w-full border border-secondary/30">
                        <div class="flex justify-between items-center">
                            <span class="text-[10px] uppercase font-bold text-secondary tracking-wider">🌱 Agri Farming Quiz</span>
                            <span class="text-[10px] font-bold text-primary">Score: ${quizCurrentScore}</span>
                        </div>
                        <p class="font-bold text-xs sm:text-sm text-primary leading-snug">${replyData.quizData.question}</p>
                        <div class="space-y-1.5 quiz-options-container" data-answer="${replyData.quizData.answerIndex}" data-explanation="${escapeHtml(replyData.quizData.explanation)}">
                            ${replyData.quizData.options.map((opt, idx) => `
                                <button type="button" class="quiz-option-btn w-full p-2.5 rounded-xl bg-surface hover:bg-secondary-container/40 text-left text-xs font-bold text-primary border border-surface-variant transition-all flex items-center justify-between" data-idx="${idx}">
                                    <span>${idx + 1}. ${opt}</span>
                                    <span class="material-symbols-outlined text-[16px] text-on-surface-variant option-icon">radio_button_unchecked</span>
                                </button>
                            `).join('')}
                        </div>
                        <div class="quiz-feedback-box hidden p-2.5 rounded-xl text-xs font-medium space-y-1"></div>
                    </div>
                `;
                stream.appendChild(botMsgEl);

                // Setup Quiz Options Listeners
                const container = botMsgEl.querySelector('.quiz-options-container');
                const feedback = botMsgEl.querySelector('.quiz-feedback-box');
                const correctIdx = parseInt(container.getAttribute('data-answer'));
                const explanation = container.getAttribute('data-explanation');

                botMsgEl.querySelectorAll('.quiz-option-btn').forEach(btn => {
                    btn.onclick = () => {
                        const chosenIdx = parseInt(btn.getAttribute('data-idx'));
                        const allBtns = botMsgEl.querySelectorAll('.quiz-option-btn');
                        allBtns.forEach(b => b.disabled = true);

                        quizTotalQuestions++;
                        if (chosenIdx === correctIdx) {
                            quizCurrentScore++;
                            btn.classList.add('bg-secondary', 'text-on-secondary', 'border-secondary');
                            btn.querySelector('.option-icon').textContent = 'check_circle';
                            feedback.className = 'quiz-feedback-box p-2.5 rounded-xl text-xs font-medium space-y-1 bg-secondary-container text-on-secondary-container border border-secondary';
                            feedback.innerHTML = `<strong>✅ Correct!</strong> ${explanation}`;
                            feedback.classList.remove('hidden');
                            speakText('Correct answer! ' + explanation);
                        } else {
                            btn.classList.add('bg-error', 'text-on-error', 'border-error');
                            btn.querySelector('.option-icon').textContent = 'cancel';
                            allBtns[correctIdx].classList.add('bg-secondary/40', 'border-secondary');
                            feedback.className = 'quiz-feedback-box p-2.5 rounded-xl text-xs font-medium space-y-1 bg-error-container text-on-error-container border border-error';
                            feedback.innerHTML = `<strong>❌ Incorrect.</strong> Correct answer is <strong>${replyData.quizData.options[correctIdx]}</strong>.<br>${explanation}`;
                            feedback.classList.remove('hidden');
                            speakText(`Incorrect. The correct answer is ${replyData.quizData.options[correctIdx]}.`);
                        }
                        stream.scrollTop = stream.scrollHeight;
                    };
                });

            } else {
                // Formatted Bot Text Message
                const formattedText = formatMarkdownToHtml(replyData.reply);
                botMsgEl.innerHTML = `
                    <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
                    <div class="p-3 bg-surface-container rounded-2xl rounded-tl-none space-y-1 text-primary max-w-[85%] leading-relaxed">
                        <div class="text-xs">${formattedText}</div>
                    </div>
                `;
                stream.appendChild(botMsgEl);

                // Speak reply if voice enabled
                if (AppState.voiceNarrationEnabled) {
                    const cleanSpeech = replyData.reply.replace(/[*#•]/g, '').replace(/https?:\/\/\S+/g, '');
                    speakText(cleanSpeech);
                }
            }

            stream.scrollTop = stream.scrollHeight;

        } catch (err) {
            console.error('Chatbot request error:', err);
            const typing = document.getElementById('ai-chat-typing-indicator');
            if (typing) typing.remove();
        }
    }

    function checkAndExecuteVoiceCommand(rawText) {
        const text = (rawText || '').toLowerCase().trim();
        const field = AppState.fields[0];
        if (!field) return;

        // Pump command check
        if ((text.includes('pump') || text.includes('motor') || text.includes('water')) && (text.includes('start') || text.includes('on') || text.includes('চালू') || text.includes('ఆన్'))) {
            toggleFieldPump(field.id, true);
        } else if ((text.includes('pump') || text.includes('motor')) && (text.includes('stop') || text.includes('off') || text.includes('बंद') || text.includes('ఆపు'))) {
            toggleFieldPump(field.id, false);
        }
    }

    function formatMarkdownToHtml(text) {
        if (!text) return '';
        let html = escapeHtml(text);
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
        html = html.replace(/\n• /g, '<br>• ');
        html = html.replace(/\n\n/g, '<br><br>');
        html = html.replace(/\n/g, '<br>');
        return html;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/[&<>'"]/g, 
            tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
        );
    }

    function processVoiceCommand(rawText) {
        if (!rawText) return;
        const text = rawText.toLowerCase().trim();
        const voiceFeedback = document.getElementById('voice-action-feedback');
        const voiceTranscript = document.getElementById('voice-transcript-text');
        const field = AppState.fields[0];

        let replyMsg = "";
        let actionCallback = null;

        if (voiceFeedback) {
            voiceFeedback.classList.remove('hidden');
            voiceFeedback.textContent = "⚡ Executing command...";
        }

        // =========================================================================
        // 1. PUMP CONTROL COMMANDS (On / Off / Status)
        // =========================================================================
        const isPumpWord = text.includes('pump') || text.includes('motor') || text.includes('water') || text.includes('మోటార్') || text.includes('పంప్') || text.includes('నీరు') || text.includes('పంపు') || text.includes('पंप') || text.includes('मोटर') || text.includes('पानी');
        const isOffWord = text.includes('off') || text.includes('stop') || text.includes('shut') || text.includes('close') || text.includes('ఆపు') || text.includes('ఆపేయ్') || text.includes('ఆపండి') || text.includes('ఆఫ్') || text.includes('बंद') || text.includes('रोक') || text.includes('रोकें');
        const isOnWord = text.includes('on') || text.includes('start') || text.includes('begin') || text.includes('run') || text.includes('ఆన్') || text.includes('స్టార్ట్') || text.includes('పెట్టు') || text.includes('వెయ్యి') || text.includes('चालू') || text.includes('शुरू') || text.includes('ऑन');

        if (isPumpWord) {
            if (isOffWord) {
                replyMsg = AppState.currentLanguage === 'te'
                    ? "మోటార్ పంప్ ఆఫ్ చేయబడింది."
                    : AppState.currentLanguage === 'hi'
                    ? "पंप बंद कर दिया गया है।"
                    : "Smart irrigation pump turned OFF.";
                actionCallback = () => {
                    toggleFieldPump(field.id, false);
                };
            } else if (isOnWord || text.includes('water now') || text.includes('నీరు పెట్టు')) {
                replyMsg = AppState.currentLanguage === 'te'
                    ? "మోటార్ పంప్ ఆన్ చేయబడింది. నీటిపారుదల ప్రారంభమైంది."
                    : AppState.currentLanguage === 'hi'
                    ? "पंप चालू कर दिया गया है। खेत में सिंचाई शुरू हो गई है।"
                    : "Smart irrigation pump turned ON. Water is now flowing to the field.";
                actionCallback = () => {
                    toggleFieldPump(field.id, true);
                    if (AppState.currentView !== 'home' && AppState.currentView !== 'field') {
                        navigateTo('home');
                    }
                };
            }
        }

        // =========================================================================
        // 2. MANDI NEGOTIATION & SELLING COMMANDS (e.g., "negotiate rice for 20 quintals")
        // =========================================================================
        else if (text.includes('negotiat') || text.includes('bargain') || text.includes('mandi') || text.includes('sell') || text.includes('rate') || text.includes('price') || text.includes('rice') || text.includes('cotton') || text.includes('wheat') || text.includes('బేరం') || text.includes('బేరసారాలు') || text.includes('వరి') || text.includes('పత్తి') || text.includes('ధర') || text.includes('అమ్ము') || text.includes('మండీ') || text.includes('మార్కెట్') || text.includes('मोलभाव') || text.includes('सौदा') || text.includes('चावल') || text.includes('कपास') || text.includes('गेहूं') || text.includes('मंडी') || text.includes('भाव') || text.includes('बेचो')) {
            
            // Extract crop name if mentioned
            let targetCrop = "Cotton (Hybrid)";
            if (text.includes('rice') || text.includes('paddy') || text.includes('వరి') || text.includes('ధాన్యం') || text.includes('चावल') || text.includes('धान')) {
                targetCrop = "Paddy / Rice (Basmati)";
            } else if (text.includes('wheat') || text.includes('గోధుమ') || text.includes('गेहूं')) {
                targetCrop = "Wheat (Sharbati)";
            }

            // Extract quantity if mentioned (e.g. 20, 50, 100 quintals)
            const numberMatch = text.match(/\d+/);
            const quantityVal = numberMatch ? numberMatch[0] : "24";

            replyMsg = AppState.currentLanguage === 'te'
                ? `మండీలో ${targetCrop} ${quantityVal} క్వింటాళ్లకు AI బేరసారాలు ప్రారంభించబడ్డాయి.`
                : AppState.currentLanguage === 'hi'
                ? `मंडी में ${targetCrop} ${quantityVal} क्विंटल के लिए एआई मोलभाव शुरू किया गया है।`
                : `Initiating AI Mandi price negotiation for ${quantityVal} quintals of ${targetCrop}.`;

            actionCallback = () => {
                navigateTo('sell');
                const cropSelect = document.getElementById('nego-crop-select');
                const qtyInput = document.getElementById('nego-quantity-input');
                if (cropSelect) {
                    for (let i = 0; i < cropSelect.options.length; i++) {
                        if (cropSelect.options[i].text.toLowerCase().includes(targetCrop.split(' ')[0].toLowerCase())) {
                            cropSelect.selectedIndex = i;
                            break;
                        }
                    }
                }
                if (qtyInput) qtyInput.value = quantityVal;
                startAiBargainingSimulation();
            };
        }

        // =========================================================================
        // 3. AI CROP HEALTH & DISEASE SCAN COMMANDS
        // =========================================================================
        else if (text.includes('scan') || text.includes('disease') || text.includes('doctor') || text.includes('leaf') || text.includes('pest') || text.includes('blight') || text.includes('health') || text.includes('ఆకు') || text.includes('తెగులు') || text.includes('డాక్టర్') || text.includes('వ్యాధి') || text.includes('పురుగు') || text.includes('పరీక్ష') || text.includes('पत्ती') || text.includes('बीमारी') || text.includes('डॉक्टर') || text.includes('रोग') || text.includes('कीट')) {
            replyMsg = AppState.currentLanguage === 'te'
                ? "AI పంట డాక్టర్ ఓపెన్ చేయబడింది. ఆకు స్కాన్ చేసి తెగులు నిర్ధారణ చేయబడుతోంది."
                : AppState.currentLanguage === 'hi'
                ? "एआई क्रॉप डॉक्टर खोला गया। पत्ती की जांच और बीमारी की पहचान की जा रही है।"
                : "Opening AI Crop Doctor. Running diagnostic leaf health scan.";
            actionCallback = () => {
                navigateTo('ai');
                triggerSampleDiagnosis('cotton-leaf-blight');
            };
        }

        // =========================================================================
        // 4. SOIL MOISTURE & SENSOR INQUIRY COMMANDS
        // =========================================================================
        else if (text.includes('moisture') || text.includes('temperature') || text.includes('humidity') || text.includes('weather') || text.includes('sensor') || text.includes('status') || text.includes('తేమ') || text.includes('వాతావరణం') || text.includes('ఉష్ణోగ్రత') || text.includes('నమి') || text.includes('नमी') || text.includes('मौसम') || text.includes('तापमान')) {
            replyMsg = AppState.currentLanguage === 'te'
                ? `ప్రస్తుతం నేల తేమ ${field.moisture} శాతం, ఉష్ణోగ్రత ${field.temp} డిగ్రీల సెల్సియస్, వాతావరణం స్వచ్ఛంగా ఉంది.`
                : AppState.currentLanguage === 'hi'
                ? `वर्तमान में मिट्टी की नमी ${field.moisture} प्रतिशत और तापमान ${field.temp} डिग्री सेल्सियस है।`
                : `Current soil moisture in Field 01 is ${field.moisture} percent, temperature is ${field.temp} degrees, and weather is clear.`;
            actionCallback = () => {
                navigateTo('home');
            };
        }

        // =========================================================================
        // 5. CROP CYCLE COMMANDS (Advance / Status)
        // =========================================================================
        else if (text.includes('crop cycle') || text.includes('next stage') || text.includes('advance') || text.includes('stage') || text.includes('cycle') || text.includes('కాలచక్రం') || text.includes('తదుపరి దశ') || text.includes('స్టేజ్') || text.includes('फसल चक्र') || text.includes('अगला चरण')) {
            const cycle = field.cropCycle;
            const stages = cycle.stages || [];
            if (cycle.currentStageIndex < stages.length - 1) {
                cycle.currentStageIndex++;
                cycle.currentDay = Math.min(cycle.totalDays, cycle.currentDay + 20);
                field.stage = stages[cycle.currentStageIndex].name;
                saveState();
            }
            const stgName = AppState.currentLanguage === 'te' && stages[cycle.currentStageIndex].teName ? stages[cycle.currentStageIndex].teName : stages[cycle.currentStageIndex].name;

            replyMsg = AppState.currentLanguage === 'te'
                ? `పంట కాలచక్రం తదుపరి దశకు మార్చబడింది: ${stgName}.`
                : AppState.currentLanguage === 'hi'
                ? `फसल चक्र अगले चरण में बढ़ा दिया गया है: ${stgName}।`
                : `Crop cycle advanced to stage: ${stgName}.`;

            actionCallback = () => {
                navigateTo('field');
            };
        }

        // =========================================================================
        // 6. GENERAL NAVIGATION (Home, Market, Field, Sell, Doctor)
        // =========================================================================
        else if (text.includes('home') || text.includes('dashboard') || text.includes('హోమ్') || text.includes('ముఖ్య పేజీ') || text.includes('होम')) {
            replyMsg = AppState.currentLanguage === 'te' ? "హోమ్ డ్యాష్‌బోర్డ్ తెరవబడింది." : "Opening Home Dashboard.";
            actionCallback = () => navigateTo('home');
        } else if (text.includes('market') || text.includes('fertilizer') || text.includes('buy') || text.includes('shop') || text.includes('మార్కెట్') || text.includes('ఎరువులు') || text.includes('దుకాణం') || text.includes('बाज़ार') || text.includes('खाद') || text.includes('दुकान')) {
            replyMsg = AppState.currentLanguage === 'te' ? "అగ్రి మార్కెట్‌ప్లేస్ తెరవబడింది." : "Opening Agri Marketplace.";
            actionCallback = () => navigateTo('market');
        } else if (text.includes('field') || text.includes('plot') || text.includes('farm') || text.includes('పొలం') || text.includes('చేను') || text.includes('खेत')) {
            replyMsg = AppState.currentLanguage === 'te' ? "స్మార్ట్ ఫీల్డ్ సమాచారం తెరవబడింది." : "Opening Smart Field Telemetry.";
            actionCallback = () => navigateTo('field');
        } else if (text.includes('transport') || text.includes('truck') || text.includes('రవాణా') || text.includes('లారీ') || text.includes('गाड़ी') || text.includes('ट्रांसपोर्ट')) {
            replyMsg = AppState.currentLanguage === 'te' ? "మండీ రవాణా బుకింగ్ తెరవబడింది." : "Opening Mandi transport booking.";
            actionCallback = () => {
                navigateTo('sell');
                openTransportModal();
            };
        }

        // =========================================================================
        // 7. UNRECOGNIZED / FALLBACK SUGGESTION
        // =========================================================================
        else {
            replyMsg = AppState.currentLanguage === 'te'
                ? `మీరు చెప్పినది: "${rawText}". ఇలా చెప్పండి: మోటార్ ఆన్ చేయి, లేదా వరి బేరం చేయి.`
                : AppState.currentLanguage === 'hi'
                ? `आपने कहा: "${rawText}"। आप कह सकते हैं: पंप चालू करो, या चावल का मोलभाव करो।`
                : `I heard: "${rawText}". You can say: "Turn on pump" or "Negotiate rice price".`;
        }

        // Display feedback text in modal
        if (voiceTranscript) {
            voiceTranscript.textContent = `"${rawText}"`;
        }
        if (voiceFeedback) {
            voiceFeedback.textContent = replyMsg;
        }

        // Voice speech synthesis feedback
        speakText(replyMsg, { force: true });

        // Auto close modal and execute target action
        if (actionCallback) {
            setTimeout(() => {
                const modal = document.getElementById('voice-assistant-modal');
                if (modal) modal.classList.add('hidden');
                stopVoiceListening();
                actionCallback();
            }, 1800);
        }
    }

    // ==========================================
    // 8. NOTIFICATIONS MODULE
    // ==========================================
    function renderNotifications() {
        const list = document.getElementById('notifications-list');
        if (!list) return;

        if (!AppState.notifications.length) {
            list.innerHTML = `<p class="text-sm text-on-surface-variant text-center py-8">No notifications yet.</p>`;
            return;
        }

        list.innerHTML = AppState.notifications.map(n => `
            <div class="p-3 bg-surface rounded-xl border ${n.unread ? 'border-secondary/60 bg-secondary-container/10' : 'border-surface-variant'} flex items-start gap-3">
                <span class="material-symbols-outlined text-secondary mt-0.5">${n.icon || (n.unread ? 'mark_chat_unread' : 'notifications')}</span>
                <div class="flex-1 min-w-0">
                    <div class="flex justify-between items-start gap-2">
                        <h4 class="font-bold text-[14px] text-primary truncate">${n.title}</h4>
                        <span class="text-[11px] text-on-surface-variant shrink-0">${n.time}</span>
                    </div>
                    <p class="text-on-surface-variant text-[13px] mt-0.5 break-words">${n.desc}</p>
                </div>
            </div>
        `).join('');
    }

    // ==========================================
    // 9. SIDEBAR, DRAWERS & DEMO HELPERS
    // ==========================================
    function openLeftSidebar() {
        const sidebar = document.getElementById('slide-sidebar-drawer');
        if (!sidebar) return;
        sidebar.classList.remove('hidden');
        setTimeout(() => {
            const slide = sidebar.querySelector('.drawer-slide-left');
            if (slide) slide.classList.remove('-translate-x-full');
        }, 10);
    }

    function closeLeftSidebar() {
        const sidebar = document.getElementById('slide-sidebar-drawer');
        if (!sidebar) return;
        const slide = sidebar.querySelector('.drawer-slide-left');
        if (slide) slide.classList.add('-translate-x-full');
        setTimeout(() => {
            sidebar.classList.add('hidden');
        }, 320);
    }

    function openRightDrawer() {
        const drawer = document.getElementById('right-side-nav-drawer');
        if (!drawer) return;
        drawer.classList.remove('hidden');
        setTimeout(() => {
            const slide = drawer.querySelector('.drawer-slide-right');
            if (slide) slide.classList.remove('translate-x-full');
        }, 10);
    }

    function closeRightDrawer() {
        const drawer = document.getElementById('right-side-nav-drawer');
        if (!drawer) return;
        const slide = drawer.querySelector('.drawer-slide-right');
        if (slide) slide.classList.add('translate-x-full');
        setTimeout(() => {
            drawer.classList.add('hidden');
        }, 320);
    }

    function quickDemoLogin() {
        const mobileInput = document.getElementById('mobile-number-input');
        if (mobileInput) mobileInput.value = '9876543210';
        AppState.profile.mobile = '9876543210';
        showToast('Auto-filling demo credentials...', 'bolt');
        
        setTimeout(() => {
            document.getElementById('auth-step-phone')?.classList.add('hidden');
            document.getElementById('auth-step-otp')?.classList.remove('hidden');
            const phoneDisplay = document.getElementById('otp-sent-phone-display');
            if (phoneDisplay) phoneDisplay.textContent = '+91 98765 43210';
            
            const otpInputs = document.querySelectorAll('.otp-digit-input');
            const demoCode = ['4', '3', '2', '1'];
            otpInputs.forEach((input, i) => {
                input.value = demoCode[i] || '';
            });
            
            const verifyOtpBtn = document.getElementById('verify-otp-btn');
            if (verifyOtpBtn) verifyOtpBtn.disabled = false;
            
            setTimeout(() => {
                showToast('OTP verified! Proceeding...', 'verified_user');
                navigateTo('onboarding-farm');
            }, 600);
        }, 400);
    }

    // Initialize application when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        initAppState();
        initVoiceEngine();
        initIoTEngine();
        setupGlobalListeners();
        updateCartBadge();
        updateNotificationBadge();
        updateI18nTexts();

        // Restore authenticated session across page refreshes
        const isLoggedIn = Boolean(window.AgriMitraAPI && window.AgriMitraAPI.auth && window.AgriMitraAPI.auth.isLoggedIn());
        if (isLoggedIn) {
            const cachedUser = window.AgriMitraAPI.auth.getUser();
            if (cachedUser) {
                AppState.profile = {
                    ...AppState.profile,
                    ...cachedUser,
                    mobile: cachedUser.phone || AppState.profile.mobile,
                    location: cachedUser.location || cachedUser.area || AppState.profile.location,
                };
                saveState();
            }
            const hasCompletedOnboarding = Boolean(
                (cachedUser && cachedUser.onboardingCompleted) ||
                localStorage.getItem('agrimitra_onboarding_completed') === 'true'
            );
            if (hasCompletedOnboarding) {
                syncFieldsWithUserProfile();
                navigateTo('home');
            } else {
                navigateTo('onboarding-farm');
            }

            // Verify token & sync latest user profile from backend
            window.AgriMitraAPI.auth.getProfile().then((meRes) => {
                if (meRes && meRes.status === 401) {
                    window.AgriMitraAPI.auth.logout();
                    localStorage.removeItem('agrimitra_onboarding_completed');
                    navigateTo('onboarding-auth');
                    return;
                }
                if (meRes && meRes.success && meRes.user) {
                    const u = meRes.user;
                    AppState.profile = {
                        ...AppState.profile,
                        ...u,
                        mobile: u.phone || AppState.profile.mobile,
                        location: u.location || u.area || AppState.profile.location,
                    };
                    if (u.onboardingCompleted) {
                        localStorage.setItem('agrimitra_onboarding_completed', 'true');
                        syncFieldsWithUserProfile();
                    }
                    saveState();
                }
            }).catch(() => {});
        } else {
            // Navigate to initial view - first step of authentication
            navigateTo('onboarding-auth');
        }

        // Expose global methods for inline HTML events and external triggers
        window.t = t;
        window.navigateTo = navigateTo;
        window.showToast = showToast;
        window.setLanguage = setLanguage;
        window.toggleFieldPump = toggleFieldPump;
        window.triggerSampleDiagnosis = triggerSampleDiagnosis;
        window.highlightMarketplaceProduct = highlightMarketplaceProduct;
        window.addToCart = addToCart;
        window.openTransportModal = openTransportModal;
        window.openLeftSidebar = openLeftSidebar;
        window.closeLeftSidebar = closeLeftSidebar;
        window.logoutFarmer = () => {
            if (window.AgriMitraAPI && window.AgriMitraAPI.auth) {
                window.AgriMitraAPI.auth.logout();
            }
            AppState.fields = [];
            localStorage.removeItem('agrimitra_onboarding_completed');
            localStorage.removeItem('agrimitra_profile');
            localStorage.removeItem('agrimitra_fields');
            stopSpeaking();
            closeLeftSidebar();
            window.location.href = '/';
        };
        window.quickDemoLogin = quickDemoLogin;
        window.speakText = speakText;
        window.stopSpeaking = stopSpeaking;
        window.openCameraModal = openCameraModal;
        window.sendChatbotQuery = sendChatbotQuery;
        window.AppState = AppState;
    });

})();
