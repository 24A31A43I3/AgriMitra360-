import { fetchAuthorizedImageBlobUrl, negotiatorApi } from './api.js';
import { applyTranslations } from './i18n.js';

const bState = {
  buyer: null,
  token: localStorage.getItem('agri_buyer_token') || '',
  negotiations: [],
  activeNegotiationId: null,
  activeNegotiation: null,
  activeOffers: [],
  eventSource: null,
  soundEnabled: true,
};

function formatINR(val) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function playNotificationSound() {
  if (!bState.soundEnabled) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // Ignore autoplay restriction before user gesture
  }
}

function showBuyerAlert(message, type = 'info') {
  const el = document.getElementById('buyer-alert');
  if (!el) return;
  const styles = {
    error: 'bg-red-50 border-red-200 text-[#ba1a1a]',
    success: 'bg-emerald-50 border-emerald-200 text-[#012d1d]',
    info: 'bg-emerald-50 border-emerald-200 text-emerald-950',
  };
  el.className = `mx-4 lg:mx-8 mt-4 p-4 rounded-2xl border text-sm flex items-center justify-between gap-3 ${styles[type] || styles.info}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span><button onclick="this.parentElement.classList.add('hidden')" class="font-bold text-xs px-2 py-1">✕</button>`;
  el.classList.remove('hidden');
}

function requestPushPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then((perm) => {
      if (perm === 'granted') {
        showBuyerAlert('Real-time OS push notifications enabled!', 'success');
      }
    });
  } else if ('Notification' in window && Notification.permission === 'granted') {
    showBuyerAlert('Real-time OS push notifications are already active.', 'info');
  }
}

function triggerBrowserPush(title, body) {
  playNotificationSound();
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, tag: `agri-buyer-${Date.now()}` });
    } catch {
      // Ignore
    }
  }
}

function switchBuyerView(view) {
  document.querySelectorAll('[id^="buyer-view-"]').forEach((el) => el.classList.add('hidden'));
  document.getElementById(`buyer-view-${view}`)?.classList.remove('hidden');

  document.querySelectorAll('#buyer-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  if (view === 'listings') loadAvailableListings();
  if (view === 'negotiations') loadBuyerNegotiations();
  if (view === 'deals') loadBuyerDeals();
  if (view === 'bills') initBillDesigner();
  if (view === 'notifications') loadNotifications();
  if (view === 'archived') loadArchived();
  if (view === 'settings') loadBuyerSettings();
}

async function initBuyerPortal() {
  document.getElementById('buyer-login-form')?.addEventListener('submit', handleBuyerLogin);
  document.getElementById('buyer-portal-register-form')?.addEventListener('submit', handleBuyerPortalRegister);

  const tabLogin = document.getElementById('tab-btn-buyer-login');
  const tabReg = document.getElementById('tab-btn-buyer-register');
  const loginFormEl = document.getElementById('buyer-login-form');
  const regFormEl = document.getElementById('buyer-portal-register-form');
  if (tabLogin && tabReg && loginFormEl && regFormEl) {
    tabLogin.addEventListener('click', () => {
      loginFormEl.classList.remove('hidden');
      regFormEl.classList.add('hidden');
      tabLogin.className = 'py-2 rounded-xl text-xs font-bold bg-[#012d1d] text-white transition';
      tabReg.className = 'py-2 rounded-xl text-xs font-bold text-[#414942] hover:text-[#012d1d] transition';
    });
    tabReg.addEventListener('click', () => {
      regFormEl.classList.remove('hidden');
      loginFormEl.classList.add('hidden');
      tabReg.className = 'py-2 rounded-xl text-xs font-bold bg-[#012d1d] text-white transition';
      tabLogin.className = 'py-2 rounded-xl text-xs font-bold text-[#414942] hover:text-[#012d1d] transition';
    });
  }
  document.getElementById('btn-buyer-logout')?.addEventListener('click', handleLogout);
  document.getElementById('btn-enable-buyer-push')?.addEventListener('click', requestPushPermission);
  document.getElementById('buyer-sound-toggle')?.addEventListener('change', (e) => {
    bState.soundEnabled = e.target.checked;
  });

  document.querySelectorAll('#buyer-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchBuyerView(btn.dataset.view));
  });
  document.getElementById('btn-buyer-bell')?.addEventListener('click', () => switchBuyerView('notifications'));
  document.getElementById('btn-filter-listings')?.addEventListener('click', loadAvailableListings);
  document.getElementById('btn-refresh-buyer-negs')?.addEventListener('click', loadBuyerNegotiations);
  document.getElementById('btn-refresh-buyer-notifs')?.addEventListener('click', loadNotifications);
  document.getElementById('btn-buyer-send-offer')?.addEventListener('click', handleSendOffer);
  document.getElementById('btn-buyer-decline')?.addEventListener('click', handleBuyerDecline);
  document.getElementById('btn-buyer-archive-neg')?.addEventListener('click', handleArchiveActiveNeg);
  document.getElementById('buyer-settings-form')?.addEventListener('submit', handleSaveBuyerSettings);
  document.getElementById('btn-generate-bill-pdf')?.addEventListener('click', generateCustomBillPdf);

  const buyerLangSel = document.getElementById('buyer-lang-select');
  if (buyerLangSel) {
    const savedBuyerLang = localStorage.getItem('agri_buyer_lang') || localStorage.getItem('agrimitra_language') || 'en';
    buyerLangSel.value = savedBuyerLang;
    if (savedBuyerLang !== 'en') applyTranslations(savedBuyerLang);
    buyerLangSel.addEventListener('change', (e) => {
      const lang = e.target.value;
      localStorage.setItem('agri_buyer_lang', lang);
      applyTranslations(lang);
    });
  }

  document.getElementById('btn-close-lightbox')?.addEventListener('click', () => {
    document.getElementById('buyer-image-lightbox').classList.add('hidden');
  });
  document.getElementById('lightbox-img')?.addEventListener('click', (e) => {
    e.target.classList.toggle('scale-150');
  });

  const savedBuyer = localStorage.getItem('agri_buyer_profile');
  if (savedBuyer && bState.token) {
    try {
      bState.buyer = JSON.parse(savedBuyer);
      await enterAuthenticatedPortal();
      return;
    } catch {
      handleLogout();
    }
  }
}

