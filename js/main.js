'use strict';

async function loadAppPages() {
    const viewFiles = [
        'pages/onboarding-auth.html',
        'pages/onboarding-lang.html',
        'pages/onboarding-farm.html',
        'pages/onboarding-crops.html',
        'pages/onboarding-pending.html',
        'pages/home.html',
        'pages/field.html',
        'pages/ai-doctor.html',
        'pages/market.html',
        'pages/mandi.html',
        'pages/settings.html',
    ];

    const [viewsHtml, modalsHtml] = await Promise.all([
        Promise.all(viewFiles.map((url) => fetch(url).then((r) => r.text()))),
        fetch('pages/modals.html').then((r) => r.text()),
    ]);

    const mainEl = document.getElementById('app-main-content');
    if (mainEl) mainEl.innerHTML = viewsHtml.join('\n');

    const modalsEl = document.getElementById('app-modals-root');
    if (modalsEl) modalsEl.innerHTML = modalsHtml;
}

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await loadAppPages();
    } catch (err) {
        console.error('Failed to load page partials:', err);
    }

    window.AppState = AppState;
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
            if (!AppState.fields || AppState.fields.length === 0) {
                syncFieldsWithUserProfile();
            }
            const approval = (cachedUser && cachedUser.approvalStatus) || AppState.profile.approvalStatus || 'APPROVED';
            if (approval === 'PENDING' || approval === 'REJECTED') {
                navigateTo('onboarding-pending');
            } else {
                const validAppViews = ['home', 'field', 'ai', 'market', 'sell', 'settings'];
                const hashView = window.location.hash ? window.location.hash.replace('#', '').trim() : '';
                const savedView = localStorage.getItem('agrimitra_current_view') || '';
                const initialView = validAppViews.includes(hashView)
                    ? hashView
                    : (validAppViews.includes(savedView) ? savedView : 'home');
                navigateTo(initialView);
            }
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
                    if (!AppState.fields || AppState.fields.length === 0) {
                        syncFieldsWithUserProfile();
                    }
                }
                const resolvedApproval = u.approvalStatus || (u.onboardingCompleted ? 'APPROVED' : 'PENDING');
                AppState.profile.approvalStatus = resolvedApproval;
                AppState.profile.rejectionReason = u.rejectionReason || '';
                saveState();
                if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();
                if (u.onboardingCompleted && (resolvedApproval === 'PENDING' || resolvedApproval === 'REJECTED')) {
                    navigateTo('onboarding-pending');
                } else if (u.onboardingCompleted && resolvedApproval === 'APPROVED' && AppState.currentView === 'onboarding-pending') {
                    navigateTo('home');
                }
                if (AppState.currentView === 'settings' && typeof renderSettingsPage === 'function') renderSettingsPage();
                if (AppState.currentView === 'home' && typeof renderHomeDashboard === 'function') renderHomeDashboard();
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
        localStorage.removeItem('agrimitra_current_view');
        if (window.location.hash) {
            history.replaceState(null, '', window.location.pathname);
        }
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
