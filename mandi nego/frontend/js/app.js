import { negotiatorApi, getAuthToken } from './api.js';
import { renderPriceTrendChart, renderBuyerComparisonChart } from './charts.js';
import { applyTranslations } from './i18n.js';

function getMainAppFarmerContext() {
  let profile = null;
  let fields = [];
  try {
    if (window.parent && window.parent !== window && window.parent.AppState) {
      profile = window.parent.AppState.profile || null;
      fields = Array.isArray(window.parent.AppState.fields) ? window.parent.AppState.fields : [];
    }
  } catch {
    // Ignore cross-frame access issues
  }
  if (!profile) {
    try { profile = JSON.parse(localStorage.getItem('agrimitra_profile') || 'null'); } catch { profile = null; }
  }
  if (!fields.length) {
    try { fields = JSON.parse(localStorage.getItem('agrimitra_fields') || '[]'); } catch { fields = []; }
  }

  const rawCrops = [];
  fields.forEach((f) => { if (f && f.crop) rawCrops.push(String(f.crop).trim()); });
  if (!rawCrops.length && profile && Array.isArray(profile.crops)) {
    profile.crops.forEach((c) => { if (c) rawCrops.push(String(c).trim()); });
  }
  if (!rawCrops.length && profile && profile.primaryCrop) {
    rawCrops.push(String(profile.primaryCrop).trim());
  }

  const areaStr = (profile && (profile.area || profile.location)) ? String(profile.area || profile.location) : '';
  const cleanArea = areaStr.replace(/\(GPS:.*?\)/gi, '').trim();
  const parts = cleanArea.split(',').map((s) => s.trim()).filter(Boolean);
  const district = parts.length >= 2 ? parts[0] : (parts[0] || '');
  const stateName = parts.length >= 2 ? parts[parts.length - 1] : '';

  return {
    isMainAppLoggedIn: Boolean(localStorage.getItem('agrimitra_auth_token') || (profile && profile.name)),
    profile,
    fields,
    grownCrops: [...new Set(rawCrops)],
    stateName,
    district,
  };
}

function mapFarmerCropsToCommodities(grownCrops, allCommodities) {
  if (!grownCrops || !grownCrops.length) return allCommodities || [];
  const out = [];
  const addUnique = (val) => { if (val && !out.includes(val)) out.push(val); };

  grownCrops.forEach((crop) => {
    const lower = crop.toLowerCase();
    if (lower.includes('rice') || lower.includes('paddy')) {
      const paddyMatches = (allCommodities || []).filter((c) => c.toLowerCase().includes('paddy') || c.toLowerCase().includes('rice'));
      if (paddyMatches.length) paddyMatches.forEach(addUnique);
      else addUnique('Paddy (Common)');
    } else if (lower.includes('chilli')) {
      const chilliMatch = (allCommodities || []).find((c) => c.toLowerCase().includes('chilli'));
      addUnique(chilliMatch || 'Dry Red Chilli');
    } else {
      const exact = (allCommodities || []).find((c) => c.toLowerCase() === lower || c.toLowerCase().includes(lower));
      addUnique(exact || crop);
    }
  });
  return out;
}

const state = {
  currentView: 'dashboard',
  meta: null,
  mode: 'live',
  strategy: 'balanced',
  maxRounds: 5,
  pollIntervalSeconds: 3,
  livePollTimer: null,
  currentCrop: null,
  currentPrediction: null,
  currentMandiResult: null,
  currentMatchedBuyers: [],
  currentNegotiation: null,
  currentOffers: [],
  currentRecommendations: null,
  currentDeal: null,
  selectedCropFiles: [],
};

const VIEW_TITLES = {
  dashboard: ['Dashboard Overview', 'AI-assisted fair price prediction, mandi selection & multi-buyer negotiation'],
  'crop-details': ['Start New Negotiation', 'Enter crop, quantity, 5 mandatory quality images & farmer floor price'],
  'price-prediction': ['Mandi Price Prediction', 'ML-estimated modal price, uncertainty band & historical trend'],
  'best-mandi': ['Best Mandi Finder', 'Compare mandis by net expected return after transport & fees'],
  'buyer-matching': ['Buyer Matching', 'Ranked eligible buyers with match scores and initial offers'],
  'crop-listings': ['Crop Listings', 'Manage your published crop lots and MongoDB GridFS images'],
  'register-buyer': ['Register as Buyer', 'Register a buyer account with automatic 5–20s activation'],
  'live-negotiation': ['Live Multi-Buyer Negotiation', 'Automated AI counteroffers with farmer minimum-price protection'],
  'best-deal': ['Best Deal Recommendation', 'Compare net revenue & confirm, reject, or continue negotiation'],
  'deals-logistics': ['Transport & Payments', 'Schedule pickup dates via calendar, track delivery, and view payment status'],
  history: ['Negotiation & Deal History', 'Saved negotiations, archived sessions, and confirmed deal receipts'],
  notifications: ['Real-Time Notifications', 'Live buyer counteroffers, protection alerts, and archive management'],
  settings: ['Settings & Data Mode', 'Configure real-time sync interval, AI bargaining strategy & rounds'],
};

function formatINR(val) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}

