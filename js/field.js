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
                ? `* Explainability: Pump auto-triggers when soil moisture drops below ${thresh}% and no rain is predicted in the next 12 hours.`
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

