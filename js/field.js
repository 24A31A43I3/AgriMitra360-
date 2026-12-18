'use strict';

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
    const plantedLockMsgEl = document.getElementById('field-modal-planted-lock-msg');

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

    const mapCycleIndexToModalStage = (idx) => {
        if (idx <= 0) return 'Sowing Stage';
        if (idx === 1) return 'Vegetative Stage';
        if (idx === 2) return 'Flowering Stage';
        if (idx === 3 || idx === 4) return 'Grain / Boll Filling';
        return 'Harvest Ready';
    };

    const computeCycleFromPlantedDate = (cropName, dateStr, fallbackStage = 'Sowing Stage') => {
        const cycle = generateCropCycleForCrop(cropName, fallbackStage);
        if (dateStr) {
            const days = calcDaysSincePlanted(dateStr);
            cycle.currentDay = Math.min(days, cycle.totalDays);
            cycle.daysElapsed = cycle.currentDay;
            cycle.progressPercent = Math.min(100, Math.round((cycle.currentDay / cycle.totalDays) * 100));
            cycle.sowingDate = new Date(dateStr + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
            const matchedIdx = (cycle.stages || []).findIndex(s => {
                const nums = (s.dayRange || '').match(/\d+/g);
                if (!nums || nums.length === 0) return false;
                const minD = parseInt(nums[0], 10);
                const maxD = nums[1] ? parseInt(nums[1], 10) : Infinity;
                return days >= minD && days <= maxD;
            });
            if (matchedIdx !== -1) {
                cycle.currentStageIndex = matchedIdx;
            } else if (days > cycle.totalDays && cycle.stages && cycle.stages.length > 0) {
                cycle.currentStageIndex = cycle.stages.length - 1;
            }
        }
        return cycle;
    };

    const updateDaysPreview = () => {
        if (!plantedDateInput) return;
        const days = calcDaysSincePlanted(plantedDateInput.value);
        const currentCrop = cropSelect ? cropSelect.value : 'Rice / Paddy';
        const cycle = computeCycleFromPlantedDate(currentCrop, plantedDateInput.value);
        const stageName = cycle.stages?.[cycle.currentStageIndex]?.name || 'Sowing Stage';
        if (daysPreviewEl) {
            daysPreviewEl.textContent = `Day ${days} • ${stageName}`;
        }
        if (stageSelect) {
            stageSelect.value = mapCycleIndexToModalStage(cycle.currentStageIndex);
        }
    };

    if (plantedDateInput) {
        plantedDateInput.max = new Date().toISOString().split('T')[0];
        plantedDateInput.oninput = updateDaysPreview;
        plantedDateInput.onchange = updateDaysPreview;
    }
    if (cropSelect) {
        cropSelect.onchange = updateDaysPreview;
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

        const normalizeFieldCrop = (c) => (String(c || '').toLowerCase().includes('tomato') ? 'Tomato' : 'Rice / Paddy');

        if (mode === 'edit' && targetField) {
            const editsUsed = targetField.plantedDateEdits || 0;
            const dateVal = targetField.plantedDate || toDateInputValue(targetField.cropCycle?.currentDay || targetField.cropCycle?.daysElapsed || 1);
            if (!targetField.plantedDate) targetField.plantedDate = dateVal;

            if (nameInput) nameInput.value = targetField.name || '';
            if (cropSelect) cropSelect.value = normalizeFieldCrop(targetField.crop);
            if (acresInput) acresInput.value = targetField.acres || 1;
            if (soilSelect) soilSelect.value = targetField.soil || 'Alluvial Loam';
            if (plantedDateInput) {
                plantedDateInput.value = dateVal;
                plantedDateInput.disabled = editsUsed >= 1;
                plantedDateInput.classList.toggle('opacity-60', editsUsed >= 1);
                plantedDateInput.classList.toggle('cursor-not-allowed', editsUsed >= 1);
            }
            if (plantedLockMsgEl) {
                if (editsUsed >= 1) {
                    plantedLockMsgEl.textContent = 'Planted date is locked. Delete this field and add a new field to change the date.';
                    plantedLockMsgEl.className = 'text-[11px] font-bold text-error';
                } else {
                    plantedLockMsgEl.textContent = 'You can change the planted date once. After saving, it becomes permanent.';
                    plantedLockMsgEl.className = 'text-[11px] font-semibold text-on-surface-variant';
                }
            }
        } else {
            const nextIdx = AppState.fields.length + 1;
            const hasRice = AppState.fields.some(f => String(f.crop || '').toLowerCase().includes('rice'));
            if (nameInput) nameInput.value = `Field 0${nextIdx} - Plot ${nextIdx}`;
            if (cropSelect) cropSelect.value = hasRice ? 'Tomato' : 'Rice / Paddy';
            if (acresInput) acresInput.value = available > 0 ? Math.min(1, available) : 1;
            if (soilSelect) soilSelect.value = AppState.profile?.soilType || 'Alluvial Loam';
            if (plantedDateInput) {
                plantedDateInput.value = new Date().toISOString().split('T')[0];
                plantedDateInput.disabled = false;
                plantedDateInput.classList.remove('opacity-60', 'cursor-not-allowed');
            }
            if (plantedLockMsgEl) {
                plantedLockMsgEl.textContent = 'You can change the planted date once after creation; then it locks permanently.';
                plantedLockMsgEl.className = 'text-[11px] font-semibold text-on-surface-variant';
            }
        }
        if (stageSelect) {
            stageSelect.disabled = true;
            stageSelect.classList.add('opacity-80', 'cursor-not-allowed');
        }
        updateDaysPreview();

        modal.classList.remove('hidden');
    };

    const closeModal = () => {
        if (modal) modal.classList.add('hidden');
    };

    if (addBtn) {
        addBtn.classList.toggle('hidden', AppState.fields.length >= 2);
        addBtn.onclick = () => {
            if (AppState.fields.length >= 2) {
                showToast('Maximum 2 fields (Rice / Paddy & Tomato) are supported.', 'warning');
                return;
            }
            openModal('create', null);
        };
    }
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
            const rawCrop = cropSelect ? cropSelect.value : 'Rice / Paddy';
            const crop = String(rawCrop).toLowerCase().includes('tomato') ? 'Tomato' : 'Rice / Paddy';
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

            let effectivePlantedDate = plantedDateInput ? plantedDateInput.value : '';

            if (fieldModalMode === 'edit' && fieldModalEditId) {
                const target = AppState.fields.find(f => f.id === fieldModalEditId);
                if (target) {
                    const editsUsed = target.plantedDateEdits || 0;
                    const prevDate = target.plantedDate || toDateInputValue(target.cropCycle?.currentDay || target.cropCycle?.daysElapsed || 1);
                    if (editsUsed >= 1) {
                        if (effectivePlantedDate && effectivePlantedDate !== prevDate) {
                            showToast('Planted date is locked. Delete this field and add a new field to change the date.', 'error');
                            return;
                        }
                        effectivePlantedDate = prevDate;
                    } else if (effectivePlantedDate && effectivePlantedDate !== prevDate) {
                        target.plantedDateEdits = 1;
                    } else {
                        effectivePlantedDate = prevDate;
                    }

                    const cropCycle = computeCycleFromPlantedDate(crop, effectivePlantedDate, stage);
                    target.name = name;
                    target.crop = crop;
                    target.acres = acres;
                    target.soil = soil;
                    target.plantedDate = effectivePlantedDate;
                    target.stage = cropCycle.stages[cropCycle.currentStageIndex]?.name || stage;
                    target.cropCycle = cropCycle;
                    selectedCycleStageIndex = cropCycle.currentStageIndex;
                    showToast(`Updated ${name} (${crop} • ${acres} Acres • Day ${cropCycle.currentDay})`, 'check_circle');
                }
            } else {
                const cropCycle = computeCycleFromPlantedDate(crop, effectivePlantedDate, stage);
                const newField = {
                    id: `field-${Date.now()}`,
                    name,
                    crop,
                    acres,
                    soil,
                    plantedDate: effectivePlantedDate,
                    plantedDateEdits: 0,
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
                selectedCycleStageIndex = cropCycle.currentStageIndex;
                showToast(`Added ${name} (${crop} • ${acres} Acres • Day ${cropCycle.currentDay})`, 'add_circle');
            }

            AppState.profile.crops = [...new Set(AppState.fields.map(f => f.crop))];
            AppState.profile.primaryCrop = AppState.fields[0]?.crop || crop;
            saveState();
            closeModal();
            renderSmartField({ animateCycle: true });
        };
    }
}

