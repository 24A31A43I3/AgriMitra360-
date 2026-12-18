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
                AppState.fields = parsedFields.map(f => ({ ...f, pumpState: false }));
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

    const savedScans = localStorage.getItem('agrimitra_recent_scans');
    if (savedScans) {
        try {
            const parsedScans = JSON.parse(savedScans);
            AppState.recentScans = Array.isArray(parsedScans) && parsedScans.length > 0
                ? parsedScans
                : [...window.AGRIMITRA_DATA.recentScans];
        } catch (e) {
            AppState.recentScans = [...window.AGRIMITRA_DATA.recentScans];
        }
    } else {
        AppState.recentScans = [...window.AGRIMITRA_DATA.recentScans];
    }
    AppState.mandiPrices = [...window.AGRIMITRA_DATA.mandiPrices];
    AppState.buyers = [...window.AGRIMITRA_DATA.buyers];
    AppState.farmerProduce = [...window.AGRIMITRA_DATA.farmerProduce];
    AppState.vehicles = [...window.AGRIMITRA_DATA.vehicles];
}

function syncSidebarProfileCard() {
    const p = AppState.profile || {};
    const nameEl = document.getElementById('sidebar-farmer-name');
    const metaEl = document.getElementById('sidebar-farmer-meta');
    const avatarImg = document.getElementById('sidebar-farmer-avatar');
    const avatarFallback = document.getElementById('sidebar-farmer-avatar-fallback');

    if (nameEl) nameEl.textContent = p.name || 'Farmer';
    if (metaEl) metaEl.textContent = `${p.landSize || 1} Acres • ${p.area || p.location || 'India'}`;

    if (p.photoUrl && avatarImg) {
        avatarImg.src = p.photoUrl;
        avatarImg.classList.remove('hidden');
        if (avatarFallback) avatarFallback.classList.add('hidden');
    } else {
        if (avatarImg) {
            avatarImg.src = '';
            avatarImg.classList.add('hidden');
        }
        if (avatarFallback) {
            avatarFallback.textContent = (p.name || 'F').trim().charAt(0).toUpperCase();
            avatarFallback.classList.remove('hidden');
        }
    }
}

function saveState() {
    localStorage.setItem('agrimitra_profile', JSON.stringify(AppState.profile));
    localStorage.setItem('agrimitra_fields', JSON.stringify(AppState.fields));
    localStorage.setItem('agrimitra_cart', JSON.stringify(AppState.cart));
    localStorage.setItem('agrimitra_orders', JSON.stringify(AppState.orders));
    try {
        localStorage.setItem('agrimitra_recent_scans', JSON.stringify(AppState.recentScans || []));
    } catch (e) {
        // Trim oldest scans if localStorage quota is exceeded
        try {
            const trimmed = (AppState.recentScans || []).slice(0, 12);
            localStorage.setItem('agrimitra_recent_scans', JSON.stringify(trimmed));
        } catch (_) {}
    }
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
    if (AppState.currentView === 'settings' && typeof renderSettingsPage === 'function') {
        renderSettingsPage();
    }
    const mandiFrame = document.getElementById('mandi-negotiator-frame');
    if (mandiFrame && mandiFrame.contentWindow) {
        mandiFrame.contentWindow.postMessage({ type: 'AGRIMITRA_SET_LANG', lang }, '*');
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

    // Highlight active language pill on Login Portal
    document.querySelectorAll('.auth-lang-btn').forEach(btn => {
        const btnLang = btn.getAttribute('data-auth-lang');
        if (btnLang === lang) {
            btn.className = 'auth-lang-btn px-3 py-1 rounded-full text-xs font-bold bg-primary text-on-primary transition-colors';
        } else {
            btn.className = 'auth-lang-btn px-3 py-1 rounded-full text-xs font-bold text-on-surface-variant hover:text-primary transition-colors';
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

    // 6. Update Sidebar Language Dropdown
    const sidebarLangCurrent = document.getElementById('sidebar-lang-current');
    if (sidebarLangCurrent) {
        sidebarLangCurrent.textContent = lang === 'te' ? 'తెలుగు' : lang === 'hi' ? 'हिंदी' : 'English';
    }
    document.querySelectorAll('.sidebar-lang-option').forEach(opt => {
        const isCurrent = opt.getAttribute('data-lang') === lang;
        const check = opt.querySelector('.sidebar-lang-check');
        if (check) check.classList.toggle('hidden', !isCurrent);
        opt.classList.toggle('bg-secondary-container/30', isCurrent);
    });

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
        const persistableViews = ['home', 'field', 'ai', 'market', 'sell', 'settings'];
        if (persistableViews.includes(viewId)) {
            localStorage.setItem('agrimitra_current_view', viewId);
            if (window.location.hash !== '#' + viewId) {
                history.replaceState(null, '', '#' + viewId);
            }
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Update Bottom Nav and Sidebar state
    updateNavState(viewId);

    // Control Header, Nav & FAB visibility based on view type
    const isLandingOrAuth = ['landing', 'splash', 'onboarding-lang', 'onboarding-auth', 'onboarding-farm', 'onboarding-crops', 'onboarding-pending'].includes(viewId);
    const mainHeader = document.getElementById('main-header');
    const mobileNav = document.getElementById('mobile-bottom-nav');
    const mainContent = document.getElementById('app-main-content');

    if (mainContent) {
        if (viewId === 'sell') {
            mainContent.className = 'flex-1 w-full p-0 m-0 overflow-hidden';
        } else if (['home', 'field', 'ai', 'market', 'settings'].includes(viewId)) {
            mainContent.className = 'flex-1 w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 sm:pb-28 overflow-x-hidden';
        } else {
            mainContent.className = 'flex-1 w-full max-w-6xl mx-auto p-3 sm:p-6 lg:p-8 pb-24 sm:pb-28 overflow-x-hidden';
        }
    }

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
    if (viewId === 'sell') {
        renderSellLogistics();
        const mandiFrame = document.getElementById('mandi-negotiator-frame');
        if (mandiFrame && mandiFrame.contentWindow) {
            mandiFrame.contentWindow.postMessage({ type: 'AGRIMITRA_SYNC_FARMER' }, '*');
            mandiFrame.contentWindow.postMessage({ type: 'AGRIMITRA_SET_LANG', lang: AppState.currentLanguage || 'en' }, '*');
        }
    }
    if (viewId === 'settings' && typeof renderSettingsPage === 'function') {
        renderSettingsPage();
    }
    if (viewId === 'onboarding-pending' && typeof renderPendingApprovalView === 'function') {
        renderPendingApprovalView();
    }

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

    // Sidebar Language Dropdown Menu
    const sidebarLangBtn = document.getElementById('sidebar-lang-btn');
    const sidebarLangDropdown = document.getElementById('sidebar-lang-dropdown');
    const sidebarLangChevron = document.getElementById('sidebar-lang-chevron');
    if (sidebarLangBtn && sidebarLangDropdown) {
        sidebarLangBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isHidden = sidebarLangDropdown.classList.contains('hidden');
            sidebarLangDropdown.classList.toggle('hidden', !isHidden);
            if (sidebarLangChevron) sidebarLangChevron.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
        });

        document.querySelectorAll('.sidebar-lang-option').forEach(opt => {
            opt.addEventListener('click', () => {
                const chosenLang = opt.getAttribute('data-lang');
                if (chosenLang) setLanguage(chosenLang);
                sidebarLangDropdown.classList.add('hidden');
                if (sidebarLangChevron) sidebarLangChevron.style.transform = 'rotate(0deg)';
                if (typeof closeLeftSidebar === 'function') closeLeftSidebar();
            });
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