function showAlert(message, type = 'info') {
  const banner = document.getElementById('global-alert');
  if (!banner) return;
  const styles = {
    error: 'bg-red-50 border-red-200 text-[#ba1a1a]',
    success: 'bg-emerald-50 border-emerald-200 text-[#012d1d]',
    info: 'bg-amber-50 border-amber-200 text-amber-900',
  };
  banner.className = `mx-4 lg:mx-8 mt-4 p-4 rounded-2xl border text-sm flex items-center justify-between gap-3 ${styles[type] || styles.info}`;
  banner.innerHTML = `<span>${escapeHtml(message)}</span><button onclick="this.parentElement.classList.add('hidden')" class="font-bold text-xs px-2 py-1">✕</button>`;
  banner.classList.remove('hidden');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function switchView(viewId) {
  state.currentView = viewId;
  document.querySelectorAll('.view-panel').forEach((el) => el.classList.add('hidden'));
  const target = document.getElementById(`view-${viewId}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });

  const [title, subtitle] = VIEW_TITLES[viewId] || ['Agri Mandi AI', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = subtitle;

  if (viewId === 'history') loadHistory(state.historyArchived || false);
  if (viewId === 'notifications') loadFarmerNotifications();
  if (viewId === 'dashboard') refreshDashboardStats();
  if (viewId === 'register-buyer') loadRegisteredBuyers();
  if (viewId === 'crop-listings') loadFarmerCropListings();
  if (viewId === 'deals-logistics') loadFarmerDealsLogistics();

  if (viewId === 'live-negotiation' && state.currentNegotiation) {
    startLivePolling();
  } else {
    stopLivePolling();
  }
}

function startLivePolling() {
  stopLivePolling();
  state.livePollTimer = setInterval(async () => {
    if (!state.currentNegotiation || ['Stopped', 'Accepted', 'Rejected', 'Completed'].includes(state.currentNegotiation.status)) {
      stopLivePolling();
      return;
    }
    try {
      const prevCount = (state.currentOffers || []).length;
      const full = await negotiatorApi.getNegotiation(state.currentNegotiation._id);
      const nextOffers = full.offers || [];
      state.currentNegotiation = full.negotiation;
      state.currentOffers = nextOffers;
      if (nextOffers.length > prevCount) {
        const latest = nextOffers[nextOffers.length - 1];
        if (latest && (latest.actor === 'buyer' || latest.senderRole === 'buyer')) {
          playNotificationSound();
          showAlert(
            `New buyer counter-offer: ${latest.buyerName || 'Buyer'} offered ₹${Number(latest.pricePerQtl || 0).toLocaleString('en-IN')}/qtl`,
            'info'
          );
          loadFarmerNotifications();
        }
      }
      renderNegotiationRoom();
    } catch {
      // Ignore transient polling errors
    }
  }, state.pollIntervalSeconds * 1000);
}

function stopLivePolling() {
  if (state.livePollTimer) {
    clearInterval(state.livePollTimer);
    state.livePollTimer = null;
  }
}

function updateModeBadges() {
  const topBadge = document.getElementById('top-data-source-badge');
  const sideText = document.getElementById('mode-label-text');
  if (topBadge) {
    topBadge.textContent = 'Real-Time Negotiation Engine';
  }
  if (sideText) {
    sideText.textContent = 'Live Real-Time';
  }
}

async function initApp() {
  bindNavigation();
  bindFormsAndButtons();
  updateModeBadges();

  // Default harvest date to today
  const harvestEl = document.getElementById('harvestDate');
  if (harvestEl && !harvestEl.value) {
    harvestEl.value = new Date().toISOString().split('T')[0];
  }

  await checkSystemHealth();
  await loadMetadata();
  await refreshDashboardStats();
  await loadFarmerNotifications();
  connectFarmerRealtimeStream();
  setInterval(loadFarmerNotifications, 8000);
  const savedLang = localStorage.getItem('agrimitra_language') || 'en';
  if (savedLang && savedLang !== 'en') {
    applyTranslations(savedLang);
  }
}

function requestPushPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then((perm) => {
      if (perm === 'granted') {
        showAlert('Real-time OS push notifications enabled!', 'success');
      }
    });
  } else if ('Notification' in window && Notification.permission === 'granted') {
    showAlert('Real-time OS push notifications are already active.', 'info');
  }
}

function triggerBrowserPush(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, tag: `agri-farmer-${Date.now()}` });
    } catch {
      // Fallback if browser blocks constructor in certain contexts
    }
  }
}

function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq, startOffset, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.22, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(880, 0, 0.16);
    playTone(1174.66, 0.12, 0.24);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

function connectFarmerRealtimeStream() {
  const token = getAuthToken();
  if (!token) return;
  if (state.farmerEventSource) {
    state.farmerEventSource.close();
  }
  const apiBase = window.AGRI_NEGOTIATOR_API_BASE || '/api';
  const es = new EventSource(`${apiBase}/events?role=farmer&token=${encodeURIComponent(token)}`);
  state.farmerEventSource = es;
  es.addEventListener('push_notification', (ev) => {
    try {
      const notif = JSON.parse(ev.data);
      playNotificationSound();
      triggerBrowserPush(notif.title, notif.message);
      showAlert(`${notif.title}: ${notif.message}`, 'info');
      loadFarmerNotifications();
    } catch {
      // ignore
    }
  });
  es.addEventListener('negotiation_update', async (ev) => {
    try {
      const { negotiationId } = JSON.parse(ev.data);
      if (state.currentNegotiation && String(state.currentNegotiation._id) === String(negotiationId)) {
        const prevCount = (state.currentOffers || []).length;
        const full = await negotiatorApi.getNegotiation(negotiationId);
        const nextOffers = full.offers || [];
        state.currentNegotiation = full.negotiation;
        state.currentOffers = nextOffers;
        if (nextOffers.length > prevCount) {
          const latest = nextOffers[nextOffers.length - 1];
          if (latest && (latest.actor === 'buyer' || latest.senderRole === 'buyer')) {
            playNotificationSound();
          }
        }
        renderNegotiationRoom();
      }
    } catch {
      // ignore
    }
  });
}

async function checkSystemHealth() {
  const pill = document.getElementById('health-status-text');
  const statMl = document.getElementById('stat-ml-status');
  try {
    const health = await negotiatorApi.getHealth();
    const mlOk = health?.mlService?.available && health?.mlService?.model_loaded;
    if (pill) {
      pill.textContent = mlOk ? 'Online' : 'ML Offline';
      pill.className = mlOk ? 'font-bold text-[#116c4a]' : 'font-bold text-amber-600';
    }
    if (statMl) {
      statMl.textContent = mlOk ? 'Ready (Joblib)' : 'Unavailable';
      statMl.className = mlOk
        ? 'text-sm font-extrabold text-[#116c4a] mt-2'
        : 'text-sm font-extrabold text-[#ba1a1a] mt-2';
    }
  } catch {
    if (pill) {
      pill.textContent = 'Offline';
      pill.className = 'font-bold text-[#ba1a1a]';
    }
    if (statMl) statMl.textContent = 'API Offline';
  }
}

async function loadMetadata() {
  try {
    const meta = await negotiatorApi.getMandiMeta();
    state.meta = meta;
    populateDropdowns(meta);
  } catch {
    // Fallback options if ML service is temporarily offline
    populateDropdowns({
      commodities: ['Dry Red Chilli', 'Cotton', 'Wheat', 'Paddy (Basmati)', 'Paddy (Common)', 'Soybean', 'Maize', 'Onion', 'Tomato', 'Mustard'],
      states: ['Telangana', 'Andhra Pradesh', 'Punjab', 'Haryana', 'Maharashtra', 'Madhya Pradesh'],
      state_mandis: {
        Telangana: ['Warangal APMC', 'Nizamabad', 'Khammam'],
        'Andhra Pradesh': ['Guntur', 'Kurnool', 'Adoni'],
        Punjab: ['Ludhiana', 'Amritsar', 'Patiala'],
      },
      commodity_stats: {
        'Dry Red Chilli': { varieties: ['Teja', 'Sannam', 'Byadgi'] },
        Cotton: { varieties: ['Bunny Bt', 'Shankar-6', 'DCH-32'] },
        Wheat: { varieties: ['Sharbati', 'HD-2967', 'Lokwan'] },
      },
    });
  }
}

function isKgCrop(cropName) {
  const c = String(cropName || '').toLowerCase();
  return c.includes('tomato') || c.includes('potato');
}

function formatWeight(qtl, cropName) {
  const val = Number(qtl) || 0;
  if (isKgCrop(cropName)) {
    return `${Math.round(val * 100)} kg`;
  }
  return `${val} qtl`;
}

function formatUnitPrice(perQtl, cropName) {
  const val = Number(perQtl) || 0;
  if (isKgCrop(cropName)) {
    return `${formatINR(Math.round(val / 100))}/kg`;
  }
  return `${formatINR(val)}/qtl`;
}

function updateCropUnitLabels(cropName) {
  const useKg = isKgCrop(cropName);
  const qtyLabel = document.getElementById('quantity-label');
  const qtyInput = document.getElementById('quantityQtl');
  const expLabel = document.getElementById('expected-price-label');
  const expInput = document.getElementById('expectedPricePerQtl');
  const minLabel = document.getElementById('min-price-label');
  const minInput = document.getElementById('minAcceptablePricePerQtl');

  if (qtyLabel) qtyLabel.textContent = useKg ? 'Total Quantity (Kgs) *' : 'Total Quantity (Quintals) *';
  if (qtyInput) qtyInput.placeholder = useKg ? 'e.g., 500' : 'e.g., 50';
  if (expLabel) expLabel.textContent = useKg ? 'Expected Price (₹/Kg) *' : 'Expected Price (₹/Quintal) *';
  if (expInput) expInput.placeholder = useKg ? 'e.g., 35' : 'e.g., 12800';
  if (minLabel) minLabel.textContent = useKg ? 'Minimum Acceptable Price (₹/Kg) *' : 'Minimum Acceptable Price (₹/Quintal) *';
  if (minInput) minInput.placeholder = useKg ? 'e.g., 30' : 'e.g., 11800';
}

function populateDropdowns(meta) {
  const cropSel = document.getElementById('cropName');
  const stateSel = document.getElementById('state');
  const districtInput = document.getElementById('district');
  if (!cropSel || !stateSel) return;

  const mainCtx = getMainAppFarmerContext();
  const allowedCommodities = mapFarmerCropsToCommodities(mainCtx.grownCrops, meta.commodities || []);

  cropSel.innerHTML = allowedCommodities.length === 1 ? '' : '<option value="">Select Crop</option>';
  allowedCommodities.forEach((c) => {
    cropSel.innerHTML += `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`;
  });

  stateSel.innerHTML = '<option value="">Select State</option>';
  (meta.states || []).forEach((s) => {
    stateSel.innerHTML += `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`;
  });

  const buyerStateSel = document.getElementById('buyerState');
  if (buyerStateSel) {
    buyerStateSel.innerHTML = '<option value="">Select State</option>';
    (meta.states || []).forEach((s) => {
      buyerStateSel.innerHTML += `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`;
    });
  }

  const cropsGrid = document.getElementById('buyer-required-crops-grid');
  if (cropsGrid) {
    cropsGrid.innerHTML = (meta.commodities || [])
      .map(
        (c) => `
        <label class="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#f3f4f0] hover:bg-[#edeef0] text-xs font-medium text-[#012d1d] cursor-pointer">
          <input type="checkbox" name="buyerRequiredCrop" value="${escapeHtml(c)}" class="rounded border-[#c0c9bf] text-[#116c4a]" />
          <span class="truncate">${escapeHtml(c)}</span>
        </label>
      `
      )
      .join('');
  }

  cropSel.addEventListener('change', () => {
    const varietySel = document.getElementById('variety');
    const varieties = meta.commodity_stats?.[cropSel.value]?.varieties || ['Standard'];
    varietySel.innerHTML = varieties
      .map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)
      .join('');
    updateCropUnitLabels(cropSel.value);
  });

  stateSel.addEventListener('change', () => {
    const mandiSel = document.getElementById('preferredMandi');
    const mandis = meta.state_mandis?.[stateSel.value] || [];
    mandiSel.innerHTML = '<option value="">Auto-Select Best Mandi</option>';
    mandis.forEach((m) => {
      mandiSel.innerHTML += `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`;
    });
  });

  // Auto-select farmer's grown crop and prefill State & District from main app login data
  if (allowedCommodities.length >= 1) {
    cropSel.value = allowedCommodities[0];
    cropSel.dispatchEvent(new Event('change'));
  }

  if (mainCtx.stateName) {
    const matchedOpt = Array.from(stateSel.options).find(
      (opt) => opt.value.toLowerCase() === mainCtx.stateName.toLowerCase()
    );
    if (matchedOpt) {
      stateSel.value = matchedOpt.value;
    } else {
      const extraOpt = new Option(mainCtx.stateName, mainCtx.stateName, true, true);
      stateSel.add(extraOpt);
      stateSel.value = mainCtx.stateName;
    }
    stateSel.dispatchEvent(new Event('change'));
  }

  if (districtInput && mainCtx.district && !districtInput.value) {
    districtInput.value = mainCtx.district;
  }
}

async function refreshDashboardStats() {
  const token = getAuthToken();
  const mainCtx = getMainAppFarmerContext();
  const authBtn = document.getElementById('btn-auth-account');
  const authUser = (() => {
    try { return JSON.parse(localStorage.getItem('agri_auth_user') || 'null'); } catch { return null; }
  })();
  const authLabel = document.getElementById('auth-btn-label');

  if (mainCtx.isMainAppLoggedIn) {
    if (authBtn) authBtn.classList.add('hidden');
  } else {
    if (authBtn) authBtn.classList.remove('hidden');
    if (authLabel) {
      authLabel.textContent = authUser ? `${authUser.username} (${authUser.role})` : 'Sign In';
    }
  }
  if (!token) return;
  try {
    const sum = await negotiatorApi.getDashboardSummary();
    document.getElementById('stat-total-crops').textContent = sum.totalCropsListed ?? 0;
    document.getElementById('stat-total-negs').textContent = sum.activeNegotiationsCount ?? 0;
    document.getElementById('stat-pending-offers').textContent = sum.pendingBuyerOffers ?? 0;
    document.getElementById('stat-best-offer').textContent = formatINR(sum.bestAvailableOfferPerQtl ?? 0);
    document.getElementById('stat-total-deals').textContent = sum.completedDealsCount ?? 0;
  } catch {
    // Ignore stats errors when unauthenticated or DB offline
  }
}

function bindNavigation() {
  document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });
  document.getElementById('btn-quick-start')?.addEventListener('click', () => switchView('crop-details'));
}

function bindFormsAndButtons() {
  document.getElementById('crop-form')?.addEventListener('submit', handleCropSubmit);
  document.getElementById('buyer-register-form')?.addEventListener('submit', handleBuyerRegister);
  document.getElementById('btn-refresh-buyers')?.addEventListener('click', loadRegisteredBuyers);
  document.getElementById('btn-start-multi-negotiation')?.addEventListener('click', handleStartNegotiation);
  document.getElementById('btn-next-round')?.addEventListener('click', () => handleNextRound());
  document.getElementById('btn-refresh-live-neg')?.addEventListener('click', async () => {
    if (!state.currentNegotiation) return;
    const full = await negotiatorApi.getNegotiation(state.currentNegotiation._id);
    state.currentNegotiation = full.negotiation;
    state.currentOffers = full.offers || [];
    renderNegotiationRoom();
  });
  document.getElementById('btn-stop-neg')?.addEventListener('click', handleStopNegotiation);
  document.getElementById('btn-view-best-deal')?.addEventListener('click', () => {
    renderBestDealView();
    switchView('best-deal');
  });
  document.getElementById('btn-accept-deal')?.addEventListener('click', handleAcceptDeal);
  document.getElementById('btn-quick-expected')?.addEventListener('click', () => {
    if (state.currentNegotiation) {
      document.getElementById('farmer-custom-counter-input').value = state.currentNegotiation.farmerExpectedPrice;
    }
  });
  document.getElementById('btn-quick-fair')?.addEventListener('click', () => {
    if (state.currentNegotiation) {
      document.getElementById('farmer-custom-counter-input').value = Math.round(state.currentNegotiation.predictedFairPrice);
    }
  });
  document.getElementById('btn-quick-min')?.addEventListener('click', () => {
    if (state.currentNegotiation) {
      document.getElementById('farmer-custom-counter-input').value = state.currentNegotiation.farmerMinPrice;
    }
  });
  document.getElementById('btn-reject-deal')?.addEventListener('click', handleRejectDeal);
  document.getElementById('btn-continue-neg-from-deal')?.addEventListener('click', () => switchView('live-negotiation'));
  document.getElementById('btn-download-receipt')?.addEventListener('click', downloadReceipt);
  document.getElementById('btn-refresh-history')?.addEventListener('click', () => loadHistory(state.historyArchived || false));
  document.getElementById('btn-history-active')?.addEventListener('click', () => loadHistory(false));
  document.getElementById('btn-history-archived')?.addEventListener('click', () => loadHistory(true));
  document.getElementById('btn-refresh-farmer-notifs')?.addEventListener('click', loadFarmerNotifications);
  document.getElementById('btn-enable-farmer-push')?.addEventListener('click', requestPushPermission);
  document.getElementById('btn-sidebar-register-buyer')?.addEventListener('click', () => switchView('register-buyer'));
  document.getElementById('btn-refresh-crops')?.addEventListener('click', loadFarmerCropListings);
  document.getElementById('crop-images-input')?.addEventListener('change', handleCropImagesSelected);
  document.getElementById('btn-send-targeted-counter')?.addEventListener('click', handleTargetedCounter);
  document.getElementById('farmer-thread-filter')?.addEventListener('change', () => renderNegotiationRoom());
  document.getElementById('lang-selector')?.addEventListener('change', (e) => applyTranslations(e.target.value));
  document.getElementById('btn-auth-account')?.addEventListener('click', () => {
    const hasToken = Boolean(localStorage.getItem('agri_auth_token'));
    document.getElementById('btn-auth-logout')?.classList.toggle('hidden', !hasToken);
    document.getElementById('auth-modal')?.classList.remove('hidden');
  });
  document.getElementById('btn-close-auth-modal')?.addEventListener('click', () => {
    document.getElementById('auth-modal')?.classList.add('hidden');
  });
  document.getElementById('auth-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await negotiatorApi.loginAuth(
        document.getElementById('authUsername').value.trim(),
        document.getElementById('authPassword').value
      );
      localStorage.setItem('agri_auth_token', res.token);
      localStorage.setItem('agri_auth_user', JSON.stringify(res.user));
      document.getElementById('auth-modal').classList.add('hidden');
      showAlert(`Signed in as ${res.user.username} (${res.user.role})`, 'success');
      connectFarmerRealtimeStream();
      refreshDashboardStats();
      loadFarmerNotifications();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });
  document.getElementById('btn-auth-register')?.addEventListener('click', async () => {
    try {
      const res = await negotiatorApi.registerAuth({
        name: document.getElementById('authName').value.trim() || document.getElementById('authUsername').value.trim(),
        username: document.getElementById('authUsername').value.trim(),
        password: document.getElementById('authPassword').value,
        role: 'farmer',
      });
      localStorage.setItem('agri_auth_token', res.token);
      localStorage.setItem('agri_auth_user', JSON.stringify(res.user));
      document.getElementById('auth-modal').classList.add('hidden');
      showAlert(`Account created & signed in as ${res.user.username} (${res.user.role})`, 'success');
      connectFarmerRealtimeStream();
      refreshDashboardStats();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });
  document.getElementById('btn-auth-logout')?.addEventListener('click', () => {
    localStorage.removeItem('agri_auth_token');
    localStorage.removeItem('agri_auth_user');
    if (state.farmerEventSource) state.farmerEventSource.close();
    document.getElementById('auth-modal').classList.add('hidden');
    refreshDashboardStats();
    showAlert('Signed out.', 'info');
  });
  document.getElementById('btn-schedule-transport')?.addEventListener('click', () => {
    if (!state.currentDeal) return;
    openTransportScheduleModal(state.currentDeal);
  });
  document.getElementById('btn-close-transport-modal')?.addEventListener('click', () => {
    document.getElementById('transport-schedule-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-refresh-deals-logistics')?.addEventListener('click', loadFarmerDealsLogistics);
  document.getElementById('transport-schedule-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dealId = document.getElementById('sched-deal-id').value;
    const pickupDate = document.getElementById('sched-pickup-date').value;
    if (!dealId || !pickupDate) {
      showAlert('Please select a pickup date from the calendar.', 'error');
      return;
    }
    try {
      const updated = await negotiatorApi.scheduleDealTransport(dealId, {
        pickupDate,
        transporterName: document.getElementById('sched-transporter-name').value.trim(),
        transporterPhone: document.getElementById('sched-transporter-phone').value.trim(),
        vehicleType: document.getElementById('sched-vehicle-type').value.trim(),
        pickupLocation: document.getElementById('sched-pickup-location').value.trim(),
        deliveryStatus: document.getElementById('sched-delivery-status').value,
      });
      document.getElementById('transport-schedule-modal').classList.add('hidden');
      if (state.currentDeal && state.currentDeal._id === updated._id) {
        state.currentDeal = updated;
        renderDealReceipt(updated);
      }
      await loadFarmerDealsLogistics();
      showAlert(`Pickup scheduled for ${pickupDate} and Buyer has been notified!`, 'success');
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });
  document.getElementById('btn-sandbox-payment')?.addEventListener('click', async () => {
    if (!state.currentDeal) return;
    try {
      const updated = await negotiatorApi.updateDealPayment(state.currentDeal._id, {
        paymentStatus: 'Payment_Completed',
        paymentMethod: 'Sandbox_Escrow',
        paymentReference: `SBX-${Date.now().toString().slice(-6)}`,
      });
      state.currentDeal = updated;
      renderDealReceipt(updated);
      showAlert('Sandbox escrow payment recorded (non-production test mode).', 'success');
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  document.getElementById('setting-poll-seconds')?.addEventListener('change', (e) => {
    const val = Math.min(30, Math.max(2, Number(e.target.value || 3)));
    state.pollIntervalSeconds = val;
    e.target.value = val;
    if (state.currentView === 'live-negotiation' && state.currentNegotiation) {
      startLivePolling();
    }
  });
  document.getElementById('setting-strategy')?.addEventListener('change', (e) => {
    state.strategy = e.target.value;
  });
  document.getElementById('setting-max-rounds')?.addEventListener('change', (e) => {
    const val = Math.min(10, Math.max(1, Number(e.target.value || 5)));
    state.maxRounds = val;
    e.target.value = val;
  });
}

async function handleCropSubmit(e) {
  e.preventDefault();
  const errorEl = document.getElementById('crop-form-error');
  errorEl.textContent = '';

  const selectedCropName = document.getElementById('cropName').value;
  const rawQty = Number(document.getElementById('quantityQtl').value);
  const rawExpected = Number(document.getElementById('expectedPricePerQtl').value);
  const rawMin = Number(document.getElementById('minAcceptablePricePerQtl').value);
  const useKg = isKgCrop(selectedCropName);

  const payload = {
    cropName: selectedCropName,
    variety: document.getElementById('variety').value || 'Standard',
    grade: document.getElementById('grade').value,
    quantityQtl: useKg ? Math.round((rawQty / 100) * 1000) / 1000 : rawQty,
    state: document.getElementById('state').value,
    district: document.getElementById('district').value.trim(),
    preferredMandi: document.getElementById('preferredMandi').value,
    expectedPricePerQtl: useKg ? Math.round(rawExpected * 100) : rawExpected,
    minAcceptablePricePerQtl: useKg ? Math.round(rawMin * 100) : rawMin,
    harvestDate: document.getElementById('harvestDate').value,
    perishability: document.getElementById('perishability')?.value || 'Medium',
    urgency: document.getElementById('urgency')?.value || 'Normal',
    moisturePct: document.getElementById('moisturePct')?.value ? Number(document.getElementById('moisturePct').value) : undefined,
    additionalInfo: document.getElementById('additionalInfo').value.trim(),
  };

  if (payload.quantityQtl <= 0) {
    errorEl.textContent = 'Quantity must be greater than zero.';
    return;
  }
  if (payload.minAcceptablePricePerQtl > payload.expectedPricePerQtl) {
    errorEl.textContent = 'Minimum acceptable price cannot exceed expected selling price.';
    return;
  }
  if (state.selectedCropFiles.length !== 5) {
    errorEl.textContent = `Exactly 5 crop-quality images are required (currently ${state.selectedCropFiles.length}/5).`;
    return;
  }

  const formData = new FormData();
  Object.entries(payload).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      formData.append(k, String(v));
    }
  });
  state.selectedCropFiles.forEach((file) => {
    formData.append('images', file);
  });

  const progressWrap = document.getElementById('crop-upload-progress-wrap');
  const progressBar = document.getElementById('crop-upload-progress-bar');
  const progressText = document.getElementById('crop-upload-progress-text');
  progressWrap?.classList.remove('hidden');

  const submitBtn = document.getElementById('btn-submit-crop');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span>Uploading 5 Images & Analyzing...</span>';

  try {
    const crop = await negotiatorApi.createCropWithImages(formData, (pct) => {
      if (progressBar) progressBar.style.width = `${pct}%`;
      if (progressText) progressText.textContent = `Uploading 5 images to MongoDB GridFS: ${pct}%`;
    });
    if (progressText) progressText.textContent = 'All 5 images stored in MongoDB GridFS!';
    state.currentCrop = crop;
    upsertCachedMandiCrop(crop);
    state.selectedCropFiles = [];
    renderCropImagePreviews();

    const targetMandi = payload.preferredMandi || `${payload.district} APMC`;
    const pred = await negotiatorApi.predictPrice({
      cropId: crop._id,
      commodity: crop.cropName,
      variety: crop.variety,
      grade: crop.grade,
      state: crop.state,
      mandi: targetMandi,
      distanceKm: 32,
      arrivalsQtl: 1150,
      buyerDemandScore: 0.78,
    });
    state.currentPrediction = pred;

    const [historyRes, mandiRes, buyersRes, timingRes] = await Promise.all([
      negotiatorApi.getPriceHistory(crop.cropName, crop.state, targetMandi).catch(() => ({ records: [] })),
      negotiatorApi.findBestMandi({
        commodity: crop.cropName,
        grade: crop.grade,
        state: crop.state,
        quantityQtl: crop.quantityQtl,
        preferredMandi: payload.preferredMandi,
        predictedFairPrice: pred.predicted_modal_price,
      }),
      negotiatorApi.matchBuyers({
        commodity: crop.cropName,
        grade: crop.grade,
        quantityQtl: crop.quantityQtl,
        state: crop.state,
        predictedFairPrice: pred.predicted_modal_price,
        mode: state.mode,
      }),
      negotiatorApi.getSellTiming({
        currentPricePerQtl: pred.predicted_modal_price,
        predictedModalPrice: pred.predicted_modal_price,
        marketTrend: pred.market_trend,
        trendChangePct: pred.trend_change_pct,
        quantityQtl: crop.quantityQtl,
        perishability: crop.perishability,
        urgency: crop.urgency,
      }).catch(() => null),
    ]);

    state.currentMandiResult = mandiRes;
    state.currentMatchedBuyers = buyersRes.buyers || [];

    renderPredictionView(pred, historyRes.records || [], timingRes);
    renderBestMandiView(mandiRes);
    renderBuyersView(buyersRes, pred.predicted_modal_price, crop.minAcceptablePricePerQtl);

    showAlert('Crop validated! ML Price Prediction, Best Mandi & Buyer Matches are ready.', 'success');
    switchView('price-prediction');
  } catch (err) {
    errorEl.textContent = err.message;
    showAlert(err.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span class="material-symbols-outlined text-lg">auto_awesome</span><span>Submit & Run AI Price Analysis</span>';
  }
}

function renderPredictionView(pred, historyRecords, timingRes = null) {
  document.getElementById('prediction-empty').classList.add('hidden');
  document.getElementById('prediction-content').classList.remove('hidden');

  if (timingRes) {
    document.getElementById('sell-timing-badge').textContent = timingRes.label;
    document.getElementById('sell-timing-reason').textContent = (timingRes.reasons || []).join(' ');
    document.getElementById('sell-timing-disclaimer').textContent = timingRes.disclaimer || '';
  }

  const activeCropName = state.currentCrop?.cropName || '';
  document.getElementById('pred-modal-price').textContent = formatUnitPrice(pred.predicted_modal_price, activeCropName);
  document.getElementById('pred-range').textContent = isKgCrop(activeCropName)
    ? `${formatINR(Math.round(pred.estimated_min_price / 100))} – ${formatINR(Math.round(pred.estimated_max_price / 100))}/kg`
    : `${formatINR(pred.estimated_min_price)} – ${formatINR(pred.estimated_max_price)}`;
  document.getElementById('pred-uncertainty').textContent = isKgCrop(activeCropName)
    ? `Uncertainty: ±${formatINR(Math.round(pred.uncertainty_range / 100))}/kg (${pred.model_name})`
    : `Uncertainty: ±${formatINR(pred.uncertainty_range)} (${pred.model_name})`;
  document.getElementById('pred-recommended').textContent = formatUnitPrice(pred.recommended_selling_price, activeCropName);
  document.getElementById('pred-floor').textContent = `Suggested Floor: ${formatUnitPrice(pred.suggested_negotiation_floor, activeCropName)}`;
  document.getElementById('pred-trend').textContent = `${pred.market_trend} (${pred.trend_change_pct >= 0 ? '+' : ''}${pred.trend_change_pct}%)`;
  document.getElementById('pred-confidence').textContent = `Confidence: ${Math.round((pred.confidence_score || 0.8) * 100)}%`;
  document.getElementById('pred-source-badge').textContent = pred.is_demo_data ? 'Demo Data (Synthetic APMC)' : 'Live Market Data';
  document.getElementById('pred-chart-subtitle').textContent = `${state.currentCrop.cropName} (${state.currentCrop.state}) — ${pred.is_demo_data ? 'Demo Reference History' : 'Live History'}`;

  renderPriceTrendChart(
    document.getElementById('priceTrendChart'),
    historyRecords,
    pred.predicted_modal_price
  );
}

function renderBestMandiView(mandiRes) {
  if (!mandiRes || !mandiRes.bestMandi) {
    document.getElementById('mandi-empty').classList.remove('hidden');
    document.getElementById('mandi-content').classList.add('hidden');
    return;
  }

  document.getElementById('mandi-empty').classList.add('hidden');
  document.getElementById('mandi-content').classList.remove('hidden');

  const best = mandiRes.bestMandi;
  const activeCropName = state.currentCrop?.cropName || '';
  document.getElementById('best-mandi-name').textContent = `${best.mandiName} (${best.state})`;
  document.getElementById('best-mandi-meta').textContent = `Modal: ${formatUnitPrice(best.currentPricePerQtl, activeCropName)} • Distance: ${best.distanceKm} km • Trend: ${best.trend}`;
  document.getElementById('best-mandi-net').textContent = formatINR(best.estimatedNetReturn);

  const tbody = document.getElementById('mandi-table-body');
  tbody.innerHTML = (mandiRes.comparisons || [])
    .map(
      (m, idx) => `
      <tr class="${idx === 0 ? 'bg-emerald-50/70 font-semibold' : ''}">
        <td class="py-3 pr-3">${escapeHtml(m.mandiName)} <span class="text-[10px] text-[#414942]">(${escapeHtml(m.state)})</span></td>
        <td class="py-3 px-3">${formatINR(m.currentPricePerQtl)}</td>
        <td class="py-3 px-3">${escapeHtml(m.trend)}</td>
        <td class="py-3 px-3">${m.distanceKm} km</td>
        <td class="py-3 px-3">${formatINR(m.grossRevenue)}</td>
        <td class="py-3 px-3">${formatINR(m.transportationCost + m.applicableCharges)}</td>
        <td class="py-3 pl-3 text-right font-extrabold text-[#116c4a]">${formatINR(m.estimatedNetReturn)}</td>
      </tr>
    `
    )
    .join('');
}

function renderBuyersView(buyersRes, fairPrice, farmerMin) {
  const grid = document.getElementById('buyers-grid');
  const startBtn = document.getElementById('btn-start-multi-negotiation');
  const emptyEl = document.getElementById('buyers-empty');
  const chartCard = document.getElementById('buyer-chart-card');

  const buyers = buyersRes.buyers || [];
  if (buyers.length === 0) {
    emptyEl.classList.remove('hidden');
    grid.innerHTML = '';
    startBtn.classList.add('hidden');
    chartCard.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  startBtn.classList.remove('hidden');
  chartCard.classList.remove('hidden');

  grid.innerHTML = buyers
    .map(
      (b) => `
      <div class="bg-white rounded-2xl p-5 border border-[#c0c9bf]/40 card-shadow space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${b.isDemo ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-[#012d1d]'}">
              ${b.isDemo ? 'Demo Buyer' : 'Verified Buyer'} • ${escapeHtml(b.category)}
            </span>
            <h4 class="font-extrabold text-[#012d1d] mt-1">${escapeHtml(b.businessName)}</h4>
            <p class="text-[11px] text-[#414942]">${escapeHtml(b.location)} (${b.distanceKm} km)</p>
          </div>
          <div class="text-right">
            <span class="text-xs font-extrabold text-[#116c4a]">${b.matchScore}% Match</span>
            <p class="text-[11px] text-[#414942]">★ ${b.rating}</p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs bg-[#f3f4f0] p-3 rounded-xl">
          <div><span class="text-[#414942]">Initial Offer</span><p class="font-extrabold text-[#012d1d]">${formatINR(b.initialOfferedPricePerQtl)}/qtl</p></div>
          <div><span class="text-[#414942]">vs Fair Price</span><p class="font-bold ${b.priceDiffFromFair >= 0 ? 'text-[#116c4a]' : 'text-[#ba1a1a]'}">${b.priceDiffFromFair >= 0 ? '+' : ''}${formatINR(b.priceDiffFromFair)}</p></div>
          <div><span class="text-[#414942]">Payment</span><p class="font-semibold">${escapeHtml(b.paymentTerms)}</p></div>
          <div><span class="text-[#414942]">Transport</span><p class="font-semibold">${b.transportationAvailable ? 'Buyer Included' : `Est. ${formatINR(b.estimatedTransportCost)}`}</p></div>
        </div>
      </div>
    `
    )
    .join('');

  renderBuyerComparisonChart(
    document.getElementById('buyerComparisonChart'),
    buyers,
    fairPrice,
    farmerMin
  );
}

async function handleStartNegotiation() {
  if (!state.currentCrop || state.currentMatchedBuyers.length === 0) {
    showAlert('Submit crop details and match buyers first.', 'error');
    return;
  }

  try {
    const res = await negotiatorApi.startNegotiation({
      cropId: state.currentCrop._id,
      buyerIds: state.currentMatchedBuyers.map((b) => b.buyerId),
      selectedMandi:
        state.currentMandiResult?.bestMandi?.mandiName ||
        state.currentCrop.preferredMandi ||
        state.currentCrop.district,
      predictedFairPrice: state.currentPrediction?.predicted_modal_price || state.currentCrop.expectedPricePerQtl,
      marketTrend: state.currentPrediction?.market_trend || 'Stable',
      predictionId: state.currentPrediction?.predictionId,
      mode: state.mode,
      strategy: state.strategy,
      maxRounds: state.maxRounds,
    });

    state.currentNegotiation = res.negotiation;
    state.currentOffers = res.offers || [];
    state.currentDeal = null;
    document.getElementById('deal-receipt-card').classList.add('hidden');

    renderNegotiationRoom();
    switchView('live-negotiation');
    showAlert('Multi-buyer negotiation started!', 'success');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function handleNextRound(liveBuyerOffers = []) {
  if (!state.currentNegotiation) return;
  try {
    const res = await negotiatorApi.counterNegotiation(state.currentNegotiation._id, {
      liveBuyerOffers,
    });
    state.currentNegotiation = res.negotiation;
    state.currentOffers = res.offers || [];
    renderNegotiationRoom();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function handleStopNegotiation() {
  if (!state.currentNegotiation) return;
  try {
    const updated = await negotiatorApi.stopNegotiation(
      state.currentNegotiation._id,
      'Farmer stopped negotiation manually'
    );
    state.currentNegotiation = updated;
    const full = await negotiatorApi.getNegotiation(updated._id);
    state.currentOffers = full.offers || [];
    renderNegotiationRoom();
    showAlert('Negotiation stopped by farmer.', 'info');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function renderNegotiationRoom() {
  const neg = state.currentNegotiation;
  if (!neg) return;

  document.getElementById('neg-empty').classList.add('hidden');
  document.getElementById('neg-active-panel').classList.remove('hidden');

  document.getElementById('neg-code-badge').textContent = neg.negotiationCode;
  document.getElementById('neg-mode-badge').textContent = 'Live Real-Time';
  document.getElementById('neg-mode-badge').className = 'px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#012d1d] text-[11px] font-bold';
  document.getElementById('neg-status-badge').textContent = neg.status.replace('_', ' ');
  document.getElementById('neg-crop-title').textContent = `${neg.commodity} (${neg.variety}) — ${formatWeight(neg.quantityQtl, neg.commodity)} @ ${neg.selectedMandi}`;
  document.getElementById('neg-min-price').textContent = formatUnitPrice(neg.farmerMinPrice, neg.commodity);
  document.getElementById('neg-exp-price').textContent = formatUnitPrice(neg.farmerExpectedPrice, neg.commodity);
  document.getElementById('neg-fair-price').textContent = formatUnitPrice(neg.predictedFairPrice, neg.commodity);
  document.getElementById('neg-round-text').textContent = `${neg.currentRound} / ${neg.maxRounds}`;

  const bargainBox = document.getElementById('farmer-bargain-box');
  if (bargainBox) {
    const isClosed = ['Stopped', 'Accepted', 'Rejected', 'Completed'].includes(neg.status);
    bargainBox.classList.toggle('hidden', isClosed);
  }

  const adaptive = neg.lastActionRecommendation;
  const adaptiveBanner = document.getElementById('adaptive-decision-banner');
  if (adaptiveBanner && adaptive) {
    adaptiveBanner.classList.remove('hidden');
    document.getElementById('adaptive-action-badge').textContent = adaptive.recommendedAction || 'COUNTER';
    document.getElementById('adaptive-reasoning').textContent = adaptive.reasoning || '';
    document.getElementById('adaptive-learning-source').textContent = adaptive.learningSource || 'RULE_FALLBACK';
  }

  const pGrid = document.getElementById('neg-participants-grid');
  pGrid.innerHTML = (neg.participants || [])
    .map((p) => {
      const hasQuoted = Number(p.currentOfferPerQtl) > 0;
      const isBest = hasQuoted && String(p.buyerId) === String(neg.bestOfferBuyerId);
      const belowMin = hasQuoted && p.currentOfferPerQtl < neg.farmerMinPrice;
      return `
        <div class="rounded-2xl p-4 border ${isBest ? 'border-[#116c4a] bg-emerald-50/50' : 'border-[#c0c9bf]/40 bg-white'} space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-[#012d1d]">${escapeHtml(p.buyerName)}</span>
            ${isBest ? '<span class="px-2 py-0.5 rounded-full bg-[#116c4a] text-white text-[10px] font-bold">Leading</span>' : ''}
          </div>
          <div class="flex items-baseline justify-between text-xs">
            <span class="text-[#414942]">Current Offer:</span>
            <span class="text-base font-extrabold ${!hasQuoted ? 'text-amber-700 text-xs' : belowMin ? 'text-[#ba1a1a]' : 'text-[#116c4a]'}">${hasQuoted ? `${formatINR(p.currentOfferPerQtl)}/qtl` : 'Awaiting Buyer Quote'}</span>
          </div>
          <div class="flex items-baseline justify-between text-[11px] text-[#414942]">
            <span>AI Counter Ask:</span>
            <span class="font-bold">${formatINR(p.latestCounterPerQtl)}/qtl</span>
          </div>
          <div class="text-[10px] font-bold ${belowMin ? 'text-[#ba1a1a]' : 'text-[#414942]'}">
            Status: ${escapeHtml(p.status)} ${belowMin ? '(Below Farmer Min)' : ''}
          </div>
        </div>
      `;
    })
    .join('');

  const targetSelect = document.getElementById('farmer-target-buyer-select');
  const threadFilter = document.getElementById('farmer-thread-filter');
  const prevTarget = targetSelect?.value;
  const prevFilter = threadFilter?.value || 'all';
  if (targetSelect) {
    targetSelect.innerHTML = (neg.participants || [])
      .map((p) => `<option value="${p.buyerId}">${escapeHtml(p.buyerName)}</option>`)
      .join('');
    if (prevTarget) targetSelect.value = prevTarget;
  }
  if (threadFilter) {
    threadFilter.innerHTML =
      '<option value="all">All Buyers</option>' +
      (neg.participants || [])
        .map((p) => `<option value="${p.buyerId}">${escapeHtml(p.buyerName)}</option>`)
        .join('');
    threadFilter.value = prevFilter;
  }

  const activeFilter = threadFilter?.value || 'all';
  const filteredOffers =
    activeFilter === 'all'
      ? state.currentOffers || []
      : (state.currentOffers || []).filter((o) => String(o.buyerId) === String(activeFilter));

  const feed = document.getElementById('neg-offers-feed');
  feed.innerHTML = filteredOffers
    .slice()
    .reverse()
    .map((o) => {
      const bubbleClass = o.belowFarmerMin && o.status === 'Blocked_Below_Min'
        ? 'chat-bubble-guard'
        : o.actor === 'AI_NEGOTIATOR'
          ? 'chat-bubble-ai'
          : 'chat-bubble-buyer';
      return `
        <div class="${bubbleClass} p-3.5 text-xs space-y-1">
          <div class="flex items-center justify-between font-bold text-[#012d1d]">
            <span>Round ${o.round} • ${escapeHtml(o.buyerName)} (${escapeHtml(o.actor)})</span>
            <span class="text-[10px] uppercase opacity-75">${escapeHtml(o.responseOrigin)}</span>
          </div>
          <p class="text-[#1a1c19]">${escapeHtml(o.message)}</p>
        </div>
      `;
    })
    .join('');
}

async function renderBestDealView() {
  if (!state.currentNegotiation) return;
  try {
    const rec = await negotiatorApi.getRecommendation(state.currentNegotiation._id);
    state.currentRecommendations = rec;
    if (!rec.recommended) return;

    document.getElementById('deal-empty').classList.add('hidden');
    document.getElementById('deal-content').classList.remove('hidden');

    const r = rec.recommended;
    document.getElementById('deal-buyer-name').textContent = `${r.buyerName} (${r.category})`;
    document.getElementById('deal-reason').textContent = r.recommendationReason;
    document.getElementById('deal-net-rev').textContent = formatINR(r.netRevenue);
    document.getElementById('deal-price-qtl').textContent = `${formatINR(r.finalOfferPerQtl)} / qtl × ${r.quantityQtl} qtl`;
    document.getElementById('deal-gross').textContent = formatINR(r.grossRevenue);
    document.getElementById('deal-transport').textContent = formatINR(r.transportationCost);
    document.getElementById('deal-charges').textContent = formatINR(r.mandiCharges);
    document.getElementById('deal-fair-diff').textContent = `${r.diffFromFairPrice >= 0 ? '+' : ''}${formatINR(r.diffFromFairPrice)}/qtl`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function handleAcceptDeal() {
  if (!state.currentNegotiation || !state.currentRecommendations?.recommended) return;
  try {
    const deal = await negotiatorApi.acceptDeal(state.currentNegotiation._id, {
      buyerId: state.currentRecommendations.recommended.buyerId,
    });
    state.currentDeal = deal;
    state.currentNegotiation.status = 'Accepted';
    if (state.currentCrop && String(state.currentCrop._id) === String(deal.cropId)) {
      state.currentCrop.status = 'Sold';
      state.currentCrop.soldDeal = deal;
      upsertCachedMandiCrop(state.currentCrop);
    } else if (deal.cropId) {
      markCachedMandiCropSold(deal.cropId, deal);
    }
    upsertCachedMandiDeal(deal);
    renderDealReceipt(deal);
    showAlert(`Deal ${deal.dealCode} accepted and saved!`, 'success');
    refreshDashboardStats();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function handleRejectDeal() {
  if (!state.currentNegotiation) return;
  try {
    await negotiatorApi.rejectDeal(state.currentNegotiation._id, 'Farmer rejected final offer');
    state.currentNegotiation.status = 'Rejected';
    showAlert('Offer rejected. No deal was created.', 'info');
    switchView('history');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function renderDealReceipt(deal) {
  const card = document.getElementById('deal-receipt-card');
  card.classList.remove('hidden');
  document.getElementById('receipt-deal-code').textContent = deal.dealCode;
  document.getElementById('receipt-body').innerHTML = `
    <div><strong>Buyer:</strong> ${escapeHtml(deal.buyerSnapshot?.businessName)} (${escapeHtml(deal.buyerSnapshot?.verificationStatus)})</div>
    <div><strong>Crop:</strong> ${escapeHtml(deal.cropSnapshot?.commodity)} (${escapeHtml(deal.cropSnapshot?.variety)}) — ${deal.cropSnapshot?.quantityQtl} qtl</div>
    <div><strong>Agreed Price:</strong> ${formatINR(deal.agreedPricePerQtl)}/qtl</div>
    <div><strong>Gross Revenue:</strong> ${formatINR(deal.grossRevenue)}</div>
    <div><strong>Transport & Mandi Fees:</strong> ${formatINR((deal.transportationCost || 0) + (deal.mandiCharges || 0))}</div>
    <div><strong>Estimated Net Revenue:</strong> <strong class="text-[#116c4a]">${formatINR(deal.netRevenue)}</strong></div>
    <div><strong>Transport Status:</strong> ${escapeHtml(deal.transportBookingStatus)}</div>
    <div><strong>Payment Status:</strong> ${escapeHtml(deal.paymentStatus)}</div>
  `;
}

function generateBuyerSignatureDataUrl(buyerName, dealCode) {
  const canvas = document.createElement('canvas');
  canvas.width = 460;
  canvas.height = 150;
  const ctx = canvas.getContext('2d');

  // Transparent background
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle official buyer seal on the left
  ctx.save();
  ctx.strokeStyle = 'rgba(17, 108, 74, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(68, 75, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(68, 75, 37, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(17, 108, 74, 0.78)';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VERIFIED BUYER', 68, 66);
  ctx.font = 'bold 8px monospace';
  ctx.fillText('E-SIGNED', 68, 79);
  ctx.font = '7px sans-serif';
  ctx.fillText('AGRI MANDI AI', 68, 91);
  ctx.restore();

  // Handwritten cursive signature of buyer in deep fountain-pen ink
  const displayName = (buyerName || 'Authorized Buyer').trim();
  const sigText = displayName.length > 24 ? displayName.slice(0, 24) : displayName;
  ctx.save();
  ctx.translate(135, 84);
  ctx.rotate(-0.045);
  ctx.fillStyle = '#153263';
  ctx.font = 'italic 36px "Brush Script MT", "Segoe Script", "Apple Chancery", Georgia, cursive';
  ctx.fillText(sigText, 0, 0);

  // Organic pen underline flourish
  const textWidth = Math.min(280, Math.max(130, ctx.measureText(sigText).width));
  ctx.strokeStyle = '#153263';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 14);
  ctx.bezierCurveTo(textWidth * 0.35, 6, textWidth * 0.68, 22, textWidth + 10, 9);
  ctx.stroke();
  ctx.restore();

  // Digital signature metadata micro-line
  ctx.fillStyle = '#4b5563';
  ctx.font = '10px monospace';
  ctx.fillText(`Digitally Signed • ${dealCode || 'DEAL'}`, 135, 134);

  return canvas.toDataURL('image/png');
}

function downloadReceipt(dealOverride = null) {
  const d = (dealOverride && dealOverride.dealCode) ? dealOverride : state.currentDeal;
  if (!d) return;
  const mainCtx = getMainAppFarmerContext();
  const farmerName = mainCtx.profile?.name || 'Registered Farmer';
  const farmerPhone = mainCtx.profile?.mobile || 'N/A';
  const farmerLoc = mainCtx.profile?.area || `${d.cropSnapshot?.district || ''}, ${d.cropSnapshot?.state || ''}`.replace(/^,\s*|,\s*$/g, '') || 'India';

  const buyerName = d.buyerSnapshot?.businessName || 'Verified Mandi Buyer';
  const buyerCategory = d.buyerSnapshot?.category || 'Authorized APMC Buyer';
  const buyerLocation = [d.buyerSnapshot?.location, d.buyerSnapshot?.state].filter(Boolean).join(', ') || 'APMC Market Yard';
  const acceptedStr = new Date(d.acceptedAt || d.createdAt || Date.now()).toLocaleString('en-IN');
  const sigDataUrl = generateBuyerSignatureDataUrl(buyerName, d.dealCode);

  const fmtRs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;

  if (window.jspdf && window.jspdf.jsPDF) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 42;
    let y = 42;

    // Top Official Buyer Header Banner
    doc.setFillColor(1, 45, 29);
    doc.roundedRect(margin, y, pageW - margin * 2, 78, 8, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(buyerName.toUpperCase(), margin + 18, y + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(161, 244, 200);
    doc.text(`${buyerCategory}  •  ${buyerLocation}`, margin + 18, y + 45);
    doc.setTextColor(225, 235, 228);
    doc.text('OFFICIAL CROP PURCHASE & PAYMENT RECEIPT', margin + 18, y + 62);

    // Right side Receipt ID & Date
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(d.dealCode || 'DEAL-RECEIPT', pageW - margin - 18, y + 28, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Date: ${acceptedStr}`, pageW - margin - 18, y + 45, { align: 'right' });
    doc.text(`Channel: ${(d.mode || 'live').toUpperCase()} APMC`, pageW - margin - 18, y + 60, { align: 'right' });

    y += 98;

    // Parties Box (Buyer & Farmer)
    const colW = (pageW - margin * 2 - 14) / 2;
    doc.setDrawColor(205, 215, 208);
    doc.setFillColor(248, 250, 247);
    doc.roundedRect(margin, y, colW, 86, 6, 6, 'FD');
    doc.roundedRect(margin + colW + 14, y, colW, 86, 6, 6, 'FD');

    doc.setTextColor(17, 108, 74);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('OFFICIAL BUYER DETAILS', margin + 12, y + 18);
    doc.text('FARMER / SELLER DETAILS', margin + colW + 26, y + 18);

    doc.setTextColor(26, 28, 25);
    doc.setFontSize(10);
    doc.text(buyerName, margin + 12, y + 36);
    doc.text(farmerName, margin + colW + 26, y + 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(65, 73, 66);
    doc.text(`Type: ${buyerCategory}`, margin + 12, y + 51);
    doc.text(`Location: ${buyerLocation}`, margin + 12, y + 65);
    doc.text('Status: Verified Registered Buyer', margin + 12, y + 78);

    doc.text(`Phone: ${farmerPhone}`, margin + colW + 26, y + 51);
    doc.text(`Location: ${farmerLoc}`, margin + colW + 26, y + 65);
    doc.text(`Listing ID: ${d.cropSnapshot?.commodity || 'Crop'} Lot`, margin + colW + 26, y + 78);

    y += 106;

    // Crop & Pricing Breakdown Header
    doc.setFillColor(235, 243, 237);
    doc.roundedRect(margin, y, pageW - margin * 2, 26, 4, 4, 'F');
    doc.setTextColor(1, 45, 29);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('TRANSACTION & CROP DETAILS', margin + 12, y + 17);
    doc.text('AMOUNT / VALUE', pageW - margin - 12, y + 17, { align: 'right' });

    y += 34;

    const rows = [
      ['Crop & Variety', `${d.cropSnapshot?.commodity || '-'} (${d.cropSnapshot?.variety || 'Standard'})`],
      ['Quality Grade', d.cropSnapshot?.grade || 'Grade A'],
      ['Quantity Purchased', `${d.cropSnapshot?.quantityQtl || 0} Quintals`],
      ['Agreed Rate', `${fmtRs(d.agreedPricePerQtl)} / quintal`],
      ['Gross Revenue', fmtRs(d.grossRevenue)],
      ['Less: Transportation Cost', `- ${fmtRs(d.transportationCost || 0)}`],
      ['Less: APMC Mandi Charges', `- ${fmtRs(d.mandiCharges || 0)}`],
    ];

    doc.setFontSize(9.5);
    rows.forEach(([label, val]) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(65, 73, 66);
      doc.text(label, margin + 12, y + 12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(26, 28, 25);
      doc.text(String(val), pageW - margin - 12, y + 12, { align: 'right' });
      doc.setDrawColor(230, 235, 231);
      doc.line(margin, y + 20, pageW - margin, y + 20);
      y += 24;
    });

    // Net Payable Highlight Box
    y += 4;
    doc.setFillColor(17, 108, 74);
    doc.roundedRect(margin, y, pageW - margin * 2, 34, 6, 6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('NET PAYABLE TO FARMER', margin + 14, y + 21);
    doc.setFontSize(13);
    doc.text(fmtRs(d.netRevenue), pageW - margin - 14, y + 22, { align: 'right' });

    y += 52;

    // Payment & Transport Information Box
    doc.setDrawColor(205, 215, 208);
    doc.setFillColor(248, 250, 247);
    doc.roundedRect(margin, y, pageW - margin * 2, 82, 6, 6, 'FD');
    doc.setTextColor(17, 108, 74);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('PAYMENT & LOGISTICS INFORMATION', margin + 12, y + 18);

    doc.setTextColor(26, 28, 25);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Payment Status: ${d.paymentStatus || 'Payment_Pending'}`, margin + 12, y + 36);
    doc.text(`Payment Method: ${d.paymentMethod || 'Escrow / Bank Transfer'}`, margin + 12, y + 51);
    doc.text(`Payment Reference: ${d.paymentReference || 'Pending Settlement'}`, margin + 12, y + 66);

    doc.text(`Transport Status: ${d.transportBookingStatus || 'Pickup_Scheduled'}`, pageW / 2 + 10, y + 36);
    doc.text(`Pickup Date: ${d.pickupDate ? new Date(d.pickupDate).toLocaleDateString('en-IN') : 'To be scheduled'}`, pageW / 2 + 10, y + 51);
    doc.text(`Buyer Credit Terms: ${d.buyerSnapshot?.paymentTerms || '7-Day / Escrow'}`, pageW / 2 + 10, y + 66);

    y += 106;

    // Digital Handwritten Signature Section
    doc.setDrawColor(205, 215, 208);
    doc.line(margin, y, pageW - margin, y);
    y += 16;

    doc.setTextColor(65, 73, 66);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('BUYER DIGITAL HANDWRITTEN SIGNATURE & SEAL', pageW - margin - 230, y + 10);

    // Embed canvas signature PNG
    doc.addImage(sigDataUrl, 'PNG', pageW - margin - 240, y + 14, 230, 75);

    doc.setDrawColor(120, 130, 125);
    doc.line(pageW - margin - 230, y + 94, pageW - margin, y + 94);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(1, 45, 29);
    doc.text(`Authorized Signatory — ${buyerName}`, pageW - margin - 230, y + 107);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 110, 105);
    doc.text(`Digitally verified on ${acceptedStr}`, pageW - margin - 230, y + 119);

    // Farmer acknowledgement on left
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(1, 45, 29);
    doc.text('SELLER / FARMER ACKNOWLEDGEMENT', margin, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(65, 73, 66);
    doc.text(`Farmer: ${farmerName}`, margin, y + 32);
    doc.text(`Phone: ${farmerPhone}`, margin, y + 46);
    doc.text('Confirmed via AgriMitra 360 OTP Auth', margin, y + 60);

    // Footer
    doc.setFontSize(8);
    doc.setTextColor(130, 140, 135);
    doc.text(
      'AgriMitra 360° • Agri Mandi AI Negotiator — Official Digitally Signed Transaction Receipt',
      pageW / 2,
      doc.internal.pageSize.getHeight() - 28,
      { align: 'center' }
    );

    doc.save(`${d.dealCode || 'Mandi-Deal'}-Official-Receipt.pdf`);
    showAlert(`Official PDF receipt downloaded: ${d.dealCode}-Official-Receipt.pdf`, 'success');
    return;
  }

  // Fallback printable receipt window if jsPDF CDN is unavailable
  const w = window.open('', '_blank', 'width=820,height=900');
  if (w) {
    w.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(d.dealCode)} Receipt</title></head><body style="font-family:Arial,sans-serif;padding:32px;color:#1a1c19;"><div style="background:#012d1d;color:#fff;padding:20px;border-radius:10px;"><h2>${escapeHtml(buyerName.toUpperCase())}</h2><p>Official Purchase & Payment Receipt • ${escapeHtml(d.dealCode)}</p></div><p><strong>Farmer:</strong> ${escapeHtml(farmerName)} (${escapeHtml(farmerPhone)})</p><p><strong>Crop:</strong> ${escapeHtml(d.cropSnapshot?.commodity)} (${escapeHtml(d.cropSnapshot?.quantityQtl)} qtl)</p><p><strong>Net Payable:</strong> ${escapeHtml(fmtRs(d.netRevenue))}</p><p><strong>Payment Status:</strong> ${escapeHtml(d.paymentStatus)}</p><div style="margin-top:32px;text-align:right;"><img src="${sigDataUrl}" style="height:80px;"/><div style="border-top:1px solid #666;display:inline-block;padding-top:6px;">Authorized Signatory — ${escapeHtml(buyerName)}</div></div><script>window.print();</script></body></html>`);
    w.document.close();
  }
}

const MANDI_CROPS_CACHE_KEY = 'agrimitra_mandi_crops_cache';
const MANDI_DEALS_CACHE_KEY = 'agrimitra_mandi_deals_cache';
const MANDI_NEGS_CACHE_KEY = 'agrimitra_mandi_negs_cache';

function readMandiCache(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMandiCache(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify((list || []).slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

function mergeById(primary = [], fallback = []) {
  const map = new Map();
  (fallback || []).forEach((item) => {
    if (item && item._id) map.set(String(item._id), item);
  });
  (primary || []).forEach((item) => {
    if (item && item._id) map.set(String(item._id), item);
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt || b.acceptedAt || 0) - new Date(a.createdAt || a.acceptedAt || 0)
  );
}

function upsertCachedMandiCrop(crop) {
  if (!crop || !crop._id) return;
  const existing = readMandiCache(MANDI_CROPS_CACHE_KEY);
  writeMandiCache(MANDI_CROPS_CACHE_KEY, mergeById([crop], existing));
}

function markCachedMandiCropSold(cropId, deal) {
  const existing = readMandiCache(MANDI_CROPS_CACHE_KEY);
  const updated = existing.map((c) =>
    String(c._id) === String(cropId) ? { ...c, status: 'Sold', soldDeal: deal || c.soldDeal } : c
  );
  writeMandiCache(MANDI_CROPS_CACHE_KEY, updated);
}

function upsertCachedMandiDeal(deal) {
  if (!deal || !deal._id) return;
  const existing = readMandiCache(MANDI_DEALS_CACHE_KEY);
  writeMandiCache(MANDI_DEALS_CACHE_KEY, mergeById([deal], existing));
}

function formatCropQtyAndRate(cropName, qtyQtl, pricePerQtl) {
  const useKg = isKgCrop(cropName);
  const qtyText = useKg ? `${Math.round((Number(qtyQtl) || 0) * 100)} kg` : `${Number(qtyQtl) || 0} qtl`;
  const rateVal = useKg ? Math.round((Number(pricePerQtl) || 0) / 100) : Math.round(Number(pricePerQtl) || 0);
  const rateUnit = useKg ? '/kg' : '/qtl';
  return { qtyText, rateText: `${formatINR(rateVal)}${rateUnit}` };
}

async function loadHistory(archived = false) {
  state.historyArchived = archived;
  const activeBtn = document.getElementById('btn-history-active');
  const archBtn = document.getElementById('btn-history-archived');
  if (activeBtn && archBtn) {
    activeBtn.className = !archived
      ? 'px-3 py-1.5 rounded-xl bg-[#012d1d] text-white text-xs font-bold'
      : 'px-3 py-1.5 rounded-xl bg-[#f3f4f0] text-[#012d1d] text-xs font-bold';
    archBtn.className = archived
      ? 'px-3 py-1.5 rounded-xl bg-[#012d1d] text-white text-xs font-bold'
      : 'px-3 py-1.5 rounded-xl bg-[#f3f4f0] text-[#012d1d] text-xs font-bold';
  }

  const container = document.getElementById('history-list');
  if (!container) return;
  try {
    const [dealsRes, negsRes, cropsRes] = await Promise.allSettled([
      archived ? Promise.resolve([]) : negotiatorApi.listDeals(),
      negotiatorApi.listNegotiations(archived),
      archived ? Promise.resolve([]) : negotiatorApi.listCrops(),
    ]);

    const liveDeals = dealsRes.status === 'fulfilled'
      ? (Array.isArray(dealsRes.value) ? dealsRes.value : (dealsRes.value?.items || []))
      : null;
    const liveNegs = negsRes.status === 'fulfilled'
      ? (Array.isArray(negsRes.value) ? negsRes.value : (negsRes.value?.items || []))
      : null;
    const liveCrops = cropsRes.status === 'fulfilled'
      ? (Array.isArray(cropsRes.value) ? cropsRes.value : (cropsRes.value?.items || []))
      : null;

    if (liveDeals && !archived) writeMandiCache(MANDI_DEALS_CACHE_KEY, mergeById(liveDeals, readMandiCache(MANDI_DEALS_CACHE_KEY)));
    if (liveNegs && !archived) writeMandiCache(MANDI_NEGS_CACHE_KEY, mergeById(liveNegs, readMandiCache(MANDI_NEGS_CACHE_KEY)));
    if (liveCrops && !archived) writeMandiCache(MANDI_CROPS_CACHE_KEY, mergeById(liveCrops, readMandiCache(MANDI_CROPS_CACHE_KEY)));

    const deals = archived ? [] : mergeById(liveDeals || [], readMandiCache(MANDI_DEALS_CACHE_KEY));
    const negs = archived ? (liveNegs || []) : mergeById(liveNegs || [], readMandiCache(MANDI_NEGS_CACHE_KEY));
    const allCrops = archived ? [] : mergeById(liveCrops || [], readMandiCache(MANDI_CROPS_CACHE_KEY));
    const openCrops = allCrops.filter((c) => ['Analyzed', 'Negotiating'].includes(c.status));

    if (deals.length === 0 && negs.length === 0 && openCrops.length === 0) {
      container.innerHTML = `<p class="text-xs text-[#414942]">No ${archived ? 'archived' : 'active'} negotiations, open listings, or confirmed deals yet.</p>`;
      return;
    }

    let html = '';

    if (deals.length > 0 && !archived) {
      html += `
        <div class="space-y-3 mb-5">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-[#116c4a]">Sold Crops &amp; Confirmed Deals (${deals.length})</h4>
          ${deals
            .map(
              (d) => {
                const fmt = formatCropQtyAndRate(d.cropSnapshot?.commodity, d.cropSnapshot?.quantityQtl, d.agreedPricePerQtl);
                return `
              <div class="p-4 rounded-2xl bg-white border border-[#116c4a]/25 shadow-xs space-y-3 text-xs">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-extrabold text-sm text-[#012d1d]">${escapeHtml(d.dealCode)}</span>
                      <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Sold</span>
                      <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        d.paymentStatus === 'Payment_Completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }">${escapeHtml(d.paymentStatus || 'Payment_Pending')}</span>
                      <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#f3f4f0] text-[#012d1d]">${escapeHtml(d.transportBookingStatus || 'Pickup_Scheduled')}</span>
                    </div>
                    <p class="text-[#414942] mt-1">
                      Buyer: <strong class="text-[#012d1d]">${escapeHtml(d.buyerSnapshot?.businessName || 'Verified Buyer')}</strong>
                      (${escapeHtml([d.buyerSnapshot?.location, d.buyerSnapshot?.state].filter(Boolean).join(', ') || 'APMC')})
                    </p>
                  </div>
                  <button data-deal-receipt-id="${d._id}" class="btn-history-download-receipt px-3.5 py-2 rounded-xl bg-[#012d1d] hover:bg-[#1b4332] text-white font-bold flex items-center gap-1.5 transition">
                    <span class="material-symbols-outlined text-[15px]">download</span>
                    <span>Download PDF Receipt</span>
                  </button>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#f9faf6] p-3 rounded-xl border border-[#c0c9bf]/30">
                  <div>
                    <span class="text-[10px] text-[#414942] block">Crop &amp; Qty</span>
                    <strong class="text-[#012d1d]">${escapeHtml(d.cropSnapshot?.commodity || '-')} • ${fmt.qtyText}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] text-[#414942] block">Agreed Rate</span>
                    <strong class="text-[#012d1d]">${fmt.rateText}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] text-[#414942] block">Net Revenue</span>
                    <strong class="text-[#116c4a]">${formatINR(d.netRevenue)}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] text-[#414942] block">Payment Info</span>
                    <strong class="text-[#012d1d]">${escapeHtml(d.paymentMethod || 'Escrow / Bank')} ${d.paymentReference ? `(${escapeHtml(d.paymentReference)})` : ''}</strong>
                  </div>
                </div>
              </div>
            `;
              }
            )
            .join('')}
        </div>
      `;
    }

    if (negs.length > 0) {
      html += `
        <div class="space-y-2.5 mb-5">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-[#414942]">Negotiation Sessions (${negs.length})</h4>
          ${negs
            .map(
              (n) => {
                const fmt = formatCropQtyAndRate(n.commodity, n.quantityQtl, n.bestOfferPerQtl);
                return `
              <div class="p-4 rounded-2xl bg-[#f3f4f0] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span class="font-extrabold text-[#012d1d]">${escapeHtml(n.negotiationCode)}</span>
                  <span class="ml-2 px-2 py-0.5 rounded-full bg-white text-[10px] font-bold">${escapeHtml(n.status)}</span>
                  <p class="text-[#414942] mt-1">${escapeHtml(n.commodity)} (${fmt.qtyText}) • Best Offer: <strong>${fmt.rateText}</strong></p>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-[#414942]">Round ${n.currentRound}/${n.maxRounds}</span>
                  ${['Initialized', 'In_Progress'].includes(n.status) ? `<button data-open-neg-id="${n._id}" class="btn-open-neg-history px-3 py-1 rounded-xl bg-[#012d1d] text-white font-bold">Open Room</button>` : ''}
                  <button data-arch-id="${n._id}" data-arch-val="${!archived}" class="btn-archive-history px-3 py-1 rounded-xl bg-white border border-[#c0c9bf] font-bold">
                    ${archived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>
            `;
              }
            )
            .join('')}
        </div>
      `;
    }

    if (openCrops.length > 0 && !archived) {
      html += `
        <div class="space-y-2.5">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-[#116c4a]">Open for Sale Listings (${openCrops.length})</h4>
          ${openCrops
            .map((c) => {
              const fmt = formatCropQtyAndRate(c.cropName, c.quantityQtl, c.expectedPricePerQtl);
              return `
              <div class="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span class="font-extrabold text-[#012d1d]">${escapeHtml(c.cropName)} (${escapeHtml(c.variety || 'Standard')})</span>
                  <span class="ml-2 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">Open for Sale</span>
                  <p class="text-[#414942] mt-1">${fmt.qtyText} • ${escapeHtml(c.district)}, ${escapeHtml(c.state)} • Expected: <strong>${fmt.rateText}</strong></p>
                </div>
                <button data-goto="crop-listings" class="btn-view-listing-from-history px-3 py-1.5 rounded-xl bg-[#012d1d] text-white font-bold">Manage Listing</button>
              </div>`;
            })
            .join('')}
        </div>
      `;
    }

    container.innerHTML = html;

    container.querySelectorAll('.btn-history-download-receipt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deal = deals.find((x) => String(x._id) === String(btn.dataset.dealReceiptId));
        if (deal) downloadReceipt(deal);
      });
    });

    container.querySelectorAll('.btn-open-neg-history').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const full = await negotiatorApi.getNegotiation(btn.dataset.openNegId);
          state.currentNegotiation = full.negotiation;
          state.currentOffers = full.offers || [];
          renderNegotiationRoom();
          switchView('negotiation-room');
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('.btn-view-listing-from-history').forEach((btn) => {
      btn.addEventListener('click', () => switchView('crop-listings'));
    });

    container.querySelectorAll('.btn-archive-history').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.archiveNegotiation(btn.dataset.archId, btn.dataset.archVal === 'true');
        await loadHistory(archived);
      });
    });
  } catch (err) {
    container.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

async function loadFarmerNotifications() {
  try {
    const res = await negotiatorApi.listNotifications({ role: 'farmer', includeArchived: false });
    const badge = document.getElementById('farmer-unread-badge');
    if (badge) {
      badge.textContent = res.unreadCount || 0;
      badge.classList.toggle('hidden', !res.unreadCount);
    }

    const listEl = document.getElementById('farmer-notifications-list');
    if (!listEl) return;
    if (!res.items || res.items.length === 0) {
      listEl.innerHTML = '<p class="text-xs text-[#414942]">No active notifications.</p>';
      return;
    }

    listEl.innerHTML = res.items
      .map(
        (n) => `
        <div class="p-4 rounded-2xl border ${n.isRead ? 'bg-[#f3f4f0] border-[#c0c9bf]/40' : 'bg-emerald-50 border-emerald-200'} flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="font-extrabold text-[#012d1d]">${escapeHtml(n.title)}</span>
              ${!n.isRead ? '<span class="px-2 py-0.5 rounded-full bg-[#116c4a] text-white text-[10px] font-bold">New</span>' : ''}
            </div>
            <p class="text-[#414942]">${escapeHtml(n.message)}</p>
          </div>
          <div class="flex items-center gap-2">
            ${n.negotiationId ? `<button data-open-neg="${n.negotiationId}" data-notif-id="${n._id}" class="btn-farmer-open-neg px-3 py-1.5 rounded-xl bg-[#012d1d] text-white font-bold">Open</button>` : ''}
            <button data-arch-notif="${n._id}" class="btn-farmer-arch-notif px-3 py-1.5 rounded-xl bg-white border border-[#c0c9bf] text-[#012d1d] font-bold">Archive</button>
          </div>
        </div>
      `
      )
      .join('');

    listEl.querySelectorAll('.btn-farmer-open-neg').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.markNotificationRead(btn.dataset.notifId);
        const full = await negotiatorApi.getNegotiation(btn.dataset.openNeg);
        state.currentNegotiation = full.negotiation;
        state.currentOffers = full.offers || [];
        renderNegotiationRoom();
        switchView('live-negotiation');
        await loadFarmerNotifications();
      });
    });

    listEl.querySelectorAll('.btn-farmer-arch-notif').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.archiveNotification(btn.dataset.archNotif);
        await loadFarmerNotifications();
      });
    });
  } catch {
    // Ignore polling errors
  }
}