async function handleBuyerPortalRegister(e) {
  e.preventDefault();
  const alertEl = document.getElementById('login-gate-alert');
  alertEl?.classList.add('hidden');

  const btn = document.getElementById('btn-buyer-register-submit');
  if (btn) btn.disabled = true;

  const cropsRaw = document.getElementById('breg-crops').value;
  const requiredCrops = cropsRaw.split(',').map(s => s.trim()).filter(Boolean);

  try {
    const payload = {
      businessName: document.getElementById('breg-business').value.trim(),
      category: document.getElementById('breg-category').value,
      username: document.getElementById('breg-username').value.trim().toLowerCase(),
      password: document.getElementById('breg-password').value,
      email: document.getElementById('breg-email').value.trim().toLowerCase(),
      mobile: document.getElementById('breg-mobile').value.trim(),
      state: document.getElementById('breg-state').value.trim(),
      district: document.getElementById('breg-district').value.trim(),
      location: `${document.getElementById('breg-district').value.trim()}, ${document.getElementById('breg-state').value.trim()}`,
      businessAddress: document.getElementById('breg-address').value.trim(),
      maxPurchasingCapacityQtl: Number(document.getElementById('breg-capacity').value) || 100,
      requiredCrops: requiredCrops.length ? requiredCrops : ['Rice', 'Tomato']
    };

    const res = await negotiatorApi.registerBuyer(payload);
    if (res && res.success) {
      e.target.reset();
      if (alertEl) {
        alertEl.textContent = 'Account created! Your registration is waiting for Admin approval. Once approved in Admin Portal, you can log in here.';
        alertEl.className = 'p-3.5 rounded-2xl border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs font-semibold';
        alertEl.classList.remove('hidden');
      }
      document.getElementById('tab-btn-buyer-login')?.click();
    }
  } catch (err) {
    if (alertEl) {
      alertEl.textContent = err.message || 'Registration failed.';
      alertEl.className = 'p-3.5 rounded-2xl border border-red-200 bg-red-50 text-red-900 text-xs font-semibold';
      alertEl.classList.remove('hidden');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleBuyerLogin(e) {
  e.preventDefault();
  const alertEl = document.getElementById('login-gate-alert');
  alertEl.classList.add('hidden');

  const identifier = document.getElementById('loginIdentifier').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const res = await negotiatorApi.loginBuyer(identifier, password);
    bState.token = res.token;
    bState.buyer = res.buyer;
    localStorage.setItem('agri_buyer_token', res.token);
    localStorage.setItem('agri_buyer_profile', JSON.stringify(res.buyer));
    await enterAuthenticatedPortal();
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.className = 'p-3.5 rounded-2xl border border-red-200 bg-red-50 text-[#ba1a1a] text-xs font-semibold';
    alertEl.classList.remove('hidden');
  }
}

function syncBuyerSidebarProfile() {
  const b = bState.buyer || {};
  const nameEl = document.getElementById('logged-buyer-name');
  const metaEl = document.getElementById('logged-buyer-meta');
  if (nameEl) nameEl.textContent = b.businessName || b.name || 'Verified Buyer';
  if (metaEl) {
    const uname = b.username ? `@${b.username}` : '';
    const mob = b.mobile || '';
    metaEl.textContent = [uname, mob].filter(Boolean).join(' • ') || 'Active Buyer';
  }
}

async function enterAuthenticatedPortal() {
  document.getElementById('buyer-login-gate').classList.add('hidden');
  document.getElementById('buyer-portal-shell').classList.remove('hidden');

  syncBuyerSidebarProfile();

  connectBuyerRealtimeStream();
  await Promise.all([loadAvailableListings(), loadBuyerNegotiations(), loadNotifications()]);

  if (bState.buyer?._id) {
    try {
      const fresh = await negotiatorApi.getBuyer(bState.buyer._id);
      if (fresh && fresh._id) {
        bState.buyer = fresh;
        localStorage.setItem('agri_buyer_profile', JSON.stringify(fresh));
        syncBuyerSidebarProfile();
      }
    } catch {
      // Ignore transient profile refresh error
    }
  }

  const savedBuyerLang = localStorage.getItem('agri_buyer_lang') || localStorage.getItem('agrimitra_language') || 'en';
  if (savedBuyerLang && savedBuyerLang !== 'en') {
    applyTranslations(savedBuyerLang);
    syncBuyerSidebarProfile();
  }
}

function handleLogout() {
  if (bState.eventSource) {
    bState.eventSource.close();
    bState.eventSource = null;
  }
  bState.buyer = null;
  bState.token = '';
  bState.activeNegotiationId = null;
  localStorage.removeItem('agri_buyer_token');
  localStorage.removeItem('agri_buyer_profile');
  document.getElementById('buyer-portal-shell').classList.add('hidden');
  document.getElementById('buyer-login-gate').classList.remove('hidden');
}

function connectBuyerRealtimeStream() {
  if (!bState.buyer?._id || !bState.token) return;
  if (bState.eventSource) bState.eventSource.close();

  const apiBase = window.AGRI_NEGOTIATOR_API_BASE || '/api';
  const es = new EventSource(
    `${apiBase}/events?role=buyer&buyerId=${encodeURIComponent(bState.buyer._id)}&token=${encodeURIComponent(bState.token)}`
  );
  bState.eventSource = es;

  es.addEventListener('push_notification', (ev) => {
    try {
      const notif = JSON.parse(ev.data);
      triggerBrowserPush(notif.title, notif.message);
      showBuyerAlert(`${notif.title}: ${notif.message}`, 'info');
      loadNotifications();
      loadBuyerNegotiations();
    } catch {
      // ignore
    }
  });

  es.addEventListener('negotiation_update', async (ev) => {
    try {
      const { negotiationId } = JSON.parse(ev.data);
      await loadBuyerNegotiations();
      if (bState.activeNegotiationId && String(bState.activeNegotiationId) === String(negotiationId)) {
        await openNegotiationRoom(negotiationId);
      }
    } catch {
      // ignore
    }
  });
}

async function loadAvailableListings() {
  const grid = document.getElementById('buyer-listings-grid');
  if (!grid) return;
  try {
    const crops = await negotiatorApi.listAvailableCrops({
      crop: document.getElementById('filter-crop')?.value,
      variety: document.getElementById('filter-variety')?.value,
      state: document.getElementById('filter-state')?.value,
      minQty: document.getElementById('filter-min-qty')?.value,
    });

    if (crops.length === 0) {
      grid.innerHTML = '<div class="md:col-span-2 bg-white rounded-3xl p-8 text-center text-xs text-[#414942]">No available crop listings match your filters right now.</div>';
      return;
    }

    grid.innerHTML = crops
      .map((c) => {
        const listedAt = c.createdAt
          ? new Date(c.createdAt).toLocaleString([], {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Recently';
        return `
        <div class="bg-white rounded-3xl p-6 border border-[#c0c9bf]/40 card-shadow space-y-4">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#012d1d] text-[10px] font-bold">${escapeHtml(c.grade)}</span>
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f3f4f0] text-[#414942] text-[10px] font-bold border border-[#c0c9bf]/50">
                  <span class="material-symbols-outlined text-[12px]">schedule</span>
                  Listed: ${escapeHtml(listedAt)}
                </span>
              </div>
              <h3 class="text-lg font-extrabold text-[#012d1d] mt-1.5">${escapeHtml(c.cropName)} (${escapeHtml(c.variety)})</h3>
              <p class="text-xs text-[#414942]">${c.quantityQtl} qtl • ${escapeHtml(c.district)}, ${escapeHtml(c.state)} (${escapeHtml(c.preferredMandi || 'Flexible Mandi')})</p>
            </div>
            <div class="text-right">
              <span class="text-[11px] text-[#414942]">Expected Price</span>
              <p class="text-xl font-extrabold text-[#116c4a]">${formatINR(c.expectedPricePerQtl)}/qtl</p>
            </div>
          </div>

          <div class="text-xs text-[#414942]">
            Perishability: <strong>${escapeHtml(c.perishability || 'Medium')}</strong>
            ${c.moisturePct !== undefined ? ` • Moisture: <strong>${c.moisturePct}%</strong>` : ''}
            • Entered: <strong>${escapeHtml(listedAt)}</strong>
          </div>

          <!-- 5-Image GridFS Gallery -->
          <div class="grid grid-cols-5 gap-2" id="crop-gallery-${c._id}">
            ${(c.images || [])
              .map(
                (img, idx) => `
                <button type="button" data-crop-id="${c._id}" data-file-id="${img.fileId}" data-caption="${escapeHtml(c.cropName)} #${idx + 1}" class="gallery-thumb-btn bg-[#f3f4f0] rounded-xl h-16 overflow-hidden border border-[#c0c9bf]/50 flex items-center justify-center">
                  <span class="text-[10px] text-[#414942]">Loading...</span>
                </button>
              `
              )
              .join('')}
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[#c0c9bf]/30">
            <input id="offer-input-${c._id}" type="number" min="1" placeholder="Your offer ₹/qtl" class="flex-1 px-3 py-2 rounded-xl border border-[#c0c9bf] text-xs" />
            <button data-express-crop="${c._id}" class="btn-express-interest px-4 py-2 rounded-xl bg-[#012d1d] hover:bg-[#1b4332] text-white text-xs font-bold">
              Send Initial Offer
            </button>
          </div>
        </div>
      `
      )
      .join('');

    // Load authenticated GridFS images into thumbnails
    grid.querySelectorAll('.gallery-thumb-btn').forEach(async (btn) => {
      try {
        const blobUrl = await fetchAuthorizedImageBlobUrl(btn.dataset.cropId, btn.dataset.fileId);
        btn.innerHTML = `<img src="${blobUrl}" alt="${escapeHtml(btn.dataset.caption)}" class="w-full h-full object-cover" />`;
        btn.addEventListener('click', () => {
          document.getElementById('lightbox-caption').textContent = btn.dataset.caption;
          const img = document.getElementById('lightbox-img');
          img.classList.remove('scale-150');
          img.src = blobUrl;
          document.getElementById('buyer-image-lightbox').classList.remove('hidden');
        });
      } catch {
        btn.innerHTML = '<span class="text-[9px] text-[#ba1a1a]">Unavailable</span>';
      }
    });

    grid.querySelectorAll('.btn-express-interest').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cropId = btn.dataset.expressCrop;
        const price = Number(document.getElementById(`offer-input-${cropId}`).value);
        if (!price || price <= 0) {
          showBuyerAlert('Enter a valid offer price per quintal.', 'error');
          return;
        }
        try {
          const res = await negotiatorApi.buyerExpressInterest(cropId, { offeredPricePerQtl: price });
          showBuyerAlert(`Offer ₹${price}/qtl submitted!`, 'success');
          switchBuyerView('negotiations');
          await openNegotiationRoom(res.negotiation._id);
        } catch (err) {
          showBuyerAlert(err.message, 'error');
        }
      });
    });
  } catch (err) {
    grid.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

async function loadBuyerNegotiations() {
  const listEl = document.getElementById('buyer-neg-list');
  if (!bState.buyer?._id) return;
  try {
    const negs = await negotiatorApi.getBuyerNegotiations(bState.buyer._id, false);
    bState.negotiations = negs;
    if (negs.length === 0) {
      listEl.innerHTML = '<p class="text-xs text-[#414942]">No active negotiations assigned to you yet.</p>';
      return;
    }
    listEl.innerHTML = negs
      .map((n) => {
        const me = (n.participants || [])[0];
        const selected = n._id === bState.activeNegotiationId;
        return `
          <button data-neg-id="${n._id}" class="buyer-neg-item w-full text-left p-3.5 rounded-2xl border transition ${selected ? 'border-[#116c4a] bg-emerald-50/70' : 'border-[#c0c9bf]/40 bg-[#f3f4f0] hover:bg-[#edeef0]'}">
            <div class="flex items-center justify-between text-xs font-extrabold text-[#012d1d]">
              <span>${escapeHtml(n.commodity)} (${n.quantityQtl} qtl)</span>
              <span class="px-2 py-0.5 rounded-full bg-white text-[10px]">${escapeHtml(n.status)}</span>
            </div>
            <p class="text-[11px] text-[#414942] mt-1">${escapeHtml(n.negotiationCode)} • Round ${n.currentRound}/${n.maxRounds}</p>
            <p class="text-[11px] font-bold text-[#116c4a] mt-1">Farmer Ask: ${formatINR(me?.latestCounterPerQtl || n.farmerExpectedPrice)}/qtl</p>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.buyer-neg-item').forEach((btn) => {
      btn.addEventListener('click', () => openNegotiationRoom(btn.dataset.negId));
    });
  } catch (err) {
    listEl.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

async function openNegotiationRoom(negId) {
  if (!bState.buyer?._id) return;
  bState.activeNegotiationId = negId;
  try {
    const data = await negotiatorApi.getNegotiation(negId, bState.buyer._id);
    bState.activeNegotiation = data.negotiation;
    bState.activeOffers = data.offers || [];

    const neg = data.negotiation;
    const me = (neg.participants || [])[0];

    document.getElementById('buyer-room-empty').classList.add('hidden');
    document.getElementById('buyer-room-active').classList.remove('hidden');

    document.getElementById('room-neg-code').textContent = neg.negotiationCode;
    document.getElementById('room-neg-status').textContent = neg.status.replace('_', ' ');
    document.getElementById('room-crop-title').textContent = `${neg.commodity} (${neg.variety}, ${neg.grade}) — ${neg.quantityQtl} qtl`;
    document.getElementById('room-mandi-meta').textContent = `Mandi: ${neg.selectedMandi} • Round ${neg.currentRound}/${neg.maxRounds}`;
    document.getElementById('room-ai-ask').textContent = `${formatINR(me?.latestCounterPerQtl || neg.farmerExpectedPrice)}/qtl`;
    document.getElementById('room-your-offer').textContent =
      me?.currentOfferPerQtl > 0
        ? `Your Latest Offer: ${formatINR(me.currentOfferPerQtl)}/qtl (${me?.status || 'Active'})`
        : 'Your Latest Offer: Awaiting Your Quote (Enter price below)';

    const closed = ['Stopped', 'Accepted', 'Rejected', 'Completed'].includes(neg.status) || me?.status === 'Walked_Away';
    document.getElementById('btn-buyer-send-offer').disabled = closed;
    document.getElementById('btn-buyer-decline').disabled = closed;

    document.getElementById('buyer-room-feed').innerHTML = bState.activeOffers
      .slice()
      .reverse()
      .map(
        (o) => `
        <div class="${o.actor === 'AI_NEGOTIATOR' ? 'chat-bubble-ai' : 'chat-bubble-buyer'} p-3 text-xs space-y-1">
          <div class="flex justify-between font-bold text-[#012d1d]">
            <span>Round ${o.round} • ${escapeHtml(o.actor)}</span>
            <span class="text-[10px] opacity-75">${escapeHtml(o.status)}</span>
          </div>
          <p>${escapeHtml(o.message)}</p>
        </div>
      `
      )
      .join('');
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

async function handleSendOffer() {
  if (!bState.activeNegotiationId || !bState.buyer?._id) return;
  const price = Number(document.getElementById('buyer-counter-input').value);
  const message = document.getElementById('buyer-message-input').value.trim();
  if (!price || price <= 0) {
    showBuyerAlert('Enter a valid offer price per quintal.', 'error');
    return;
  }
  try {
    await negotiatorApi.counterNegotiation(bState.activeNegotiationId, {
      liveBuyerOffers: [{ buyerId: bState.buyer._id, offeredPricePerQtl: price, message }],
    });
    document.getElementById('buyer-counter-input').value = '';
    document.getElementById('buyer-message-input').value = '';
    showBuyerAlert(`Live offer ₹${price}/qtl sent to Farmer!`, 'success');
    await openNegotiationRoom(bState.activeNegotiationId);
    await loadNotifications();
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

async function handleBuyerDecline() {
  if (!bState.activeNegotiationId || !bState.buyer?._id) return;
  try {
    await negotiatorApi.buyerDeclineNegotiation(
      bState.activeNegotiationId,
      bState.buyer._id,
      'Declined from Buyer Portal'
    );
    showBuyerAlert('You have declined / walked away from this negotiation.', 'info');
    await loadBuyerNegotiations();
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

async function handleArchiveActiveNeg() {
  if (!bState.activeNegotiationId) return;
  try {
    await negotiatorApi.archiveNegotiation(bState.activeNegotiationId, true);
    showBuyerAlert('Negotiation and its notifications archived.', 'success');
    bState.activeNegotiationId = null;
    document.getElementById('buyer-room-active').classList.add('hidden');
    document.getElementById('buyer-room-empty').classList.remove('hidden');
    await Promise.all([loadBuyerNegotiations(), loadNotifications()]);
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

async function loadBuyerDeals() {
  const container = document.getElementById('buyer-deals-list');
  if (!container) return;
  try {
    const deals = await negotiatorApi.listDeals();
    if (deals.length === 0) {
      container.innerHTML = '<p class="text-xs text-[#414942]">No accepted deals yet.</p>';
      return;
    }
    container.innerHTML = deals
      .map((d) => {
        const pickupDateVal = d.transportDetails?.pickupDate
          ? new Date(d.transportDetails.pickupDate).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0];
        const pickupDisplay = d.transportDetails?.pickupDate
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
                <p class="mt-0.5">${escapeHtml(d.cropSnapshot?.commodity)} (${d.cropSnapshot?.quantityQtl} qtl) • Agreed: <strong>${formatINR(d.agreedPricePerQtl)}/qtl</strong> • Gross: <strong>${formatINR(d.grossRevenue)}</strong></p>
                <p>Farmer: <strong>${escapeHtml(d.farmerSnapshot?.name)}</strong> (${escapeHtml(d.farmerSnapshot?.district)}, ${escapeHtml(d.farmerSnapshot?.state)})</p>
              </div>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="bg-white rounded-2xl p-3.5 space-y-1">
                <p class="font-extrabold text-[#012d1d]">Transportation Details</p>
                <p>Pickup Date: <strong>${escapeHtml(pickupDisplay)}</strong></p>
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
            <div class="flex flex-wrap items-center gap-2 pt-1">
              <input id="buyer-pickup-date-${d._id}" type="date" value="${pickupDateVal}" class="px-3 py-1.5 rounded-xl border border-[#c0c9bf] bg-white text-xs" />
              <button data-buyer-sched="${d._id}" class="btn-buyer-sched px-3.5 py-1.5 rounded-xl bg-[#012d1d] text-white font-bold">Update Pickup Date</button>
              ${
                d.paymentStatus !== 'Payment_Completed'
                  ? `<button data-buyer-pay="${d._id}" class="btn-buyer-pay px-3.5 py-1.5 rounded-xl bg-[#012d1d] text-white font-bold">Record Sandbox Payment</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.btn-buyer-sched').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dealId = btn.dataset.buyerSched;
        const pickupDate = document.getElementById(`buyer-pickup-date-${dealId}`).value;
        await negotiatorApi.scheduleDealTransport(dealId, {
          pickupDate,
          deliveryStatus: 'Pickup_Scheduled',
        });
        showBuyerAlert(`Pickup date updated to ${pickupDate} and Farmer notified!`, 'success');
        await loadBuyerDeals();
      });
    });

    container.querySelectorAll('.btn-buyer-pay').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dealId = btn.dataset.buyerPay;
        await negotiatorApi.updateDealPayment(dealId, {
          paymentStatus: 'Payment_Completed',
          paymentMethod: 'Sandbox_Escrow',
          paymentReference: `SBX-${Date.now().toString().slice(-6)}`,
        });
        showBuyerAlert('Sandbox escrow payment recorded and Farmer notified!', 'success');
        await loadBuyerDeals();
      });
    });
  } catch (err) {
    container.innerHTML = `<p class="text-xs text-[#ba1a1a]">${escapeHtml(err.message)}</p>`;
  }
}

