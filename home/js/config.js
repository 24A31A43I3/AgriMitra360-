/* AgriMitra 360° Home Configuration (Connected to Live AppState & IoT) */
window.AgriConfig = {
  baseUrl: '',
  pollMs: 1000,
  listPollMs: 15000,
  staleAfterMs: 120000,
  confirmTimeoutMs: 15000,
  routes: {
    home: '#home',
    aiDoctor: '#ai',
    activity: '#field',
    cart: '#cart',
    profile: '#field',
  },
  nav: [],
};

window.AgriHooks = {
  navigate: (url) => {
    if (!window.navigateTo) return;
    if (url === '#ai' || url === '/ai-doctor') window.navigateTo('ai');
    else if (url === '#field') window.navigateTo('field');
    else if (url === '#market') window.navigateTo('market');
    else if (url === '#sell') window.navigateTo('sell');
    else window.navigateTo('home');
  },
  openDiagnosis: (alert) => {
    if (window.navigateTo) window.navigateTo('ai');
    if (alert && alert.id && window.triggerSampleDiagnosis) {
      window.triggerSampleDiagnosis(alert.id);
    }
  },
  narrate: (text) => {
    if (window.speakText) window.speakText(text);
  },
};
