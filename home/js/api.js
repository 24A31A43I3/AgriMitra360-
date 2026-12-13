/* Live Adapter connecting AgriHome UI to AgriMitra AppState, IoT & Backend */
window.createAgriApi = function createAgriApi() {
  const getState = () => window.AppState || { profile: {}, fields: [], recentScans: [], notifications: [] };
  const findField = (id) => {
    const st = getState();
    return (st.fields || []).find((f) => String(f.id) === String(id)) || (st.fields || [])[0] || null;
  };

  function buildHistorySeries(currentVal, points, minVal, maxVal, stepLabelFn) {
    const out = [];
    let val = Number(currentVal) || minVal;
    for (let i = points - 1; i >= 0; i--) {
      const jitter = Math.sin(i * 1.3) * ((maxVal - minVal) * 0.08);
      const v = Math.max(minVal, Math.min(maxVal, Math.round((val + jitter) * 10) / 10));
      out.push({ t: stepLabelFn(i), v });
    }
    if (out.length > 0) out[out.length - 1].v = Number(currentVal) || out[out.length - 1].v;
    return out;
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
      const moisture = Number(f.moisture ?? 45);
      const temp = Number(f.temp ?? 29);
      const humidity = Number(f.humidity ?? 64);
      const threshold = Number(f.autoThreshold ?? 35);
      const autoEnabled = Boolean(f.autoEnabled);
      const pumpOn = Boolean(f.pumpState);

      let autoState = 'disabled';
      let autoReason = 'Auto-irrigation is switched off. Control pump manually or enable automation.';
      if (autoEnabled) {
        if (rainActive) {
          autoState = 'waiting';
          autoReason = 'Paused by Rain Forecast Shield — rain expected soon.';
        } else if (moisture < threshold) {
          autoState = 'running';
          autoReason = `Moisture (${moisture}%) is below ${threshold}% threshold — auto-watering active.`;
        } else {
          autoState = 'waiting';
          autoReason = `Monitoring soil moisture (${moisture}%). Will start below ${threshold}%.`;
        }
      }

      return {
        device: { online: true },
        sensors: {
          soilMoisture: { value: moisture, updatedAt: nowIso, online: true },
          soilTemperature: { value: temp, updatedAt: nowIso, online: true, optimalMin: 20, optimalMax: 32 },
          humidity: { value: humidity, updatedAt: nowIso, online: true },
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
      const f = findField(id) || { moisture: 45, temp: 29, humidity: 64, waterUsedToday: 180 };
      const count = range === 'today' ? 8 : range === '30d' ? 14 : 7;
      const lbl = (i) => (range === 'today' ? `${Math.max(6, 22 - i * 2)}:00` : `D-${i}`);
      return {
        soilMoisture: buildHistorySeries(f.moisture, count, 20, 85, lbl),
        soilTemperature: buildHistorySeries(f.temp, count, 18, 38, lbl),
        humidity: buildHistorySeries(f.humidity, count, 35, 95, lbl),
        water: buildHistorySeries(f.waterUsedToday || 180, count, 50, 500, lbl),
        runtime: buildHistorySeries(f.pumpState ? 35 : 22, count, 5, 60, lbl),
        irrigation: buildHistorySeries(2, count, 0, 4, lbl),
      };
    },

    subscribe: (onUpdate) => {
      if (!window.AgriMitraIoT) return () => {};
      window.AgriMitraIoT.onTelemetryUpdate((f) => onUpdate({ fieldId: f?.id }));
      window.AgriMitraIoT.onPumpToggle((_, fId) => onUpdate({ fieldId: fId }));
      return () => {};
    },
  };
};