async function loadNotifications() {
  if (!bState.buyer?._id) return;
  try {
    const res = await negotiatorApi.listNotifications({
      role: 'buyer',
      buyerId: bState.buyer._id,
      includeArchived: false,
    });
    const unread = res.unreadCount || 0;
    const badge = document.getElementById('buyer-unread-badge');
    const hdrBadge = document.getElementById('buyer-header-unread');
    [badge, hdrBadge].forEach((el) => {
      if (!el) return;
      el.textContent = unread;
      el.classList.toggle('hidden', unread === 0);
    });

    const listEl = document.getElementById('buyer-notifications-list');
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
              ${!n.isRead ? '<span class="px-2 py-0.5 rounded-full bg-[#012d1d] text-white text-[10px] font-bold">New</span>' : ''}
            </div>
            <p class="text-[#414942]">${escapeHtml(n.message)}</p>
          </div>
          <div class="flex items-center gap-2">
            ${n.negotiationId ? `<button data-open-neg="${n.negotiationId}" data-notif-id="${n._id}" class="btn-open-notif-neg px-3 py-1.5 rounded-xl bg-[#012d1d] text-white font-bold">Open</button>` : ''}
            <button data-archive-notif="${n._id}" class="btn-archive-notif px-3 py-1.5 rounded-xl bg-white border border-[#c0c9bf] text-[#012d1d] font-bold">Archive</button>
          </div>
        </div>
      `
      )
      .join('');

    listEl.querySelectorAll('.btn-open-notif-neg').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.markNotificationRead(btn.dataset.notifId);
        switchBuyerView('negotiations');
        await openNegotiationRoom(btn.dataset.openNeg);
        await loadNotifications();
      });
    });

    listEl.querySelectorAll('.btn-archive-notif').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.archiveNotification(btn.dataset.archiveNotif);
        showBuyerAlert('Notification archived.', 'info');
        await loadNotifications();
      });
    });
  } catch {
    // ignore
  }
}

async function loadArchived() {
  if (!bState.buyer?._id) return;
  try {
    const [archivedNegs, notifs] = await Promise.all([
      negotiatorApi.getBuyerNegotiations(bState.buyer._id, true),
      negotiatorApi.listNotifications({
        role: 'buyer',
        buyerId: bState.buyer._id,
        includeArchived: true,
      }),
    ]);

    const negsEl = document.getElementById('buyer-archived-negs');
    negsEl.innerHTML = archivedNegs.length === 0
      ? '<p class="text-xs text-[#414942]">No archived negotiations.</p>'
      : archivedNegs
          .map(
            (n) => `
            <div class="p-3.5 rounded-2xl bg-[#f3f4f0] flex items-center justify-between text-xs">
              <div>
                <strong>${escapeHtml(n.negotiationCode)}</strong> — ${escapeHtml(n.commodity)} (${n.quantityQtl} qtl) • Status: ${escapeHtml(n.status)}
              </div>
              <button data-unarchive="${n._id}" class="btn-unarchive-neg px-3 py-1 rounded-xl bg-white border border-[#c0c9bf] font-bold">Restore</button>
            </div>
          `
          )
          .join('');

    negsEl.querySelectorAll('.btn-unarchive-neg').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await negotiatorApi.archiveNegotiation(btn.dataset.unarchive, false);
        await Promise.all([loadArchived(), loadBuyerNegotiations()]);
      });
    });

    const archivedNotifs = (notifs.items || []).filter((n) => n.isArchived);
    document.getElementById('buyer-archived-notifs').innerHTML = archivedNotifs.length === 0
      ? '<p class="text-xs text-[#414942]">No archived notifications.</p>'
      : archivedNotifs
          .map(
            (n) => `
            <div class="p-3.5 rounded-2xl bg-[#f3f4f0] text-xs">
              <strong>${escapeHtml(n.title)}</strong>: ${escapeHtml(n.message)}
            </div>
          `
          )
          .join('');
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

// ==========================================
// BUYER SETTINGS & ACCOUNT MANAGEMENT
// ==========================================
async function loadBuyerSettings() {
  if (!bState.buyer) return;
  try {
    const me = await negotiatorApi.getAuthMe().catch(() => null);
    const latestBuyer = bState.buyer._id
      ? await negotiatorApi.getBuyer(bState.buyer._id).catch(() => bState.buyer)
      : bState.buyer;
    if (latestBuyer && latestBuyer._id) {
      bState.buyer = latestBuyer;
      localStorage.setItem('agri_buyer_profile', JSON.stringify(latestBuyer));
    }

    const b = bState.buyer || {};
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    setVal('bset-username', me?.user?.username || b.username || '');
    setVal('bset-password', '');
    setVal('bset-business', b.businessName || '');
    setVal('bset-mobile', b.mobile || '');
    setVal('bset-email', b.email || '');
    setVal('bset-category', b.category || 'Wholesaler');
    setVal('bset-state', b.state || '');
    setVal('bset-district', b.district || '');
    setVal('bset-location', b.location || '');
    setVal('bset-payment-terms', b.paymentTerms || 'Same-Day UPI/IMPS');
    setVal('bset-address', b.businessAddress || '');
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

async function handleSaveBuyerSettings(e) {
  e.preventDefault();
  try {
    const payload = {
      username: document.getElementById('bset-username')?.value.trim(),
      password: document.getElementById('bset-password')?.value || '',
      businessName: document.getElementById('bset-business')?.value.trim(),
      mobile: document.getElementById('bset-mobile')?.value.trim(),
      email: document.getElementById('bset-email')?.value.trim(),
      category: document.getElementById('bset-category')?.value,
      state: document.getElementById('bset-state')?.value.trim(),
      district: document.getElementById('bset-district')?.value.trim(),
      location: document.getElementById('bset-location')?.value.trim(),
      paymentTerms: document.getElementById('bset-payment-terms')?.value,
      businessAddress: document.getElementById('bset-address')?.value.trim(),
    };
    const res = await negotiatorApi.updateBuyerProfile(payload);
    if (res?.buyer) {
      bState.buyer = res.buyer;
      localStorage.setItem('agri_buyer_profile', JSON.stringify(res.buyer));
      document.getElementById('logged-buyer-name').textContent = res.buyer.businessName;
      document.getElementById('logged-buyer-meta').textContent = `@${res.user?.username || res.buyer.username} • ${res.buyer.mobile}`;
    }
    document.getElementById('bset-password').value = '';
    showBuyerAlert('Buyer profile & account settings updated successfully!', 'success');
  } catch (err) {
    showBuyerAlert(err.message, 'error');
  }
}

// ==========================================
// BUYER BILL DESIGNER & PDF GENERATOR
// ==========================================
let buyerDealsCache = [];

function buildBuyerSignaturePng(signatoryName, billNumber) {
  const canvas = document.createElement('canvas');
  canvas.width = 440;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.strokeStyle = 'rgba(79, 70, 229, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(64, 70, 40, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(79, 70, 229, 0.8)';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VERIFIED BUYER', 64, 64);
  ctx.font = 'bold 8px monospace';
  ctx.fillText('AUTHORIZED', 64, 77);
  ctx.restore();

  const text = (signatoryName || 'Authorized Buyer').trim().slice(0, 24);
  ctx.save();
  ctx.translate(125, 78);
  ctx.rotate(-0.04);
  ctx.fillStyle = '#153263';
  ctx.font = 'italic 34px "Brush Script MT", "Segoe Script", Georgia, cursive';
  ctx.fillText(text, 0, 0);
  const w = Math.min(270, Math.max(120, ctx.measureText(text).width));
  ctx.strokeStyle = '#153263';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, 13);
  ctx.bezierCurveTo(w * 0.35, 5, w * 0.7, 20, w + 8, 8);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#4b5563';
  ctx.font = '10px monospace';
  ctx.fillText(`Digital Bill Sign • ${billNumber || 'BILL'}`, 125, 126);
  return canvas.toDataURL('image/png');
}

function getBillFormState() {
  const b = bState.buyer || {};
  const qty = Number(document.getElementById('bill-qty')?.value || 0);
  const rate = Number(document.getElementById('bill-rate')?.value || 0);
  const transportCost = Number(document.getElementById('bill-transport-cost')?.value || 0);
  const fees = Number(document.getElementById('bill-fees')?.value || 0);
  const gross = Math.round(qty * rate);
  const net = Math.max(0, gross - transportCost - fees);
  return {
    title: document.getElementById('bill-title')?.value.trim() || 'OFFICIAL CROP PURCHASE & PAYMENT RECEIPT',
    billNumber: document.getElementById('bill-number')?.value.trim() || `BILL-${Date.now().toString().slice(-6)}`,
    businessName: document.getElementById('bill-business-name')?.value.trim() || b.businessName || 'Verified Buyer',
    buyerCategory: b.category || 'Verified Buyer',
    buyerLocation: [b.location, b.state].filter(Boolean).join(', ') || 'APMC Market Yard',
    buyerTerms: b.paymentTerms || '7-Day / Escrow',
    license: document.getElementById('bill-license')?.value.trim() || 'APMC-REG-2026',
    farmerName: document.getElementById('bill-farmer-name')?.value.trim() || 'Registered Farmer',
    farmerPhone: document.getElementById('bill-farmer-phone')?.value.trim() || 'N/A',
    farmerLocation: document.getElementById('bill-farmer-location')?.value.trim() || 'India',
    crop: document.getElementById('bill-crop')?.value.trim() || 'Agricultural Produce',
    grade: document.getElementById('bill-grade')?.value.trim() || 'Grade A Standard',
    qty,
    rate,
    transportCost,
    fees,
    gross,
    net,
    paymentStatus: document.getElementById('bill-payment-status')?.value.trim() || 'Payment_Completed',
    paymentInfo: document.getElementById('bill-payment-info')?.value.trim() || 'Bank Transfer / Escrow',
    transportStatus: document.getElementById('bill-transport-status')?.value.trim() || 'Pickup_Scheduled',
    themeColor: document.getElementById('bill-theme-color')?.value || '#012d1d',
    signatory: document.getElementById('bill-signatory')?.value.trim() || b.businessName || 'Authorized Signatory',
    includeSig: Boolean(document.getElementById('bill-include-sig')?.checked),
  };
}

function renderBillLivePreview() {
  const box = document.getElementById('bill-live-preview');
  if (!box) return;
  const b = getBillFormState();
  const sigUrl = b.includeSig ? buildBuyerSignaturePng(b.signatory, b.billNumber) : '';
  const nowStr = new Date().toLocaleString('en-IN');
  box.innerHTML = `
    <div style="background:${escapeHtml(b.themeColor)};" class="p-4 text-white flex justify-between items-start gap-2">
      <div>
        <h4 class="font-extrabold text-sm tracking-wide">${escapeHtml(b.businessName.toUpperCase())}</h4>
        <p class="text-[10px] opacity-85">${escapeHtml(b.buyerCategory)} • ${escapeHtml(b.buyerLocation)}</p>
        <p class="text-[10px] font-bold mt-0.5">${escapeHtml(b.title)}</p>
      </div>
      <div class="text-right text-[10px]">
        <strong class="block">${escapeHtml(b.billNumber)}</strong>
        <span>${escapeHtml(nowStr)}</span>
        <span class="block opacity-80">Lic: ${escapeHtml(b.license)}</span>
      </div>
    </div>
    <div class="p-4 space-y-3 bg-white">
      <div class="grid grid-cols-2 gap-2 text-[10px]">
        <div class="p-2.5 rounded-xl bg-[#f8faf7] border border-[#cdd7d0]">
          <span class="font-extrabold text-[#116c4a] block mb-1">OFFICIAL BUYER DETAILS</span>
          <strong class="text-[#1a1c19] block">${escapeHtml(b.businessName)}</strong>
          <span class="block text-[#414942]">Type: ${escapeHtml(b.buyerCategory)}</span>
          <span class="block text-[#414942]">Location: ${escapeHtml(b.buyerLocation)}</span>
        </div>
        <div class="p-2.5 rounded-xl bg-[#f8faf7] border border-[#cdd7d0]">
          <span class="font-extrabold text-[#116c4a] block mb-1">FARMER / SELLER DETAILS</span>
          <strong class="text-[#1a1c19] block">${escapeHtml(b.farmerName)}</strong>
          <span class="block text-[#414942]">Phone: ${escapeHtml(b.farmerPhone)}</span>
          <span class="block text-[#414942]">Location: ${escapeHtml(b.farmerLocation)}</span>
        </div>
      </div>
      <div class="border-t border-b border-[#c0c9bf]/40 py-2 space-y-1 text-[11px]">
        <div class="flex justify-between"><span>Crop &amp; Variety</span><strong>${escapeHtml(b.crop)}</strong></div>
        <div class="flex justify-between"><span>Quality Grade</span><strong>${escapeHtml(b.grade)}</strong></div>
        <div class="flex justify-between"><span>Quantity × Rate</span><strong>${b.qty} qtl × ${formatINR(b.rate)}/qtl</strong></div>
        <div class="flex justify-between"><span>Gross Revenue</span><strong>${formatINR(b.gross)}</strong></div>
        <div class="flex justify-between text-[#414942]"><span>Less: Transportation Cost</span><span>- ${formatINR(b.transportCost)}</span></div>
        <div class="flex justify-between text-[#414942]"><span>Less: APMC Mandi Charges</span><span>- ${formatINR(b.fees)}</span></div>
      </div>
      <div style="background:${escapeHtml(b.themeColor)};" class="p-2.5 rounded-xl text-white flex justify-between items-center font-extrabold text-xs">
        <span>NET PAYABLE TO FARMER</span>
        <span>${formatINR(b.net)}</span>
      </div>
      <div class="p-2.5 rounded-xl bg-[#f8faf7] border border-[#cdd7d0] grid grid-cols-2 gap-1 text-[10px] text-[#414942]">
        <span><strong>Payment:</strong> ${escapeHtml(b.paymentStatus)}</span>
        <span><strong>Method:</strong> ${escapeHtml(b.paymentInfo)}</span>
        <span><strong>Transport:</strong> ${escapeHtml(b.transportStatus)}</span>
        <span><strong>Terms:</strong> ${escapeHtml(b.buyerTerms)}</span>
      </div>
      ${
        b.includeSig
          ? `<div class="pt-1 flex justify-end"><div class="text-right"><img src="${sigUrl}" class="h-12 ml-auto" alt="Signature"/><span class="block text-[10px] text-[#414942] border-t border-[#c0c9bf] pt-1">Authorized Signatory — ${escapeHtml(b.signatory)}</span></div></div>`
          : ''
      }
    </div>
  `;
}

async function initBillDesigner() {
  const b = bState.buyer || {};
  const setIfEmpty = (id, val) => { const el = document.getElementById(id); if (el && !el.value) el.value = val; };
  setIfEmpty('bill-number', `BILL-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`);
  setIfEmpty('bill-business-name', b.businessName || '');
  setIfEmpty('bill-signatory', b.businessName || '');

  try {
    buyerDealsCache = await negotiatorApi.listDeals();
    const sel = document.getElementById('bill-deal-select');
    if (sel) {
      sel.innerHTML = '<option value="">-- Custom / Manual Bill --</option>' +
        buyerDealsCache
          .map((d) => `<option value="${d._id}">${escapeHtml(d.dealCode)} — ${escapeHtml(d.cropSnapshot?.commodity || '')} (${d.cropSnapshot?.quantityQtl || 0} qtl)</option>`)
          .join('');
      sel.onchange = () => {
        const deal = buyerDealsCache.find((x) => String(x._id) === String(sel.value));
        if (deal) {
          document.getElementById('bill-number').value = deal.dealCode || '';
          document.getElementById('bill-business-name').value = deal.buyerSnapshot?.businessName || b.businessName || '';
          document.getElementById('bill-crop').value = `${deal.cropSnapshot?.commodity || ''} (${deal.cropSnapshot?.variety || 'Standard'})`;
          document.getElementById('bill-grade').value = deal.cropSnapshot?.grade || 'Grade A Standard';
          document.getElementById('bill-qty').value = deal.cropSnapshot?.quantityQtl || 0;
          document.getElementById('bill-rate').value = deal.agreedPricePerQtl || 0;
          document.getElementById('bill-transport-cost').value = deal.transportationCost || 0;
          document.getElementById('bill-fees').value = deal.mandiCharges || 0;
          document.getElementById('bill-payment-status').value = deal.paymentStatus || 'Payment_Pending';
          document.getElementById('bill-payment-info').value = `${deal.paymentMethod || 'Escrow'} ${deal.paymentReference ? `(${deal.paymentReference})` : ''}`.trim();
          document.getElementById('bill-transport-status').value = deal.transportBookingStatus || 'Pickup_Scheduled';
        } else {
          document.getElementById('bill-number').value = `BILL-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
        }
        renderBillLivePreview();
      };
    }
  } catch {
    // Ignore deal fetch error in manual mode
  }

  [
    'bill-title', 'bill-number', 'bill-business-name', 'bill-license',
    'bill-farmer-name', 'bill-farmer-phone', 'bill-farmer-location',
    'bill-crop', 'bill-grade', 'bill-qty', 'bill-rate',
    'bill-transport-cost', 'bill-fees', 'bill-payment-status',
    'bill-payment-info', 'bill-transport-status', 'bill-theme-color',
    'bill-signatory', 'bill-include-sig'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.oninput = renderBillLivePreview;
      el.onchange = renderBillLivePreview;
    }
  });

  renderBillLivePreview();
}