function renderDualFieldSplit(activeField) {
    const splitSection = document.getElementById('field-dual-split-section');
    const splitGrid = document.getElementById('field-dual-split-grid');
    const countBadge = document.getElementById('field-split-count-badge');
    if (!splitSection || !splitGrid) return;

    const fields = Array.isArray(AppState.fields) ? AppState.fields : [];
    if (fields.length < 2) {
        splitSection.classList.add('hidden');
        splitGrid.innerHTML = '';
        return;
    }

    splitSection.classList.remove('hidden');
    if (countBadge) {
        countBadge.textContent = `${fields.length} Plots Active`;
    }

    splitGrid.innerHTML = fields.map((f, idx) => {
        const isActive = activeField && f.id === activeField.id;
        const moisture = Math.max(0, Math.min(100, Number(f.moisture) || 0));
        const isLow = moisture < (f.autoThreshold || 35);
        const temp = f.temp ?? '--';
        const hum = f.humidity ?? '--';
        const day = f.cropCycle?.currentDay || f.cropCycle?.daysElapsed || 1;
        const totalDays = f.cropCycle?.totalDays || 130;
        const stageName = f.cropCycle?.stages?.[f.cropCycle?.currentStageIndex || 0]?.name || f.stage || 'Growing';
        const waterL = Math.round(Number(f.waterUsedToday) || 0);
        const safeId = String(f.id).replace(/'/g, "\\'");

        return `
        <div onclick="AppState.activeFieldId='${safeId}'; renderSmartField({ animateCycle: true });"
             class="group relative rounded-3xl overflow-hidden bg-gradient-to-br from-white via-white to-emerald-50/40 border ${isActive ? 'border-emerald-500 ring-2 ring-emerald-500/30 shadow-[0_22px_45px_-14px_rgba(16,108,74,0.35)]' : 'border-emerald-900/15 shadow-[0_16px_36px_-14px_rgba(12,49,33,0.22)] hover:border-emerald-400'} transition-all duration-200 cursor-pointer flex flex-col justify-between">
            <!-- 3D Top Card Header -->
            <div class="bg-gradient-to-r ${isActive ? 'from-[#0c3121] to-[#14583c]' : 'from-[#184735] to-[#1e6047]'} text-white px-5 py-4 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm p-1 border border-white/25 shadow-md shrink-0">
                        <img src="/assets/icons/smart_field_3d.jpg" alt="${f.name}" class="w-full h-full object-cover rounded-xl"/>
                    </div>
                    <div class="min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">Plot ${idx + 1}</span>
                            <span class="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-[10px] font-bold text-emerald-100">${f.crop} • ${f.acres} Ac</span>
                        </div>
                        <h4 class="text-base font-extrabold text-white truncate mt-0.5">${f.name}</h4>
                    </div>
                </div>
                <span class="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${isActive ? 'bg-emerald-400 text-[#0a291b] shadow-sm' : 'bg-white/15 text-emerald-100'}">
                    ${isActive ? 'Focused' : 'Select'}
                </span>
            </div>

            <!-- Body Metrics -->
            <div class="p-5 space-y-4">
                <!-- 3D Moisture Bar -->
                <div class="space-y-1.5">
                    <div class="flex items-center justify-between text-xs">
                        <span class="font-bold text-primary flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[16px] ${isLow ? 'text-error' : 'text-secondary'}">water_drop</span>
                            Soil Moisture
                        </span>
                        <span class="text-sm font-extrabold ${isLow ? 'text-error' : 'text-secondary'}">${moisture}%</span>
                    </div>
                    <div class="w-full h-3 rounded-full bg-surface-container-high overflow-hidden shadow-inner">
                        <div class="h-full rounded-full transition-all duration-500 ${isLow ? 'bg-gradient-to-r from-red-500 to-orange-400' : 'bg-gradient-to-r from-emerald-600 to-teal-400'}" style="width: ${moisture}%"></div>
                    </div>
                </div>

                <!-- 3D Mini Sensor Pills -->
                <div class="grid grid-cols-3 gap-2.5 text-center">
                    <div class="rounded-2xl bg-surface p-2.5 border border-surface-container shadow-xs">
                        <span class="block text-[10px] font-bold text-on-surface-variant">Soil Temp</span>
                        <span class="text-sm font-extrabold text-primary">${temp}°C</span>
                    </div>
                    <div class="rounded-2xl bg-surface p-2.5 border border-surface-container shadow-xs">
                        <span class="block text-[10px] font-bold text-on-surface-variant">Humidity</span>
                        <span class="text-sm font-extrabold text-primary">${hum}%</span>
                    </div>
                    <div class="rounded-2xl bg-surface p-2.5 border border-surface-container shadow-xs">
                        <span class="block text-[10px] font-bold text-on-surface-variant">Water Today</span>
                        <span class="text-sm font-extrabold text-primary">${waterL} L</span>
                    </div>
                </div>

                <!-- Growth Stage Strip -->
                <div class="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">Day ${day} of ${totalDays}</span>
                        <span class="font-bold text-primary truncate block">${stageName}</span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 ${f.autoEnabled ? 'bg-emerald-600 text-white' : 'bg-surface-container-high text-on-surface-variant'}">
                        ${f.autoEnabled ? 'AUTO ON' : 'MANUAL'}
                    </span>
                </div>

                <!-- Independent Pump & Auto Controls -->
                <div class="flex items-center gap-2.5 pt-1" onclick="event.stopPropagation()">
                    <button type="button" onclick="toggleFieldPump('${safeId}', ${!f.pumpState})"
                            class="flex-1 py-2.5 px-3 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 ${f.pumpState ? 'bg-secondary hover:bg-secondary/90 text-on-secondary' : 'bg-primary hover:bg-primary-container text-on-primary'}">
                        <img src="/assets/icons/water_pump_3d.jpg" alt="Pump" class="w-4 h-4 rounded-full object-cover"/>
                        <span>${f.pumpState ? 'Stop Pump (ON)' : 'Start Pump (OFF)'}</span>
                    </button>
                    <button type="button" onclick="const fld = AppState.fields.find(x => x.id === '${safeId}'); if (fld) { fld.autoEnabled = !fld.autoEnabled; saveState(); renderSmartField(); }"
                            class="px-3.5 py-2.5 rounded-full text-xs font-bold border transition-all active:scale-95 ${f.autoEnabled ? 'bg-secondary-container text-on-secondary-container border-secondary/30' : 'bg-surface text-on-surface-variant border-surface-container-high'}">
                        ${f.autoEnabled ? 'Auto: ON' : 'Auto: OFF'}
                    </button>
                </div>
            </div>
        </div>`;
    }).join('');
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
    renderDualFieldSplit(field);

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

    // Render Crop Cycle Tracker & Crop Water/Temp Intelligence
    renderCropCycleTracker(field, options);
    renderCropAgronomyPanel(field);
}

const FIELD_VARIETIES = {
    paddy: [
        'Sona Masuri (BPT-3291)',
        'Samba Mashuri (BPT-5204)',
        'Swarna (MTU-7029)',
        'Arijala (Local)',
        'Bondalu (Local)'
    ],
    tomato: [
        'Arka Rakshak (Hybrid)',
        'Pusa Ruby',
        'Local Hybrid / Desi',
        'Cherry Tomato'
    ]
};

function syncFieldAgronomyToBackend(field) {
    if (!field || !window.AgriMitraAPI || !window.AgriMitraAPI.iot) return;
    window.AgriMitraAPI.iot.updateConfig({
        crop: field.crop,
        stage: field.stage,
        acres: field.acres,
        variety: field.variety,
        establishmentMethod: field.establishmentMethod,
        awdEnabled: Boolean(field.awdEnabled),
        controlMode: field.autoEnabled ? 'AUTO' : 'MANUAL'
    }).then((res) => {
        if (res && res.automation) {
            fetch('/api/status').then(r => r.json()).then(status => {
                if (typeof window.updateFieldAgronomyFromStatus === 'function') {
                    window.updateFieldAgronomyFromStatus(status);
                }
            }).catch(() => {});
        }
    }).catch(() => {});
}

function computeLocalAgronomyFallback(field) {
    const isTomato = String(field.crop || '').toLowerCase().includes('tomato');
    const stageStr = String(field.stage || '').toLowerCase();
    const acres = Math.max(0.1, parseFloat(field.acres) || 1);
    const areaM2 = Math.round(acres * 4046.86);
    const tempVal = typeof field.temp === 'number' ? field.temp : null;
    const humVal = typeof field.humidity === 'number' ? field.humidity : null;
    const eto = tempVal ? Math.round(Math.max(2.2, Math.min(7.5, (0.17 * tempVal - 0.3) * (humVal ? Math.max(0.75, Math.min(1.25, 1.35 - (humVal / 140))) : 1))) * 10) / 10 : 4.2;

    if (isTomato) {
        let kc = 0.85, baseMm = 3.2, safeMax = 75, criticalLock = false;
        if (stageStr.includes('sowing') || stageStr.includes('sapling') || stageStr.includes('nursery')) { kc = 0.50; baseMm = 1.5; safeMax = 72; }
        else if (stageStr.includes('vegetative')) { kc = 0.75; baseMm = 2.5; safeMax = 75; }
        else if (stageStr.includes('flowering')) { kc = 1.05; baseMm = 3.8; safeMax = 78; criticalLock = true; }
        else if (stageStr.includes('fruit') || stageStr.includes('enlargement') || stageStr.includes('grain') || stageStr.includes('boll')) { kc = 1.15; baseMm = 4.8; safeMax = 78; criticalLock = true; }

        const etc = Math.round(eto * kc * 10) / 10;
        const netMm = Math.round(((etc + baseMm) / 2) * 10) / 10;
        const grossMm = Math.round((netMm / 0.9) * 10) / 10;
        const liters = Math.round(grossMm * areaM2);
        return {
            tempProfile: {
                crop: 'Tomato',
                optimalRangeC: '21–28°C',
                liveTempC: tempVal,
                status: tempVal === null ? 'Waiting for sensor' : (tempVal > 33 ? 'Heat Stress (>33°C)' : tempVal < 15 ? 'Cold Stress (<15°C)' : 'Optimal (21–28°C)'),
                advisory: 'Optimal Tomato range is 21–28°C. Avoid moisture stress & heat spikes >33°C during flowering/fruit set.'
            },
            waterPlan: {
                crop: 'Tomato',
                method: 'Drip / Root-Zone Irrigation',
                etoMmDay: eto,
                kc,
                grossDepthMm: grossMm,
                depthCm: Math.round((grossMm / 10) * 100) / 100,
                dailyTargetLiters: liters,
                dailyTargetM3: Math.round((liters / 1000) * 100) / 100,
                estimatedRuntimeMin: Math.round(liters / 42),
                safeMaxMoisturePct: safeMax,
                criticalLock,
                awdActive: false,
                guidance: 'Maintain uniform root-zone moisture via drip; avoid sudden heavy watering after dry spells.'
            },
            excessWaterAlert: { active: false }
        };
    }

    let kc = 1.05, depthMm = 30, pondCm = '2–5 cm', safeMax = 85, criticalLock = false, awdAllowed = false;
    if (stageStr.includes('transplant') || stageStr.includes('sowing') || stageStr.includes('nursery')) { kc = 1.05; depthMm = 15; pondCm = '1–2 cm'; criticalLock = true; }
    else if (stageStr.includes('tillering') || stageStr.includes('vegetative')) { kc = 1.10; depthMm = 25; pondCm = '2–3 cm'; awdAllowed = true; }
    else if (stageStr.includes('panicle') || stageStr.includes('flowering') || stageStr.includes('heading')) { kc = 1.20; depthMm = 50; pondCm = '~5 cm'; safeMax = 88; criticalLock = true; }
    else if (stageStr.includes('harvest') || stageStr.includes('maturity')) { kc = 0.70; depthMm = 0; pondCm = '0 cm (Drain)'; safeMax = 65; }

    const liters = Math.round(depthMm * areaM2);
    return {
        tempProfile: {
            crop: 'Rice / Paddy',
            optimalRangeC: '20–32°C',
            liveTempC: tempVal,
            status: tempVal === null ? 'Waiting for sensor' : (tempVal > 35 ? 'Heat Stress (>35°C)' : tempVal < 18 ? 'Cool Stress (<18°C)' : 'Optimal (20–32°C)'),
            advisory: 'Optimal Paddy range is 20–32°C. Keep ~5 cm shallow ponding during flowering to protect from heat stress.'
        },
        waterPlan: {
            crop: 'Rice / Paddy',
            method: field.awdEnabled && awdAllowed ? 'Safe AWD (15 cm tube -> 5 cm refill)' : `${field.establishmentMethod || 'Transplanted'} • ${pondCm}`,
            etoMmDay: eto,
            kc,
            grossDepthMm: depthMm,
            depthCm: Math.round((depthMm / 10) * 100) / 100,
            dailyTargetLiters: liters,
            dailyTargetM3: Math.round((liters / 1000) * 100) / 100,
            estimatedRuntimeMin: Math.round(liters / 42),
            safeMaxMoisturePct: safeMax,
            criticalLock,
            awdActive: Boolean(field.awdEnabled && awdAllowed && !criticalLock),
            guidance: criticalLock ? 'Critical stage: maintain shallow ponding; AWD drying is locked.' : 'Follow stage-wise ponding depth; enable Safe AWD during active tillering.'
        },
        excessWaterAlert: { active: false }
    };
}

function renderCropAgronomyPanel(field) {
    if (!field) return;
    if (typeof window.updateFieldAgronomyFromStatus === 'function') {
        window.updateFieldAgronomyFromStatus({ agronomy: computeLocalAgronomyFallback(field) });
    }
    const isTomato = String(field.crop || '').toLowerCase().includes('tomato');
    const varietySel = document.getElementById('field-variety-select');
    const estWrap = document.getElementById('field-est-wrap');
    const estSel = document.getElementById('field-est-select');
    const awdWrap = document.getElementById('field-awd-wrap');
    const awdToggle = document.getElementById('field-awd-toggle');
    const depthInput = document.getElementById('field-calc-depth-mm');
    const areaLabel = document.getElementById('field-calc-area-label');
    const calcResult = document.getElementById('field-calc-result-text');

    const areaM2 = Math.round((parseFloat(field.acres) || 1) * 4046.86);
    if (areaLabel) areaLabel.textContent = `${areaM2.toLocaleString('en-IN')} m² (${field.acres} Ac)`;

    const updateCalc = () => {
        if (!depthInput || !calcResult) return;
        const mm = Math.max(1, Number(depthInput.value) || 25);
        const liters = Math.round(mm * areaM2);
        const m3 = Math.round((liters / 1000) * 100) / 100;
        const min = Math.round(liters / 42);
        calcResult.textContent = `${liters.toLocaleString('en-IN')} L (${m3} m³ • ${min} min)`;
    };
    if (depthInput) {
        depthInput.oninput = updateCalc;
        updateCalc();
    }

    if (varietySel) {
        const list = isTomato ? FIELD_VARIETIES.tomato : FIELD_VARIETIES.paddy;
        varietySel.innerHTML = list.map(v => `<option value="${v}">${v}</option>`).join('');
        if (!field.variety || !list.includes(field.variety)) {
            field.variety = list[0];
        }
        varietySel.value = field.variety;
        varietySel.onchange = () => {
            field.variety = varietySel.value;
            saveState();
            syncFieldAgronomyToBackend(field);
        };
    }

    if (estWrap) estWrap.classList.toggle('hidden', isTomato);
    if (awdWrap) awdWrap.classList.toggle('hidden', isTomato);

    if (estSel && !isTomato) {
        estSel.value = field.establishmentMethod || 'Transplanted';
        estSel.onchange = () => {
            field.establishmentMethod = estSel.value;
            saveState();
            syncFieldAgronomyToBackend(field);
        };
    }

    if (awdToggle && !isTomato) {
        awdToggle.checked = Boolean(field.awdEnabled);
        awdToggle.onchange = () => {
            field.awdEnabled = Boolean(awdToggle.checked);
            saveState();
            syncFieldAgronomyToBackend(field);
        };
    }

    syncFieldAgronomyToBackend(field);
}

window.updateFieldAgronomyFromStatus = function (statusData) {
    if (!statusData || !statusData.agronomy) return;
    const { tempProfile, waterPlan, excessWaterAlert } = statusData.agronomy;

    const banner = document.getElementById('field-excess-water-banner');
    const bannerTitle = document.getElementById('field-excess-water-title');
    const bannerMsg = document.getElementById('field-excess-water-msg');
    if (banner) {
        if (excessWaterAlert && excessWaterAlert.active) {
            banner.classList.remove('hidden');
            if (bannerTitle) bannerTitle.textContent = excessWaterAlert.title || 'Excess Watering Alert!';
            if (bannerMsg) bannerMsg.textContent = excessWaterAlert.message || '';
        } else {
            banner.classList.add('hidden');
        }
    }

    const lockBadge = document.getElementById('field-agro-lock-badge');
    if (lockBadge && waterPlan) {
        if (waterPlan.criticalLock) {
            lockBadge.textContent = 'Critical Stage Lock (No Drying)';
            lockBadge.className = 'px-3 py-1 rounded-full bg-tertiary-container text-on-tertiary-container text-xs font-bold w-fit';
        } else if (waterPlan.awdActive) {
            lockBadge.textContent = 'Safe AWD Active';
            lockBadge.className = 'px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold w-fit';
        } else {
            lockBadge.textContent = `${waterPlan.crop} • Active Plan`;
            lockBadge.className = 'px-3 py-1 rounded-full bg-surface-container text-xs font-bold text-primary w-fit';
        }
    }

    if (tempProfile) {
        const tVal = document.getElementById('field-agro-temp-val');
        const tStatus = document.getElementById('field-agro-temp-status');
        const tAdv = document.getElementById('field-agro-temp-advisory');
        if (tVal) {
            const liveTxt = tempProfile.liveTempC !== null ? `${tempProfile.liveTempC}°C` : '--°C';
            tVal.textContent = `${liveTxt} / ${tempProfile.optimalRangeC}`;
        }
        if (tStatus) {
            tStatus.textContent = tempProfile.status;
            tStatus.className = tempProfile.status.includes('Stress')
                ? 'text-[11px] font-bold text-error block'
                : 'text-[11px] font-bold text-secondary block';
        }
        if (tAdv) tAdv.textContent = tempProfile.advisory;
    }

    if (waterPlan) {
        const dVal = document.getElementById('field-agro-depth-val');
        const mVal = document.getElementById('field-agro-method-val');
        const lVal = document.getElementById('field-agro-liters-val');
        const m3Val = document.getElementById('field-agro-m3-val');
        const rVal = document.getElementById('field-agro-runtime-val');
        const etoVal = document.getElementById('field-agro-eto-val');
        const gText = document.getElementById('field-agro-guidance-text');

        if (dVal) dVal.textContent = `${waterPlan.grossDepthMm} mm (${waterPlan.depthCm} cm)`;
        if (mVal) mVal.textContent = waterPlan.method;
        if (lVal) lVal.textContent = `${Number(waterPlan.dailyTargetLiters || 0).toLocaleString('en-IN')} L/day`;
        if (m3Val) m3Val.textContent = `${waterPlan.dailyTargetM3} m³ • Safe Max: ${waterPlan.safeMaxMoisturePct}%`;
        if (rVal) rVal.textContent = `${waterPlan.estimatedRuntimeMin} min`;
        if (etoVal) etoVal.textContent = `ETo: ${waterPlan.etoMmDay} mm/d • Kc: ${waterPlan.kc}`;
        if (gText) gText.textContent = waterPlan.guidance;
    }
};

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