async function handleBuyerRegister(e) {
  e.preventDefault();
  const errorEl = document.getElementById('buyer-register-error');
  errorEl.textContent = '';

  const requiredCrops = Array.from(
    document.querySelectorAll('input[name="buyerRequiredCrop"]:checked')
  ).map((cb) => cb.value);

  if (requiredCrops.length === 0) {
    errorEl.textContent = 'Please select at least one required crop.';
    return;
  }

  const rawOffer = document.getElementById('buyerInitialOffer').value.trim();
  const rawBudget = document.getElementById('buyerMaxBudget').value.trim();
  const initialOffer = rawOffer ? Number(rawOffer) : null;
  const maxBudget = rawBudget ? Number(rawBudget) : initialOffer;
  if (initialOffer !== null && maxBudget !== null && maxBudget < initialOffer) {
    errorEl.textContent = 'Maximum budget cannot be less than initial offered price.';
    return;
  }

  const payload = {
    username: document.getElementById('buyerUsername').value.trim(),
    password: document.getElementById('buyerPassword').value,
    email: document.getElementById('buyerEmail').value.trim(),
    mobile: document.getElementById('buyerMobile').value.trim(),
    businessName: document.getElementById('buyerBusinessName').value.trim(),
    category: document.getElementById('buyerCategory').value,
    state: document.getElementById('buyerState').value,
    district: document.getElementById('buyerDistrict').value.trim(),
    businessAddress: document.getElementById('buyerBusinessAddress').value.trim(),
    location: document.getElementById('buyerLocation').value.trim(),
    distanceKm: Number(document.getElementById('buyerDistanceKm').value || 30),
    minQuantityQtl: Number(document.getElementById('buyerMinQty').value || 5),
    maxPurchasingCapacityQtl: Number(document.getElementById('buyerMaxCapacity').value),
    initialOfferedPricePerQtl: initialOffer,
    maxBudgetPerQtl: maxBudget,
    paymentTerms: document.getElementById('buyerPaymentTerms').value,
    transportationAvailable: document.getElementById('buyerTransportAvailable').checked,
    requiredCrops,
  };

  const btn = document.getElementById('btn-register-buyer');
  btn.disabled = true;
  btn.innerHTML = '<span>Registering...</span>';

  try {
    const buyer = await negotiatorApi.registerBuyer(payload);
    showAlert(
      `Buyer "${buyer.businessName}" registered! Activating account automatically in ${buyer.activationDelaySeconds || 10}s...`,
      'success'
    );
    document.getElementById('buyer-register-form').reset();
    startBuyerActivationCountdown(buyer._id, buyer.activationDelaySeconds || 12);
    await loadRegisteredBuyers();
    await refreshDashboardStats();
  } catch (err) {
    errorEl.textContent = err.message;
    showAlert(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span class="material-symbols-outlined text-lg">person_add</span><span>Register Buyer Profile</span>';
  }
}

async function loadRegisteredBuyers() {
  const container = document.getElementById('registered-buyers-list');
  if (!container) return;
  try {
    const buyers = await negotiatorApi.listBuyers();
    if (buyers.length === 0) {
      container.innerHTML = '<p class="text-xs text-[#414942]">No buyers registered yet.</p>';
      return;
    }
    container.innerHTML = buyers
      .map(
        (b) => `
        <div class="p-4 rounded-2xl bg-[#f3f4f0] border border-[#c0c9bf]/40 text-xs space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-extrabold text-[#012d1d]">${escapeHtml(b.businessName)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${b.isDemo ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-[#012d1d]'}">
              ${escapeHtml(b.verificationStatus)}
            </span>
          </div>
          <p class="text-[#414942]">${escapeHtml(b.category)} • ${escapeHtml(b.location)}, ${escapeHtml(b.state)}</p>
          <p class="text-[#414942]">Crops: <strong>${escapeHtml((b.requiredCrops || []).join(', '))}</strong></p>
          <div class="flex items-center justify-between pt-1 text-[11px]">
            <span>Pricing: <strong>${b.initialOfferedPricePerQtl ? `${formatINR(b.initialOfferedPricePerQtl)}/qtl` : 'Quoted per crop'}</strong></span>
            <span>Max Cap: <strong>${b.maxPurchasingCapacityQtl} qtl</strong></span>
          </div>
        </div>
      `
      )
      .join('');
  } catch (err) {
    container.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

async function handleTargetedCounter() {
  if (!state.currentNegotiation) return;
  const targetBuyerId = document.getElementById('farmer-target-buyer-select')?.value;
  const customPriceRaw = document.getElementById('farmer-custom-counter-input')?.value;
  const customMessage = document.getElementById('farmer-custom-message-input')?.value?.trim() || '';
  if (!targetBuyerId) {
    showAlert('Select a buyer to send your live bargaining offer.', 'error');
    return;
  }
  const customPrice = Number(customPriceRaw);
  if (!customPriceRaw || !Number.isFinite(customPrice) || customPrice <= 0) {
    showAlert('Enter a valid live offer amount (₹/qtl).', 'error');
    return;
  }
  if (customPrice < state.currentNegotiation.farmerMinPrice) {
    showAlert(
      `Farmer Min Protection: Cannot send offer below your minimum acceptable price (₹${state.currentNegotiation.farmerMinPrice}/qtl).`,
      'error'
    );
    return;
  }
  try {
    const res = await negotiatorApi.counterNegotiation(state.currentNegotiation._id, {
      targetBuyerId,
      customCounterPrice: customPrice,
      customMessage,
    });
    state.currentNegotiation = res.negotiation;
    state.currentOffers = res.offers || [];
    document.getElementById('farmer-custom-counter-input').value = '';
    document.getElementById('farmer-custom-message-input').value = '';
    renderNegotiationRoom();
    showAlert(`Live offer ₹${customPrice}/qtl sent ONLY to selected buyer!`, 'success');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function handleCropImagesSelected(e) {
  const newFiles = Array.from(e.target.files || []);
  for (const f of newFiles) {
    if (state.selectedCropFiles.length < 5) {
      state.selectedCropFiles.push(f);
    }
  }
  e.target.value = '';
  renderCropImagePreviews();
}

function renderCropImagePreviews() {
  const container = document.getElementById('crop-images-preview');
  const countEl = document.getElementById('crop-img-count');
  if (countEl) countEl.textContent = state.selectedCropFiles.length;
  if (!container) return;

  container.innerHTML = state.selectedCropFiles
    .map((file, idx) => {
      const url = URL.createObjectURL(file);
      return `
        <div class="relative bg-white rounded-xl p-1.5 border border-[#c0c9bf] space-y-1">
          <img src="${url}" alt="Crop ${idx + 1}" class="w-full h-24 object-cover rounded-lg" />
          <div class="flex items-center justify-between text-[10px] px-1">
            <span class="truncate font-bold text-[#012d1d]">#${idx + 1}</span>
            <div class="flex gap-1">
              <label class="text-[#116c4a] font-bold cursor-pointer">
                Replace
                <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" data-replace-idx="${idx}" class="hidden crop-img-replace-input" />
              </label>
              <button type="button" data-remove-idx="${idx}" class="crop-img-remove-btn text-[#ba1a1a] font-bold">✕</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('.crop-img-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.removeIdx);
      state.selectedCropFiles.splice(idx, 1);
      renderCropImagePreviews();
    });
  });

  container.querySelectorAll('.crop-img-replace-input').forEach((inp) => {
    inp.addEventListener('change', (ev) => {
      const idx = Number(inp.dataset.replaceIdx);
      const file = ev.target.files?.[0];
      if (file) {
        state.selectedCropFiles[idx] = file;
        renderCropImagePreviews();
      }
    });
  });
}

function startBuyerActivationCountdown(buyerId, initialSeconds = 12) {
  const banner = document.getElementById('buyer-activation-banner');
  const titleEl = document.getElementById('buyer-activation-title');
  const countEl = document.getElementById('buyer-activation-countdown');
  const barEl = document.getElementById('buyer-activation-bar');
  const msgEl = document.getElementById('buyer-activation-msg');
  if (!banner) return;

  banner.classList.remove('hidden');
  titleEl.textContent = 'Activating Buyer Account in MongoDB...';
  msgEl.textContent = 'Your buyer account is being activated automatically. Please wait a few seconds.';

  const timer = setInterval(async () => {
    try {
      const st = await negotiatorApi.getBuyerActivationStatus(buyerId);
      if (st.accountStatus === 'ACTIVE') {
        clearInterval(timer);
        countEl.textContent = 'ACTIVE';
        barEl.style.width = '100%';
        titleEl.textContent = 'Buyer Account Activated!';
        msgEl.innerHTML = `Account <strong>@${escapeHtml(st.username)}</strong> is now ACTIVE. <a href="/buyer/login" class="underline font-bold">Login to Buyer Portal →</a>`;
        showAlert(`Buyer @${st.username} is now ACTIVE and ready for Buyer Portal login!`, 'success');
        await loadRegisteredBuyers();
      } else {
        const rem = st.remainingSeconds ?? 5;
        countEl.textContent = `${rem}s`;
        const pct = Math.min(95, Math.max(15, Math.round(((initialSeconds - rem) / Math.max(1, initialSeconds)) * 100)));
        barEl.style.width = `${pct}%`;
      }
    } catch {
      clearInterval(timer);
    }
  }, 1500);
}

async function loadFarmerCropListings() {
  const container = document.getElementById('farmer-crops-list');
  if (!container) return;
  try {
    let liveCrops = [];
    try {
      const res = await negotiatorApi.listCrops();
      liveCrops = Array.isArray(res) ? res : (res?.items || []);
    } catch {
      liveCrops = [];
    }
    const crops = mergeById(liveCrops, readMandiCache(MANDI_CROPS_CACHE_KEY));
    if (liveCrops.length > 0) {
      writeMandiCache(MANDI_CROPS_CACHE_KEY, crops);
    }

    if (crops.length === 0) {
      container.innerHTML = '<p class="text-xs text-[#414942]">No published crop listings yet. Submit a crop lot in "New Negotiation" to save it permanently here.</p>';
      return;
    }

    container.innerHTML = crops
      .map((c) => {
        const isSold = c.status === 'Sold';
        const isOpen = ['Analyzed', 'Negotiating'].includes(c.status);
        const expFmt = formatCropQtyAndRate(c.cropName, c.quantityQtl, c.expectedPricePerQtl);
        const minFmt = formatCropQtyAndRate(c.cropName, c.quantityQtl, c.minAcceptablePricePerQtl);
        const badgeCls = isSold
          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
          : isOpen
          ? 'bg-amber-100 text-amber-900 border border-amber-200'
          : 'bg-white text-[#012d1d]';
        const badgeLabel = isSold ? 'Sold' : isOpen ? `Open for Sale (${c.status})` : c.status;

        return `
        <div class="p-4 rounded-2xl ${isSold ? 'bg-white border border-emerald-300 shadow-xs' : 'bg-[#f3f4f0] border border-[#c0c9bf]/40'} text-xs space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-extrabold text-[#012d1d] text-sm">${escapeHtml(c.cropName)} (${escapeHtml(c.variety || 'Standard')})</span>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}">${escapeHtml(badgeLabel)}</span>
          </div>
          <p class="text-[#414942]">${expFmt.qtyText} • ${escapeHtml(c.grade)} • ${escapeHtml(c.district)}, ${escapeHtml(c.state)}</p>
          <p class="text-[#414942]">Expected: <strong>${expFmt.rateText}</strong> • Min: <strong>${minFmt.rateText}</strong> • GridFS Images: <strong>${(c.images || []).length}/5</strong></p>
          ${isSold && c.soldDeal ? `
            <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <span class="text-emerald-950 font-semibold">Sold to <strong>${escapeHtml(c.soldDeal.buyerSnapshot?.businessName || 'Verified Buyer')}</strong> • Net: <strong class="text-[#116c4a]">${formatINR(c.soldDeal.netRevenue)}</strong></span>
              <button data-crop-receipt-id="${c._id}" class="btn-crop-download-receipt px-3 py-1 rounded-xl bg-[#012d1d] text-white font-bold">Download Receipt</button>
            </div>
          ` : ''}
          <div class="flex flex-wrap justify-end gap-2 pt-1">
            ${isSold
              ? `<button type="button" disabled aria-disabled="true" class="px-3 py-1 rounded-xl bg-gray-200 text-gray-500 border border-gray-300 font-bold cursor-not-allowed opacity-75">Negotiate / Match Buyers (Deal Closed)</button>`
              : isOpen
              ? `<button data-negotiate-crop="${c._id}" class="btn-negotiate-crop px-3 py-1 rounded-xl bg-[#116c4a] hover:bg-[#012d1d] text-white font-bold transition">${c.activeNegotiationId || c.status === 'Negotiating' ? 'Open Live Negotiation' : 'Negotiate / Match Buyers'}</button>`
              : ''}
            <button data-del-crop="${c._id}" class="btn-del-crop px-3 py-1 rounded-xl bg-red-50 text-[#ba1a1a] border border-red-200 font-bold">Delete Listing &amp; GridFS Images</button>
          </div>
        </div>
      `;
      })
      .join('');

    container.querySelectorAll('.btn-crop-download-receipt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = crops.find((x) => String(x._id) === String(btn.dataset.cropReceiptId));
        if (c && c.soldDeal) downloadReceipt(c.soldDeal);
      });
    });

    container.querySelectorAll('.btn-negotiate-crop').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const c = crops.find((x) => String(x._id) === String(btn.dataset.negotiateCrop));
        if (!c || c.status === 'Sold' || c.soldDeal) return;
        state.currentCrop = c;
        try {
          // 1. If a live negotiation is already active for this crop, open the Live Negotiation Room directly
          let activeNegId = c.activeNegotiationId || null;
          if (!activeNegId) {
            const activeNegs = await negotiatorApi.listNegotiations(false).catch(() => []);
            const negList = Array.isArray(activeNegs) ? activeNegs : (activeNegs?.items || []);
            const match = negList.find(
              (n) => String(n.cropId) === String(c._id) && ['Initialized', 'In_Progress'].includes(n.status)
            );
            if (match) activeNegId = match._id;
          }

          if (activeNegId) {
            const full = await negotiatorApi.getNegotiation(activeNegId);
            state.currentNegotiation = full.negotiation;
            state.currentOffers = full.offers || [];
            renderNegotiationRoom();
            switchView('negotiation-room');
            return;
          }

          // 2. Otherwise start buyer matching for this open crop
          const targetMandi = c.preferredMandi || `${c.district} APMC`;
          const pred = await negotiatorApi.predictPrice({
            cropId: c._id,
            commodity: c.cropName,
            variety: c.variety,
            grade: c.grade,
            state: c.state,
            mandi: targetMandi,
            distanceKm: 32,
            arrivalsQtl: 1150,
            buyerDemandScore: 0.78,
          });
          state.currentPrediction = pred;
          const [historyRes, mandiRes, buyersRes, timingRes] = await Promise.all([
            negotiatorApi.getPriceHistory(c.cropName, c.state, targetMandi).catch(() => ({ records: [] })),
            negotiatorApi.findBestMandi({
              commodity: c.cropName,
              grade: c.grade,
              state: c.state,
              quantityQtl: c.quantityQtl,
              preferredMandi: c.preferredMandi,
              predictedFairPrice: pred.predicted_modal_price,
            }),
            negotiatorApi.matchBuyers({
              commodity: c.cropName,
              grade: c.grade,
              quantityQtl: c.quantityQtl,
              state: c.state,
              predictedFairPrice: pred.predicted_modal_price,
              mode: state.mode,
            }),
            negotiatorApi.getSellTiming({
              currentPricePerQtl: pred.predicted_modal_price,
              predictedModalPrice: pred.predicted_modal_price,
              marketTrend: pred.market_trend,
              trendChangePct: pred.trend_change_pct,
              perishability: c.perishability || 'Medium',
              storageCostPerQtlPerDay: c.storageCostPerQtlPerDay || 4,
            }),
          ]);
          state.currentMandiResult = mandiRes;
          state.currentMatchedBuyers = buyersRes.matchedBuyers || [];
          renderPredictionView(pred, historyRes.records || [], timingRes);
          renderMandiComparisonView(mandiRes);
          renderBuyerMatchView(buyersRes);
          switchView('buyers');
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('.btn-del-crop').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await negotiatorApi.deleteCrop(btn.dataset.delCrop);
        } catch {
          // Allow removing stale local-only cache entries too
        }
        const remaining = readMandiCache(MANDI_CROPS_CACHE_KEY).filter((x) => String(x._id) !== String(btn.dataset.delCrop));
        writeMandiCache(MANDI_CROPS_CACHE_KEY, remaining);
        showAlert('Crop listing and its 5 GridFS images deleted.', 'info');
        await loadFarmerCropListings();
        await refreshDashboardStats();
      });
    });
  } catch (err) {
    container.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

function openTransportScheduleModal(deal) {
  document.getElementById('sched-deal-id').value = deal._id;
  const dateInput = document.getElementById('sched-pickup-date');
  const existingDate = deal.transportDetails?.pickupDate
    ? new Date(deal.transportDetails.pickupDate).toISOString().split('T')[0]
    : new Date().toISOString().split('T')[0];
  dateInput.value = existingDate;
  document.getElementById('sched-transporter-name').value =
    deal.transportDetails?.transporterName || 'AgriHaul Logistics';
  document.getElementById('sched-transporter-phone').value =
    deal.transportDetails?.transporterPhone || '';
  document.getElementById('sched-vehicle-type').value =
    deal.transportDetails?.vehicleType || 'Mini Truck (5T)';
  document.getElementById('sched-pickup-location').value =
    deal.transportDetails?.pickupLocation || deal.cropSnapshot?.mandi || '';
  document.getElementById('sched-delivery-status').value =
    ['Pickup_Scheduled', 'In_Transit', 'Delivered'].includes(deal.transportDetails?.deliveryStatus)
      ? deal.transportDetails.deliveryStatus
      : 'Pickup_Scheduled';
  document.getElementById('transport-schedule-modal').classList.remove('hidden');
}

async function loadFarmerDealsLogistics() {
  const container = document.getElementById('farmer-deals-logistics-list');
  if (!container) return;
  try {
    const deals = await negotiatorApi.listDeals();
    if (deals.length === 0) {
      container.innerHTML = '<p class="text-xs text-[#414942]">No accepted deals yet. Accept a deal to manage transport and payments here.</p>';
      return;
    }
    container.innerHTML = deals
      .map((d) => {
        const pickupDate = d.transportDetails?.pickupDate
          ? new Date(d.transportDetails.pickupDate).toLocaleDateString()
          : 'Not Scheduled';
        const paidAt = d.paymentCompletedAt
          ? new Date(d.paymentCompletedAt).toLocaleString()
          : 'Pending';
        return `
          <div class="p-5 rounded-3xl bg-[#f3f4f0] border border-[#c0c9bf]/40 text-xs space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#c0c9bf]/30 pb-3">
              <div>
                <strong class="text-sm text-[#012d1d]">${escapeHtml(d.dealCode)}</strong>
                <span class="ml-2 px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#012d1d] font-bold">${escapeHtml(d.status)}</span>
                <p class="text-[#414942] mt-0.5">${escapeHtml(d.cropSnapshot?.commodity)} (${d.cropSnapshot?.quantityQtl} qtl) • Buyer: <strong>${escapeHtml(d.buyerSnapshot?.businessName)}</strong></p>
              </div>
              <div class="text-right">
                <span class="text-[#414942]">Net Revenue</span>
                <p class="text-base font-extrabold text-[#116c4a]">${formatINR(d.netRevenue)}</p>
              </div>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="bg-white rounded-2xl p-3.5 space-y-1">
                <p class="font-extrabold text-[#012d1d]">Transportation Details</p>
                <p>Pickup Date: <strong>${escapeHtml(pickupDate)}</strong></p>
                <p>Transporter: <strong>${escapeHtml(d.transportDetails?.transporterName || 'Not Assigned')}</strong> ${d.transportDetails?.transporterPhone ? `(${escapeHtml(d.transportDetails.transporterPhone)})` : ''}</p>
                <p>Vehicle: <strong>${escapeHtml(d.transportDetails?.vehicleType || '—')}</strong> • Location: <strong>${escapeHtml(d.transportDetails?.pickupLocation || d.cropSnapshot?.mandi || '—')}</strong></p>
                <p>Delivery Status: <strong>${escapeHtml(d.transportBookingStatus)}</strong></p>
              </div>
              <div class="bg-white rounded-2xl p-3.5 space-y-1">
                <p class="font-extrabold text-[#012d1d]">Payment Information</p>
                <p>Status: <strong>${escapeHtml(d.paymentStatus)}</strong></p>
                <p>Method: <strong>${escapeHtml(d.paymentMethod || 'Sandbox_Escrow')}</strong></p>
                <p>Reference: <strong>${escapeHtml(d.paymentReference || 'Pending')}</strong></p>
                <p>Paid At: <strong>${escapeHtml(paidAt)}</strong></p>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              <button data-sched-deal="${d._id}" class="btn-open-sched-modal px-4 py-2 rounded-xl bg-[#012d1d] text-white font-bold">Schedule / Update Pickup Date</button>
              ${
                d.paymentStatus !== 'Payment_Completed'
                  ? `<button data-pay-deal="${d._id}" class="btn-log-sandbox-pay px-4 py-2 rounded-xl bg-[#4f46e5] text-white font-bold">Record Sandbox Escrow Payment</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.btn-open-sched-modal').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deal = deals.find((x) => x._id === btn.dataset.schedDeal);
        if (deal) openTransportScheduleModal(deal);
      });
    });

    container.querySelectorAll('.btn-log-sandbox-pay').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.updateDealPayment(btn.dataset.payDeal, {
          paymentStatus: 'Payment_Completed',
          paymentMethod: 'Sandbox_Escrow',
          paymentReference: `SBX-${Date.now().toString().slice(-6)}`,
        });
        showAlert('Sandbox escrow payment recorded and Buyer notified!', 'success');
        await loadFarmerDealsLogistics();
      });
    });
  } catch (err) {
    container.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

window.addEventListener('message', (ev) => {
  if (ev && ev.data && ev.data.type === 'AGRIMITRA_SYNC_FARMER') {
    if (state.meta) populateDropdowns(state.meta);
    refreshDashboardStats();
  }
  if (ev && ev.data && ev.data.type === 'AGRIMITRA_SET_LANG' && ev.data.lang) {
    applyTranslations(ev.data.lang);
  }
});

document.addEventListener('DOMContentLoaded', initApp);