function generateCustomBillPdf() {
  const b = getBillFormState();
  const sigUrl = b.includeSig ? buildBuyerSignaturePng(b.signatory, b.billNumber) : '';
  const fmtRs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
  const nowStr = new Date().toLocaleString('en-IN');
  const hexToRgb = (hex) => {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [1, 45, 29];
  };

  if (window.jspdf && window.jspdf.jsPDF) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 42;
    const [r, g, bl] = hexToRgb(b.themeColor);
    let y = 42;

    // Top Official Buyer Header Banner
    doc.setFillColor(r, g, bl);
    doc.roundedRect(margin, y, pageW - margin * 2, 78, 8, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(b.businessName.toUpperCase(), margin + 18, y + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(161, 244, 200);
    doc.text(`${b.buyerCategory}  •  ${b.buyerLocation}`, margin + 18, y + 45);
    doc.setTextColor(225, 235, 228);
    doc.text(b.title.toUpperCase(), margin + 18, y + 62);

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(b.billNumber, pageW - margin - 18, y + 28, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Date: ${nowStr}`, pageW - margin - 18, y + 45, { align: 'right' });
    doc.text(`License: ${b.license}`, pageW - margin - 18, y + 60, { align: 'right' });

    y += 98;

    // Two-Column Parties Section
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
    doc.text(b.businessName, margin + 12, y + 36);
    doc.text(b.farmerName, margin + colW + 26, y + 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(65, 73, 66);
    doc.text(`Type: ${b.buyerCategory}`, margin + 12, y + 51);
    doc.text(`Location: ${b.buyerLocation}`, margin + 12, y + 65);
    doc.text(`Status: Verified Registered Buyer`, margin + 12, y + 78);

    doc.text(`Phone: ${b.farmerPhone}`, margin + colW + 26, y + 51);
    doc.text(`Location: ${b.farmerLocation}`, margin + colW + 26, y + 65);
    doc.text(`Crop: ${b.crop}`, margin + colW + 26, y + 78);

    y += 106;

    // Transaction & Crop Details Table
    doc.setFillColor(235, 243, 237);
    doc.roundedRect(margin, y, pageW - margin * 2, 26, 4, 4, 'F');
    doc.setTextColor(1, 45, 29);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('TRANSACTION & CROP DETAILS', margin + 12, y + 17);
    doc.text('AMOUNT / VALUE', pageW - margin - 12, y + 17, { align: 'right' });

    y += 34;

    const lines = [
      ['Crop & Variety', b.crop],
      ['Quality Grade', b.grade],
      ['Quantity Purchased', `${b.qty} Quintals`],
      ['Agreed Rate', `${fmtRs(b.rate)} / quintal`],
      ['Gross Revenue', fmtRs(b.gross)],
      ['Less: Transportation Cost', `- ${fmtRs(b.transportCost)}`],
      ['Less: APMC Mandi Charges', `- ${fmtRs(b.fees)}`],
    ];
    doc.setFontSize(9.5);
    lines.forEach(([k, v]) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(65, 73, 66);
      doc.text(k, margin + 12, y + 12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(26, 28, 25);
      doc.text(String(v), pageW - margin - 12, y + 12, { align: 'right' });
      doc.setDrawColor(230, 235, 231);
      doc.line(margin, y + 20, pageW - margin, y + 20);
      y += 24;
    });

    y += 4;
    doc.setFillColor(r, g, bl);
    doc.roundedRect(margin, y, pageW - margin * 2, 34, 6, 6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('NET PAYABLE TO FARMER', margin + 14, y + 21);
    doc.setFontSize(13);
    doc.text(fmtRs(b.net), pageW - margin - 14, y + 22, { align: 'right' });

    y += 52;

    // Payment & Logistics Information Box
    doc.setDrawColor(205, 215, 208);
    doc.setFillColor(248, 250, 247);
    doc.roundedRect(margin, y, pageW - margin * 2, 74, 6, 6, 'FD');
    doc.setTextColor(17, 108, 74);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('PAYMENT & LOGISTICS INFORMATION', margin + 12, y + 18);

    doc.setTextColor(26, 28, 25);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Payment Status: ${b.paymentStatus}`, margin + 12, y + 36);
    doc.text(`Payment Method / Ref: ${b.paymentInfo}`, margin + 12, y + 53);

    doc.text(`Transport Status: ${b.transportStatus}`, pageW / 2 + 10, y + 36);
    doc.text(`Buyer Credit Terms: ${b.buyerTerms}`, pageW / 2 + 10, y + 53);

    y += 96;

    doc.setDrawColor(205, 215, 208);
    doc.line(margin, y, pageW - margin, y);
    y += 16;

    // Seller / Farmer Acknowledgement on Left
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(1, 45, 29);
    doc.text('SELLER / FARMER ACKNOWLEDGEMENT', margin, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(65, 73, 66);
    doc.text(`Farmer: ${b.farmerName}`, margin, y + 32);
    doc.text(`Phone: ${b.farmerPhone}`, margin, y + 46);
    doc.text(`Location: ${b.farmerLocation}`, margin, y + 60);

    // Buyer Digital Handwritten Signature & Seal on Right
    if (b.includeSig && sigUrl) {
      doc.setTextColor(65, 73, 66);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('BUYER DIGITAL HANDWRITTEN SIGNATURE & SEAL', pageW - margin - 230, y + 10);
      doc.addImage(sigUrl, 'PNG', pageW - margin - 240, y + 14, 230, 75);
      doc.setDrawColor(120, 130, 125);
      doc.line(pageW - margin - 230, y + 94, pageW - margin, y + 94);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(1, 45, 29);
      doc.text(`Authorized Signatory — ${b.signatory}`, pageW - margin - 230, y + 107);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 110, 105);
      doc.text(`Digitally verified on ${nowStr}`, pageW - margin - 230, y + 119);
    }

    doc.setFontSize(8);
    doc.setTextColor(130, 140, 135);
    doc.text(
      'AgriMitra 360° • Agri Mandi AI Negotiator — Official Digitally Signed Transaction Bill',
      pageW / 2,
      doc.internal.pageSize.getHeight() - 28,
      { align: 'center' }
    );

    doc.save(`${b.billNumber}.pdf`);
    showBuyerAlert(`PDF Bill generated & downloaded: ${b.billNumber}.pdf`, 'success');
  }
}

document.addEventListener('DOMContentLoaded', initBuyerPortal);

