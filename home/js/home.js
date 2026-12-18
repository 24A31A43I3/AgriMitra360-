/* AgriMitra 360° Home. Usage: const home = AgriHome.mount(element); home.destroy();
   The UI never changes pump or settings state until the backend confirms it. */
window.AgriHome = (() => {
  'use strict';

  function mount(root, options = {}) {
    const cfg = options.config || window.AgriConfig;
    const api = options.api || window.AgriDemoApi || window.createAgriApi(cfg);
    const hooks = () => window.AgriHooks || {};
    const $ = (name) => root.querySelector(`[data-bind="${name}"]`);
    const $act = (name) => root.querySelector(`[data-act="${name}"]`);
    const set = (name, text) => { const n = $(name); if (n && n.textContent !== String(text)) n.textContent = text; };
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const events = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { signal: events.signal });

    const S = {
      user: null, fields: [], fieldId: null, status: null, fetchedAt: 0, reachable: true,
      alerts: null, activity: null, range: '7d', metric: 'moisture', detail: null,
      pumpBusy: new Set(), autoBusy: new Set(), draft: null, alive: true
    };
    const timers = {};
    const field = () => S.fields.find((f) => String(f.id) === String(S.fieldId));

    /* ---------- formatting ---------- */
    const ago = (t) => {
      const ms = Date.now() - Date.parse(t);
      if (Number.isNaN(ms)) return 'Not updated';
      if (ms < 60000) return 'Updated just now';
      if (ms < 3600000) return `Updated ${Math.floor(ms / 60000)} min ago`;
      return `Updated ${new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
    };
    const when = (t) => (Number.isNaN(Date.parse(t)) ? 'Time unknown' : new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }));
    const clock = (sec) => { const s = Math.max(0, Math.floor(sec)); const hh = Math.floor(s / 3600); return `${hh ? `${hh}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

    function toast(text, kind = 'ok') {
      if (typeof window.showToast === 'function') {
        const icon = kind === 'error' ? 'error' : kind === 'warn' ? 'warning' : 'check_circle';
        window.showToast(text, icon);
      }
    }

    /* Smoothly count from the previous value to the new one */
    function animateNumber(name, value) {
      const node = $(name);
      if (value === null) { node.textContent = '--'; delete node.dataset.value; return; }
      const from = Number(node.dataset.value || 0);
      if (node.dataset.value !== undefined && from === value) return;
      node.dataset.value = value;
      const digits = Number.isInteger(value) ? 0 : 1;
      if (reduced || document.hidden) { node.textContent = value.toFixed(digits); return; }
      const start = performance.now();
      const step = (now) => {
        if (node.dataset.value !== String(value)) return;
        const p = Math.min((now - start) / 700, 1);
        node.textContent = (from + (value - from) * (1 - (1 - p) ** 3)).toFixed(digits);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    /* ---------- derived state ---------- */
    const deviceOnline = () => S.reachable && S.status?.device?.online === true;
    const sensor = (key) => {
      const s = S.status?.sensors?.[key] || {};
      const value = num(s.value);
      const age = Date.now() - Date.parse(s.updatedAt);
      let link = 'live';
      if (value === null) link = 'none';
      else if (!S.reachable || s.online === false) link = 'offline';
      else if (!(age <= cfg.staleAfterMs)) link = 'stale';
      return { ...s, value, link };
    };
    const linkText = { live: 'Sensor online', stale: 'Stale reading', offline: 'Sensor offline', none: 'No reading' };

    const tr = (key, fallback) => (typeof window.t === 'function' ? window.t(key) : null) || fallback;

    /* ---------- rendering ---------- */
    function renderHeader() {
      const u = S.user || {}, f = field() || {};
      const hour = new Date().getHours();
      const partKey = hour < 12 ? 'goodMorning' : hour < 17 ? 'goodAfternoon' : 'goodEvening';
      const partFallback = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
      const part = tr(partKey, partFallback);
      set('greeting', u.name ? `${part}, ${u.name.split(' ')[0]}!` : `${part}!`);
      set('location', f.location || u.location || 'Location not set');
      set('crop', f.crop || 'Not set');
      set('area', num(f.areaAcres) === null ? 'Not set' : `${f.areaAcres} acres`);
      set('stage', f.growthStage || 'Not set');
      set('pump-field', f.name ? `${f.name}, ${f.pumpName || 'smart pump'}` : 'No field selected');
      set('auto-field', f.name || 'No field selected');
      const initials = (u.name || 'F').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      set('initials', initials); set('initials-sm', initials);
      const avatar = $('avatar');
      if (u.photoUrl && !avatar.querySelector('img')) {
        const img = h('img'); img.alt = ''; img.src = u.photoUrl;
        img.onerror = () => img.remove();
        avatar.append(img);
      }
    }

    function renderReadings() {
      const st = S.status || {}, w = st.weather || {}, water = st.water || {};
      const th = st.thresholds || {};

      const m = sensor('soilMoisture');
      const low = num(th.moistureLow) ?? num(st.auto?.threshold);
      const high = num(th.moistureHigh);
      let mState = ['No data', 'none'];
      if (m.value !== null) {
        if (low !== null && m.value < low) mState = ['Low moisture', 'warn'];
        else if (high !== null && m.value > high) mState = ['High moisture', 'info'];
        else if (low !== null) mState = [high !== null ? 'Optimal' : 'Above threshold', 'good'];
        else mState = ['No threshold', 'none'];
      }
      animateNumber('moisture', m.value);
      $('moisture-ring').style.strokeDashoffset = 100 - Math.min(Math.max(m.value ?? 0, 0), 100);
      set('moisture-note', low === null ? 'Threshold not set' : `Irrigation threshold ${low}%${high === null ? '' : `, high above ${high}%`}`);

      const t = sensor('soilTemperature');
      const min = num(t.optimalMin), max = num(t.optimalMax);
      let tState = [t.value === null ? 'No data' : 'Reading', 'none'];
      if (t.value !== null && min !== null && max !== null) tState = t.value < min ? ['Too cool', 'info'] : t.value > max ? ['Too warm', 'warn'] : ['Optimal', 'good'];
      animateNumber('temperature', t.value);
      $('thermo').style.height = `${Math.min(Math.max(((t.value ?? 0) / 50) * 100, 0), 100)}%`;
      set('temperature-note', min === null || max === null ? 'Optimal range not set' : `Optimal range ${min} to ${max}°C`);

      const hum = sensor('humidity');
      animateNumber('humidity', hum.value);
      const condition = w.condition || '';
      const sky = /rain|drizzle|storm|shower/i.test(condition) ? 'rain' : /cloud|overcast|mist|fog|haze/i.test(condition) ? 'cloud' : /sun|clear/i.test(condition) ? 'sun' : 'unknown';
      $('sky').dataset.sky = sky;
      set('condition', condition || 'Weather unavailable');
      set('rain-prob', num(w.rainProbability) === null ? 'Rain chance unknown' : `${w.rainProbability}% chance of rain`);

      const used = num(water.todayLiters), target = num(water.targetLiters), flow = num(water.flowLpm);
      animateNumber('water', used);
      $('tank').style.height = `${used === null ? 0 : target ? Math.min((used / target) * 100, 100) : used ? 55 : 0}%`;
      set('water-note', [
        flow === null ? 'Flow unknown' : `${flow} L/min`,
        num(water.runtimeTodaySec) === null ? null : `pump ran ${Math.round(water.runtimeTodaySec / 60)} min`,
        target ? `${Math.round(((used || 0) / target) * 100)}% of ${target} L target` : null
      ].filter(Boolean).join(', '));

      const waterLink = used === null ? 'none' : deviceOnline() ? 'live' : 'offline';
      const humState = hum.value === null ? ['No data', 'none'] : [sky === 'unknown' ? 'Reading' : condition, sky === 'rain' ? 'info' : 'good'];
      const waterState = st.pump?.on === true ? ['Pump on', 'good'] : st.pump?.on === false ? ['Pump off', 'none'] : ['No data', 'none'];
      [['moisture', m.link, mState, m.updatedAt], ['temperature', t.link, tState, t.updatedAt], ['humidity', hum.link, humState, hum.updatedAt], ['water', waterLink, waterState, water.updatedAt]]
        .forEach(([key, link, [label, tone], time]) => {
          const chip = $(`${key}-state`);
          chip.textContent = link === 'stale' || link === 'offline' ? 'Last known' : label;
          chip.dataset.tone = link === 'stale' || link === 'offline' ? 'warn' : tone;
          const conn = $(`${key}-conn`);
          conn.textContent = linkText[link]; conn.dataset.link = link;
          set(`${key}-time`, time ? ago(time) : 'Not updated');
          root.querySelector(`[data-card="${key}"]`).classList.toggle('is-stale', link !== 'live');
        });
    }

    function renderPump() {
      const st = S.status || {}, p = st.pump || {};
      const known = typeof p.on === 'boolean';
      const online = deviceOnline();
      const busy = S.pumpBusy.has(S.fieldId);
      const autoRunning = p.on === true && p.source === 'auto';

      const device = $('device');
      device.dataset.state = !S.status ? 'unknown' : online ? 'online' : 'offline';
      device.textContent = !S.reachable ? 'Cannot reach server' : !S.status ? 'Checking smart pump' : online ? tr('homePumpOnline', 'Smart pump online') : tr('homePumpOffline', 'Smart pump offline');
      set('device-short', !S.status ? '--' : online ? 'Online' : 'Offline');

      $('rig').dataset.on = String(p.on === true && online);
      set('mode', autoRunning ? 'Auto run in progress' : st.auto?.enabled ? tr('homeAutoMode', 'Auto mode armed') : tr('homeManualMode', 'Manual mode'));
      const flow = num(st.water?.flowLpm);
      set('flow', flow === null ? '--' : `${flow} L/min`);
      set('cutoff', num(p.maxRuntimeSec) === null ? 'Not reported' : `${Math.round(p.maxRuntimeSec / 60)} min`);

      const btn = $act('pump');
      btn.dataset.action = p.on ? 'stop' : 'start';
      btn.classList.toggle('is-busy', busy);
      // Stop stays available when offline so the farmer can always try to shut water off
      btn.disabled = busy || !known || (!p.on && !online);
      set('pump-label', busy ? 'WAITING FOR DEVICE' : p.on ? tr('homeStopPump', 'STOP PUMP') : tr('homeStartPump', 'START PUMP'));
      set('pump-hint', busy ? 'Command sent. Waiting for the device to confirm.'
        : !S.status ? 'Waiting for pump status'
        : !known ? 'Pump status not reported'
        : !online ? (p.on ? 'Connection lost while the pump was on. Check the pump at the field.' : 'The pump cannot be started while it is offline.')
        : autoRunning ? 'Started by auto-irrigation. You can stop it at any time.'
        : p.on ? 'Water is flowing. The safety cutoff is enforced by the device.' : 'Pump is off.');
      renderRuntime();
    }

    function renderRuntime() {
      const p = S.status?.pump || {};
      let sec = num(p.runtimeSec);
      if (p.on && deviceOnline()) {
        if (p.startedAt) sec = (Date.now() - Date.parse(p.startedAt)) / 1000;
        else if (sec !== null) sec += (Date.now() - S.fetchedAt) / 1000;
      }
      set('runtime', !p.on ? '00:00' : sec === null || Number.isNaN(sec) ? '--' : clock(sec));
      $('cutbar').style.width = p.on && p.maxRuntimeSec && sec ? `${Math.min((sec / p.maxRuntimeSec) * 100, 100)}%` : '0';
    }

    function renderAuto() {
      const st = S.status || {}, a = st.auto || {}, shield = a.rainShield || {};
      const m = sensor('soilMoisture');
      const busy = S.autoBusy.has(S.fieldId);
      const sw = $act('auto');
      sw.setAttribute('aria-checked', String(a.enabled === true));
      sw.classList.toggle('is-busy', busy);
      sw.disabled = busy || !S.reachable || typeof a.enabled !== 'boolean';

      // Explanation: prefer the backend's own reason; otherwise describe known facts only
      let reason = a.reason, state = a.state || (a.enabled ? 'waiting' : 'disabled');
      if (!S.status) { reason = 'Waiting for irrigation status'; state = 'unknown'; }
      else if (!deviceOnline()) { reason = 'Device is offline, so auto-irrigation status cannot be verified.'; state = 'disabled'; }
      else if (!reason) {
        if (!a.enabled) reason = 'Disabled. Turn the switch on to let the system water automatically.';
        else if (st.pump?.on && st.pump?.source === 'auto') { reason = 'Running: automatic irrigation is in progress.'; state = 'running'; }
        else if (shield.irrigationPermitted === false) reason = 'Waiting: the system is not permitting irrigation right now.';
        else if (m.link !== 'live') reason = 'Waiting for a fresh moisture reading.';
        else if (m.value >= a.threshold) reason = `Waiting: moisture ${m.value}% is not below the ${a.threshold}% threshold.`;
        else reason = 'Moisture is below the threshold. Waiting for the controller to confirm.';
      }
      const r = $('auto-reason');
      r.textContent = reason; r.dataset.state = state;

      const slider = $act('threshold');
      const value = S.draft ?? num(a.threshold);
      slider.min = num(a.min) ?? 0; slider.max = num(a.max) ?? 100;
      slider.disabled = value === null || busy || !S.reachable;
      if (value !== null) slider.value = value;
      slider.style.setProperty('--p', `${value === null ? 0 : ((value - slider.min) / (slider.max - slider.min || 1)) * 100}%`);
      set('threshold', value === null ? '--' : `${value}%`);
      root.querySelectorAll('[data-step]').forEach((b) => { b.disabled = slider.disabled; });
      const save = $act('save');
      save.hidden = S.draft === null || S.draft === a.threshold;
      save.disabled = busy;
      save.textContent = busy ? 'Saving' : 'Save threshold';
      set('auto-moisture', m.value === null ? '--' : `${m.value}%${m.link === 'live' ? '' : ' (last known)'}`);

      const active = S.reachable ? shield.active : undefined;
      $('shield').dataset.state = active === true ? 'active' : active === false ? 'inactive' : 'unknown';
      set('shield-title', `Rain Forecast Shield: ${active === true ? 'ACTIVE' : active === false ? 'INACTIVE' : 'status not reported'}`);
      set('shield-msg', shield.message || (S.status ? 'No forecast message from the weather service.' : 'No forecast received yet.'));
      set('shield-meta', [
        st.weather?.rainWindow ? `Rain window: ${st.weather.rainWindow}` : null,
        shield.irrigationPermitted === true ? 'Auto-irrigation permitted' : shield.irrigationPermitted === false ? 'Auto-irrigation not permitted' : null
      ].filter(Boolean).join('. '));
      set('auto-last', a.lastActivity ? `${a.lastActivity.label || 'Irrigation'}, ${when(a.lastActivity.at)}` : 'No record');
    }

    const safeImage = (url) => typeof url === 'string' && /^(https?:\/\/|\/|data:image\/|assets\/)/i.test(url);

    function renderAlerts() {
      const box = $('alerts');
      const list = S.alerts;
      const rank = { critical: 4, high: 3, moderate: 2, low: 1 };
      const count = $('notif-count');
      if (count) {
        count.hidden = !list?.length;
        count.textContent = list?.length || '';
      }
      if (list === null) return box.replaceChildren(h('p', 'am-empty', 'AI Doctor alerts are unavailable right now.'));
      if (!list.length) {
        const ok = h('div', 'am-healthy');
        ok.append(h('strong', '', 'No disease alerts for this field'), h('p', '', 'Scan a leaf in AI Doctor whenever you notice spots or discolouration.'));
        const b = h('button', 'am-btn', 'Open AI Doctor'); b.type = 'button';
        b.onclick = () => go(cfg.routes.aiDoctor);
        ok.append(b);
        return box.replaceChildren(ok);
      }
      const sorted = [...list].sort((a, b) => (rank[b.risk] || 0) - (rank[a.risk] || 0));
      box.replaceChildren(...sorted.map((al, i) => {
        const risk = rank[al.risk] ? al.risk : 'unknown';
        const card = h('article', `am-alert am-alert--${risk}${i === 0 ? ' am-alert--lead' : ''}`);
        const pic = h('div', 'am-alert__img');
        if (safeImage(al.imageUrl)) { const img = h('img'); img.src = al.imageUrl; img.alt = `${al.crop || 'Crop'} photo`; img.loading = 'lazy'; img.onerror = () => img.remove(); pic.append(img); }
        const body = h('div');
        const confidence = num(al.confidence);
        body.append(
          h('span', 'am-risk', risk === 'unknown' ? 'Risk not rated' : `${risk[0].toUpperCase()}${risk.slice(1)} risk`),
          h('h3', '', al.disease ? `Possible ${al.disease}${al.crop ? ` in ${al.crop}` : ''}` : `${al.crop || 'Crop'} needs a check`),
          h('p', 'am-alert__meta', [confidence === null ? null : `${Math.round(confidence <= 1 ? confidence * 100 : confidence)}% confidence`, al.detectedAt ? `detected ${when(al.detectedAt)}` : null].filter(Boolean).join(', '))
        );
        if (al.nextStep) body.append(h('p', '', al.nextStep));
        const b = h('button', 'am-btn', 'View AI Diagnosis'); b.type = 'button';
        b.onclick = () => (hooks().openDiagnosis ? hooks().openDiagnosis(al) : go(`${cfg.routes.aiDoctor}?id=${encodeURIComponent(al.id)}`));
        body.append(b);
        card.append(pic, body);
        return card;
      }));
    }

    function renderActivity() {
      const list = $('activity');
      const icons = { pump_start: 'power', pump_stop: 'power', auto_irrigation: 'drop', threshold: 'shield', ai_analysis: 'scan', device: 'leaf', sensor_alert: 'bell' };
      if (!S.activity?.length) return list.replaceChildren(h('li', 'am-empty', S.activity === null ? 'Activity is unavailable right now.' : 'No activity recorded yet.'));
      list.replaceChildren(...[...S.activity].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 12).map((ev) => {
        const li = h('li'); li.dataset.status = ev.status || 'info';
        const dot = h('span', 'am-dot');
        dot.innerHTML = `<svg class="am-icon" aria-hidden="true"><use href="#am-${icons[ev.type] || 'leaf'}"/></svg>`; // fixed icon names only
        const body = h('div');
        const tag = { success: 'Done', warning: 'Warning', error: 'Failed', info: '' }[ev.status] || '';
        body.append(h('strong', '', ev.title || 'Farm event'), h('time', '', [when(ev.at), tag].filter(Boolean).join(', ')));
        li.append(dot, body);
        return li;
      }));
    }

    const render = () => { renderHeader(); renderReadings(); renderPump(); renderAuto(); };

    /* ---------- charts ---------- */
    const METRICS = {
      moisture: { title: 'Soil moisture history', y: 'Moisture %', series: [['soilMoisture', 'Soil moisture', '%', '#16865a']] },
      temperature: { title: 'Soil temperature history', y: '°C', series: [['soilTemperature', 'Soil temperature', '°C', '#d97706']] },
      humidity: { title: 'Air humidity history', y: 'Humidity %', series: [['humidity', 'Humidity', '%', '#2780b8']] },
      climate: { y: '°C and %', series: [['soilTemperature', 'Soil temperature', '°C', '#d97706'], ['humidity', 'Humidity', '%', '#2780b8']] },
      water: { title: 'Water consumption history', y: 'Litres', type: 'bar', series: [['water', 'Water used', 'L', '#2780b8']] },
      runtime: { y: 'Minutes', type: 'bar', series: [['runtime', 'Pump runtime', 'min', '#16865a']] },
      irrigation: { y: 'Count', type: 'bar', series: [['irrigation', 'Irrigations', 'times', '#14532d']] }
    };
    async function drawChart(box, metric) {
      const id = S.fieldId, range = S.range;
      if (!id) return window.AgriChart.message(box, 'No field selected.');
      const token = (box.dataset.token = `${id}|${range}|${metric}`);
      window.AgriChart.message(box, 'Loading history');
      try {
        const data = await api.getHistory(id, range);
        if (!S.alive || box.dataset.token !== token) return;
        const m = METRICS[metric];
        window.AgriChart.draw(box, { range, type: m.type, yLabel: m.y, series: m.series.map(([key, name, unit, color]) => ({ name, unit, color, points: data[key] || [] })) });
      } catch (e) {
        if (box.dataset.token === token) window.AgriChart.message(box, `History could not be loaded. ${e.message}`);
      }
    }
    function drawCharts() {
      root.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === S.range)));
      root.querySelectorAll('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metric === S.metric)));
      drawChart($('chart'), S.metric);
      if (S.detail) drawChart($('detail-chart'), S.detail);
    }

    /* ---------- loading ---------- */
    let statusSeq = 0;
    async function loadStatus() {
      const id = S.fieldId, seq = ++statusSeq;
      if (!id) return;
      try {
        const status = await api.getStatus(id);
        if (!S.alive || id !== S.fieldId || seq !== statusSeq) return; // ignore late replies
        S.status = status; S.fetchedAt = Date.now(); S.reachable = true;
        banner('');
      } catch (e) {
        if (!S.alive || id !== S.fieldId || seq !== statusSeq) return;
        S.reachable = false;
        banner(e.status === 401 ? 'Your session has expired. Please sign in again.' : 'Cannot reach the farm server. Readings shown may be out of date. Retrying.');
      }
      root.classList.remove('am-loading');
      render();
    }
    async function loadLists() {
      const id = S.fieldId;
      if (!id) return;
      const [alerts, activity] = await Promise.allSettled([api.getAlerts(id), api.getActivity(id)]);
      if (!S.alive || id !== S.fieldId) return;
      const list = (r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : null);
      S.alerts = list(alerts); S.activity = list(activity);
      renderAlerts(); renderActivity();
    }
    function banner(text) { const b = $('banner'); b.hidden = !text; b.textContent = text; }

    function selectField(id) {
      S.fieldId = id; S.status = null; S.draft = null; S.alerts = []; S.activity = [];
      $('confirm').open && $('confirm').close('no'); // never confirm an action for another field
      root.querySelectorAll('[data-value]').forEach((n) => delete n.dataset.value);
      root.classList.add('am-loading');
      try { localStorage.setItem('am-field', id); } catch (_) { /* storage blocked */ }
      $('alerts').replaceChildren(h('p', 'am-empty', 'Loading alerts'));
      $('activity').replaceChildren(h('li', 'am-empty', 'Loading activity'));
      render(); loadStatus(); loadLists(); drawCharts();
    }

    async function start() {
      try {
        const [user, fields] = await Promise.all([api.getUser(), api.getFields()]);
        if (!S.alive) return;
        S.user = user; S.fields = Array.isArray(fields) ? fields : [];
      } catch (e) {
        if (!S.alive) return;
        root.classList.remove('am-loading');
        banner(e.status === 401 ? 'Please sign in to see your farm.' : 'Your farm could not be loaded. Retrying shortly.');
        window.AgriChart.message($('chart'), 'No data yet.');
        renderActivity(); S.alerts = null; renderAlerts();
        timers.retry = setTimeout(start, 10000);
        return;
      }
      if (!S.fields.length) { root.classList.remove('am-loading'); renderHeader(); banner('No fields yet. Add a field to start monitoring.'); return; }
      $act('field').replaceChildren(...S.fields.map((f) => new Option(f.name, f.id)));
      let saved = null;
      try { saved = localStorage.getItem('am-field'); } catch (_) { /* storage blocked */ }
      const id = String((S.fields.find((f) => String(f.id) === saved) || S.fields[0]).id);
      $act('field').value = id;
      selectField(id);
    }

    /* ---------- confirmation ---------- */
    function confirmAction(title, text, yes) {
      const d = $('confirm');
      if (d.open) return Promise.resolve(false);
      set('confirm-title', title); set('confirm-text', text);
      d.querySelector('[data-confirm="yes"]').textContent = yes;
      d.returnValue = 'no';
      d.showModal();
      return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true }));
    }

    /* ---------- pump ---------- */
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    async function togglePump(wanted) {
      const id = S.fieldId, f = field(), p = S.status?.pump;
      if (!f || typeof p?.on !== 'boolean' || S.pumpBusy.has(id)) return;
      const want = wanted ?? !p.on;
      if (want === p.on) return toast(`The pump is already ${p.on ? 'on' : 'off'}.`, 'warn');
      if (want && !deviceOnline()) return toast('The pump is offline and cannot be started.', 'error');
      const verb = want ? 'start' : 'stop';
      const autoNote = want && S.status.auto?.enabled ? ' Auto-irrigation is also on; your system decides how the two interact.' : '';
      if (!(await confirmAction(`${want ? 'Start' : 'Stop'} the pump?`, `This will ${verb} the pump for ${f.name}.${autoNote}`, `${want ? 'Start' : 'Stop'} pump`))) return;
      // Conditions may have changed while the dialog was open
      if (id !== S.fieldId || S.pumpBusy.has(id) || S.status?.pump?.on === want || (want && !deviceOnline())) return toast('Pump status changed. Nothing was sent.', 'warn');

      S.pumpBusy.add(id); renderPump();
      let confirmed = false, rejected = null;
      try {
        const res = await api.sendPump(id, verb);
        if (res.success === false) rejected = res.message || 'The command was rejected.';
        else if (res.confirmed === true) confirmed = true;
      } catch (e) {
        // A 4xx means the server refused. Anything else leaves the outcome unknown, so keep checking.
        if (e.status >= 400 && e.status < 500) rejected = e.message;
      }
      const deadline = Date.now() + cfg.confirmTimeoutMs;
      while (S.alive && !confirmed && !rejected && Date.now() < deadline) {
        await wait(1500);
        try { const s = await api.getStatus(id); confirmed = s.device?.online === true && s.pump?.on === want; } catch (_) { /* retry */ }
      }
      S.pumpBusy.delete(id);
      if (!S.alive) return;
      if (confirmed) toast(`${f.name}: pump ${want ? 'started' : 'stopped'}.`);
      else toast(`${f.name}: ${rejected || `the device did not confirm the ${verb} command. Check the pump before trying again.`}`, 'error');
      await loadStatus(); renderPump(); loadLists();
    }

    /* ---------- auto-irrigation settings ---------- */
    async function saveAuto(changes, successText) {
      const id = S.fieldId;
      if (S.autoBusy.has(id)) return;
      S.autoBusy.add(id); renderAuto();
      try {
        const res = await api.saveAuto(id, changes);
        if (res.success === false) throw new Error(res.message || 'The change was rejected.');
        const fresh = await api.getStatus(id);
        const ok = Object.entries(changes).every(([k, v]) => fresh.auto?.[k] === v);
        if (!ok) throw new Error('The server has not applied the change yet.');
        if (id === S.fieldId) { statusSeq += 1; S.status = fresh; S.fetchedAt = Date.now(); if ('threshold' in changes) S.draft = null; }
        toast(successText);
      } catch (e) {
        toast(`Not saved. ${e.message}`, 'error');
      }
      S.autoBusy.delete(id);
      if (S.alive) { render(); loadLists(); }
    }
    function draftThreshold(v) {
      const slider = $act('threshold');
      S.draft = Math.min(Math.max(Math.round(v), Number(slider.min)), Number(slider.max));
      renderAuto();
    }

    /* ---------- header: navigation, voice, narration ---------- */
    function go(url) { if (!url) return; if (hooks().navigate) hooks().navigate(url); else window.location.assign(url); }
    const summary = () => {
      const f = field(), m = sensor('soilMoisture'), t = sensor('soilTemperature'), hm = sensor('humidity');
      if (!f) return 'No field is selected.';
      const say = (name, s, unit) => (s.value === null ? `${name} is unavailable.` : `${name} is ${s.value} ${unit}${s.link === 'live' ? '' : ', last known reading'}.`);
      const pump = !deviceOnline() ? 'The pump is offline.' : S.status.pump?.on ? 'The pump is running.' : 'The pump is off.';
      return `${f.name}. ${say('Soil moisture', m, 'percent')} ${say('Soil temperature', t, 'degrees Celsius')} ${say('Humidity', hm, 'percent')} ${pump}`;
    };
    function narrate() {
      const lang = $act('language').value;
      if (hooks().narrate) return hooks().narrate(summary(), lang);
      if (!('speechSynthesis' in window)) return toast('Narration is not supported in this browser.', 'warn');
      if (speechSynthesis.speaking) { speechSynthesis.cancel(); $act('narrate').setAttribute('aria-pressed', 'false'); return; }
      const u = new SpeechSynthesisUtterance(summary());
      u.lang = 'en-IN'; // the built-in summary is written in English
      u.onend = u.onerror = () => $act('narrate').setAttribute('aria-pressed', 'false');
      $act('narrate').setAttribute('aria-pressed', 'true');
      speechSynthesis.speak(u);
    }
    function voice() {
      if (hooks().voiceCommand) return hooks().voiceCommand();
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Rec) return toast('Voice commands are not supported in this browser.', 'warn');
      const rec = new Rec();
      rec.lang = 'en-IN';
      const btn = $act('voice');
      rec.onstart = () => { btn.setAttribute('aria-pressed', 'true'); toast('Listening: say "start pump", "stop pump", "read status" or "AI doctor".'); };
      rec.onend = () => btn.setAttribute('aria-pressed', 'false');
      rec.onerror = () => toast('Voice command was not heard. Check microphone permission.', 'warn');
      rec.onresult = (e) => {
        const said = e.results[0][0].transcript.toLowerCase();
        if (/\b(stop|off)\b.*\b(pump|motor)\b|\b(pump|motor)\b.*\b(stop|off)\b/.test(said)) togglePump(false); // still asks to confirm
        else if (/\b(start|on)\b.*\b(pump|motor)\b|\b(pump|motor)\b.*\b(start|on)\b/.test(said)) togglePump(true);
        else if (/status|moisture|read/.test(said)) narrate();
        else if (/doctor|disease/.test(said)) go(cfg.routes.aiDoctor);
        else toast(`Command not recognised: "${said}"`, 'warn');
      };
      rec.start();
    }
    function toggleNotifications() {
      const panel = $('notif-panel');
      if (!panel) return;
      const open = panel.hidden;
      panel.hidden = !open;
      $act('notifications')?.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const items = (S.alerts || []).map((a) => h('p', '', `${a.disease || 'Crop check'}${a.crop ? ` in ${a.crop}` : ''}: ${a.risk || 'unrated'} risk`));
      panel.replaceChildren(h('h3', '', 'Alerts for this field'), ...(items.length ? items : [h('p', '', S.alerts === null ? 'Alerts are unavailable.' : 'No new alerts.')]));
    }

    /* ---------- events ---------- */
    const navEl = $('nav');
    if (navEl) {
      navEl.replaceChildren(...cfg.nav.map((item) => {
        const a = h('a', '', item.label); a.href = item.href; a.dataset.href = item.href;
        if (item.active) a.setAttribute('aria-current', 'page');
        return a;
      }));
    }
    const allActivityBtn = $act('all-activity');
    if (allActivityBtn) allActivityBtn.hidden = !cfg.routes.activity;
    let language = 'en-IN';
    try { language = localStorage.getItem('am-lang') || language; } catch (_) { /* storage blocked */ }
    const langSelect = $act('language');
    if (langSelect) langSelect.value = language;

    on(root, 'click', (e) => {
      const link = e.target.closest('a[data-href], a[data-route]');
      if (link && hooks().navigate) { e.preventDefault(); return hooks().navigate(link.dataset.href || cfg.routes[link.dataset.route]); }
      const t = e.target.closest('button');
      if (!t) return;
      const act = t.dataset.act;
      if (t.dataset.range) { S.range = t.dataset.range; drawCharts(); }
      else if (t.dataset.metric) { S.metric = t.dataset.metric; drawCharts(); }
      else if (t.dataset.step) draftThreshold(Number($act('threshold').value) + Number(t.dataset.step));
      else if (t.dataset.confirm) $('confirm').close(t.dataset.confirm);
      else if (t.dataset.detail) { S.detail = t.dataset.detail; set('detail-title', METRICS[S.detail].title); $('detail').showModal(); drawCharts(); }
      else if (act === 'close-detail') $('detail').close();
      else if (act === 'pump') togglePump();
      else if (act === 'save') saveAuto({ threshold: S.draft }, `Threshold saved at ${S.draft}%.`);
      else if (act === 'auto') {
        const enable = !S.status.auto.enabled, id = S.fieldId;
        confirmAction(`Turn auto-irrigation ${enable ? 'on' : 'off'}?`, enable ? `The system may start the pump for ${field().name} when its conditions are met.` : `${field().name} will need to be watered manually.`, `Turn ${enable ? 'on' : 'off'}`)
          .then((yes) => yes && id === S.fieldId && saveAuto({ enabled: enable }, `Auto-irrigation turned ${enable ? 'on' : 'off'}.`));
      }
      else if (act === 'voice') voice();
      else if (act === 'narrate') narrate();
      else if (act === 'notifications') toggleNotifications();
      else if (act === 'cart') go(cfg.routes.cart);
      else if (act === 'profile') go(cfg.routes.profile);
      else if (act === 'all-activity') go(cfg.routes.activity);
      else if (act === 'menu') t.setAttribute('aria-expanded', String(root.classList.toggle('am-menu-open')));
    });
    on(root, 'input', (e) => { if (e.target.dataset.act === 'threshold') draftThreshold(Number(e.target.value)); });
    on(root, 'change', (e) => {
      if (e.target.dataset.act === 'field') selectField(e.target.value);
      if (e.target.dataset.act === 'language') {
        try { localStorage.setItem('am-lang', e.target.value); } catch (_) { /* storage blocked */ }
        hooks().setLanguage?.(e.target.value);
      }
    });
    on($('detail'), 'close', () => { S.detail = null; });
    let resize;
    on(window, 'resize', () => { clearTimeout(resize); resize = setTimeout(drawCharts, 250); });

    /* ---------- live updates ---------- */
    async function poll() {
      if (!document.hidden && !S.pumpBusy.has(S.fieldId) && !S.autoBusy.has(S.fieldId)) await loadStatus();
      if (S.alive) timers.status = setTimeout(poll, cfg.pollMs);
    }
    timers.status = setTimeout(poll, cfg.pollMs);
    timers.lists = setInterval(() => { if (!document.hidden) loadLists(); }, cfg.listPollMs);
    timers.tick = setInterval(renderRuntime, 1000);
    let lastChartRefresh = 0;
    const unsubscribe = api.subscribe ? api.subscribe((msg) => {
      if (String(msg?.fieldId) === String(S.fieldId)) {
        loadStatus();
        loadLists();
        const now = Date.now();
        if (now - lastChartRefresh >= 4000) {
          lastChartRefresh = now;
          drawCharts();
        }
      }
    }) : () => {};

    start();

    return {
      refresh: () => { loadStatus(); loadLists(); },
      destroy() {
        S.alive = false;
        events.abort(); unsubscribe();
        clearTimeout(timers.status); clearTimeout(timers.retry); clearInterval(timers.lists); clearInterval(timers.tick);
        window.speechSynthesis?.cancel();
      }
    };
  }
  return { mount };
})();
