/* Live Adapter connecting AgriHome UI to AgriMitra AppState, IoT & Backend */
window.createAgriApi = function createAgriApi() {
  const getState = () => window.AppState || { profile: {}, fields: [], recentScans: [], notifications: [] };
  const findField = (id) => {
    const st = getState();
    return (st.fields || []).find((f) => String(f.id) === String(id)) || (st.fields || [])[0] || null;
  };

  function aggregateTelemetryHistory(entries, range, flowLpm = 12, liveField = null) {
    const list = Array.isArray(entries) ? [...entries] : [];
    list.sort((a, b) => new Date(a.createdAt || a.t || 0) - new Date(b.createdAt || b.t || 0));

    // Append current live reading if hardware is connected and newer than last stored point
    const st = getState();
    const hasLive = Boolean(st.iotConnected || st.unoConnected || st.hasRealTelemetry);
    if (hasLive && liveField && Number.isFinite(Number(liveField.moisture))) {
      const lastTs = list.length ? new Date(list[list.length - 1].createdAt || 0).getTime() : 0;
      if (Date.now() - lastTs > 2000) {
        list.push({
          soilPercent: Number(liveField.moisture),
          temperature: Number(liveField.temp),
          humidity: Number(liveField.humidity),
          pump: liveField.pumpState ? 'ON' : 'OFF',
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (!list.length) {
      return { soilMoisture: [], soilTemperature: [], humidity: [], water: [], runtime: [], irrigation: [] };
    }

    // Downsample line series cleanly if there are many points (> 48) so SVG stays crisp
    const step = list.length > 48 ? Math.ceil(list.length / 48) : 1;
    const sampled = list.filter((_, idx) => idx % step === 0 || idx === list.length - 1);

    const soilMoisture = [];
    const soilTemperature = [];
    const humidity = [];
    sampled.forEach((e) => {
      const ts = new Date(e.createdAt || Date.now()).toISOString();
      if (Number.isFinite(Number(e.soilPercent))) soilMoisture.push({ t: ts, v: Math.round(Number(e.soilPercent) * 10) / 10 });
      if (Number.isFinite(Number(e.temperature))) soilTemperature.push({ t: ts, v: Math.round(Number(e.temperature) * 10) / 10 });
      if (Number.isFinite(Number(e.humidity))) humidity.push({ t: ts, v: Math.round(Number(e.humidity) * 10) / 10 });
    });

    // Aggregate water, pump runtime, and irrigation cycle counts by hour (today) or day (7d/30d)
    const buckets = new Map();
    const bucketKeyFor = (d) => {
      const dt = new Date(d);
      if (range === 'today') {
        dt.setMinutes(0, 0, 0);
      } else {
        dt.setHours(12, 0, 0, 0);
      }
      return dt.toISOString();
    };

    let prevPump = 'OFF';
    for (let i = 0; i < list.length; i += 1) {
      const e = list[i];
      const tsMs = new Date(e.createdAt || Date.now()).getTime();
      const key = bucketKeyFor(tsMs);
      if (!buckets.has(key)) buckets.set(key, { water: 0, runtime: 0, irrigation: 0 });
      const b = buckets.get(key);

      const pumpOn = String(e.pump || '').toUpperCase() === 'ON';
      if (pumpOn) {
        const nextMs = i + 1 < list.length ? new Date(list[i + 1].createdAt || tsMs).getTime() : tsMs + 2500;
        const deltaMin = Math.max(0.04, Math.min(5, (nextMs - tsMs) / 60000));
        b.runtime += deltaMin;
        b.water += deltaMin * flowLpm;
      }
      if (pumpOn && prevPump !== 'ON') {
        b.irrigation += 1;
      }
      prevPump = pumpOn ? 'ON' : 'OFF';
    }

    const water = [];
    const runtime = [];
    const irrigation = [];
    Array.from(buckets.entries())
      .sort((a, b) => Date.parse(a[0]) - Date.parse(b[0]))
      .forEach(([t, b]) => {
        water.push({ t, v: Math.round(b.water * 10) / 10 });
        runtime.push({ t, v: Math.round(b.runtime * 10) / 10 });
        irrigation.push({ t, v: b.irrigation });
      });

    return { soilMoisture, soilTemperature, humidity, water, runtime, irrigation };
  }

  return {
    getUser: async () => {
      const p = getState().profile || {};
      return {
        name: p.name || 'Farmer',
        location: p.area || p.location || 'Karnal, Haryana',
        photoUrl: p.photoUrl || null,
      };
    },

    getFields: async () => {
      const st = getState();
      const loc = st.profile?.area || st.profile?.location || 'Karnal, Haryana';
      return (st.fields || []).map((f) => ({
        id: f.id,
        name: f.name,
        location: loc,
        crop: f.crop || 'Cotton',
        areaAcres: Number(f.acres || st.profile?.landSize || 5),
        growthStage: f.stage || 'Flowering Stage',
        pumpName: 'ESP32 Drip Pump',
      }));
    },

    getStatus: async (id) => {
      const f = findField(id);
      if (!f) {
        return { device: { online: false }, sensors: {}, pump: { on: false }, auto: { enabled: false } };
      }
      const nowIso = new Date().toISOString();
      const rainActive = Boolean(f.rainForecast);
      const isDevOnline = f.hardwareOnline !== undefined ? Boolean(f.hardwareOnline) : false;
      const isSensOnline = f.unoConnected !== undefined ? Boolean(f.unoConnected) : isDevOnline;
      const showNullSensors = isDevOnline && f.hasRealTelemetry === false;

      const moisture = showNullSensors ? null : Number(f.moisture ?? 45);
      const temp = showNullSensors ? null : Number(f.temp ?? 29);
      const humidity = showNullSensors ? null : Number(f.humidity ?? 64);
      const threshold = Number(f.autoThreshold ?? 35);
      const autoEnabled = Boolean(f.autoEnabled);
      const pumpOn = Boolean(f.pumpState);

      let autoState = 'disabled';
      let autoReason = 'Auto-irrigation is switched off. Control pump manually or enable automation.';
      if (autoEnabled) {
        if (rainActive) {
          autoState = 'waiting';
          autoReason = 'Paused by Rain Forecast Shield — rain expected soon.';
        } else if (moisture !== null && moisture < threshold) {
          autoState = 'running';
          autoReason = `Moisture (${moisture}%) is below ${threshold}% threshold — auto-watering active.`;
        } else {
          autoState = 'waiting';
          autoReason = moisture !== null
            ? `Monitoring soil moisture (${moisture}%). Will start below ${threshold}%.`
            : 'Waiting for live soil moisture reading from Arduino UNO.';
        }
      }

      return {
        device: { online: isDevOnline },
        sensors: {
          soilMoisture: { value: moisture, updatedAt: nowIso, online: isSensOnline },
          soilTemperature: { value: temp, updatedAt: nowIso, online: isSensOnline, optimalMin: 20, optimalMax: 32 },
          humidity: { value: humidity, updatedAt: nowIso, online: isSensOnline },
        },
        thresholds: { moistureLow: threshold, moistureHigh: 75 },
        weather: {
          condition: f.weatherDesc || (rainActive ? 'Light Rain Expected' : 'Partly Cloudy'),
          rainProbability: rainActive ? 72 : 12,
          rainWindow: rainActive ? 'Next 4 hours' : 'Clear next 24h',
        },
        water: {
          todayLiters: Math.round(Number(f.waterUsedToday || 0)),
          flowLpm: pumpOn ? 42 : 0,
          targetLiters: 600,
          runtimeTodaySec: Math.round(Number(f.waterUsedToday || 0) * 1.4),
          updatedAt: nowIso,
        },
        pump: {
          on: pumpOn,
          startedAt: pumpOn ? nowIso : null,
          runtimeSec: pumpOn ? 180 : 0,
          maxRuntimeSec: 3600,
          source: autoEnabled && autoState === 'running' ? 'auto' : 'manual',
        },
        auto: {
          enabled: autoEnabled,
          threshold,
          min: 20,
          max: 70,
          reason: autoReason,
          state: autoState,
          rainShield: {
            active: rainActive,
            irrigationPermitted: !rainActive,
            message: rainActive
              ? 'Rain predicted soon — irrigation deferred to save water and prevent waterlogging.'
              : 'No heavy rain forecast. Irrigation permitted when moisture drops.',
          },
          lastActivity: {
            label: pumpOn ? 'Pump running' : 'Idle & ready',
            at: nowIso,
          },
        },
      };
    },

    sendPump: async (id, action) => {
      const turnOn = action === 'start';
      if (window.toggleFieldPump) {
        window.toggleFieldPump(id, turnOn);
      } else if (window.AgriMitraAPI?.iot) {
        await window.AgriMitraAPI.iot.sendControl(turnOn ? 'PUMP_ON' : 'PUMP_OFF');
      }
      return { success: true, confirmed: true };
    },

    saveAuto: async (id, changes) => {
      const f = findField(id);
      if (f) {
        if (typeof changes.enabled === 'boolean') f.autoEnabled = changes.enabled;
        if (typeof changes.threshold === 'number') {
          f.autoThreshold = changes.threshold;
          if (window.AgriMitraIoT?.setAutoThreshold) {
            window.AgriMitraIoT.setAutoThreshold(changes.threshold, id);
          }
        }
        if (window.saveState) window.saveState();
      }
      if (window.AgriMitraAPI?.iot?.updateConfig) {
        const cfgPayload = {};
        if (typeof changes.enabled === 'boolean') cfgPayload.controlMode = changes.enabled ? 'AUTO' : 'MANUAL';
        if (typeof changes.threshold === 'number') cfgPayload.threshold = changes.threshold;
        if (typeof changes.rainForecast === 'boolean') cfgPayload.rainForecast = changes.rainForecast;
        await window.AgriMitraAPI.iot.updateConfig(cfgPayload).catch(() => {});
      }
      return { success: true };
    },

    getAlerts: async () => {
      const scans = getState().recentScans || [];
      return scans.slice(0, 4).map((s) => ({
        id: s.diseaseId || s.id,
        crop: s.crop || 'Cotton',
        disease: s.condition || 'Leaf Scan',
        confidence: parseFloat(s.confidence) || 96,
        risk: (s.status || '').toLowerCase().includes('optimal') ? 'low' : 'high',
        detectedAt: new Date().toISOString(),
        nextStep: (s.status || '').toLowerCase().includes('optimal')
          ? 'Continue regular monitoring.'
          : 'Inspect AI Crop Doctor prescription.',
        imageUrl: s.image || '',
      }));
    },

    getActivity: async () => {
      const notifs = getState().notifications || [];
      const now = Date.now();
      return notifs.slice(0, 8).map((n, idx) => ({
        type: (n.title || '').toLowerCase().includes('irrigation') ? 'auto_irrigation' : 'sensor_alert',
        title: `${n.title}: ${n.desc}`,
        at: new Date(now - idx * 1800000).toISOString(),
        status: (n.title || '').toLowerCase().includes('warning') ? 'warning' : 'success',
      }));
    },

    getHistory: async (id, range = '7d') => {
      const f = findField(id) || null;
      const limit = range === 'today' ? 120 : 200;
      try {
        const res = await fetch(`/api/iot/history?range=${encodeURIComponent(range)}&limit=${limit}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && Array.isArray(data.history)) {
            return aggregateTelemetryHistory(data.history, range, data.flowLpm || 12, f);
          }
        }
      } catch (_) {
        // Fall through to live single-point state if offline
      }
      return aggregateTelemetryHistory([], range, 12, f);
    },

    subscribe: (onUpdate) => {
      if (!window.AgriMitraIoT) return () => {};
      window.AgriMitraIoT.onTelemetryUpdate((f) => onUpdate({ fieldId: f?.id }));
      window.AgriMitraIoT.onPumpToggle((_, fId) => onUpdate({ fieldId: fId }));
      return () => {};
    },
  };
};
