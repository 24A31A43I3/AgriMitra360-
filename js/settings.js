'use strict';

// 11. SETTINGS & PROFILE EDIT MODULE
// ==========================================
function renderSettingsPage() {
    const p = AppState.profile || {};
    const nameInput = document.getElementById('settings-name-input');
    const mobileInput = document.getElementById('settings-mobile-input');
    const ageInput = document.getElementById('settings-age-input');
    const pincodeInput = document.getElementById('settings-pincode-input');
    const areaInput = document.getElementById('settings-area-input');
    const landInput = document.getElementById('settings-land-input');
    const soilSelect = document.getElementById('settings-soil-select');
    const stageSelect = document.getElementById('settings-crop-stage');
    const langSelect = document.getElementById('settings-lang-select');
    const cropsGrid = document.getElementById('settings-crops-grid');

    const avatarImg = document.getElementById('settings-avatar-img');
    const avatarFallback = document.getElementById('settings-avatar-fallback');
    const removePhotoBtn = document.getElementById('settings-remove-photo-btn');

    if (nameInput) nameInput.value = p.name || '';
    if (mobileInput) mobileInput.value = p.mobile || p.phone || '';
    if (ageInput) ageInput.value = p.age || '';
    if (pincodeInput) pincodeInput.value = p.pincode || '';
    if (areaInput) areaInput.value = p.area || p.location || '';
    if (landInput) landInput.value = p.landSize || '';
    if (soilSelect && p.soilType) soilSelect.value = p.soilType;
    if (stageSelect && p.cropStage) stageSelect.value = p.cropStage;
    if (langSelect) langSelect.value = AppState.currentLanguage || p.language || 'en';

    const availableCrops = ['Rice / Paddy', 'Cotton', 'Wheat', 'Sugarcane', 'Maize', 'Tomato', 'Chilli', 'Soybean', 'Groundnut', 'Onion'];
    const currentCrops = Array.isArray(p.crops) && p.crops.length ? p.crops : (p.primaryCrop ? [p.primaryCrop] : []);
    if (cropsGrid) {
        cropsGrid.innerHTML = availableCrops.map(crop => {
            const isSel = currentCrops.includes(crop);
            return `
                <button type="button" data-crop="${crop}" class="settings-crop-chip px-3.5 py-2 rounded-full text-xs font-bold border transition-all ${
                    isSel
                        ? 'selected bg-primary text-on-primary border-primary shadow-sm'
                        : 'bg-surface text-on-surface-variant border-outline-variant/50 hover:border-secondary'
                }">
                    ${crop}
                </button>
            `;
        }).join('');
        cropsGrid.querySelectorAll('.settings-crop-chip').forEach(btn => {
            btn.onclick = () => {
                const nowSel = !btn.classList.contains('selected');
                btn.classList.toggle('selected', nowSel);
                btn.className = `settings-crop-chip px-3.5 py-2 rounded-full text-xs font-bold border transition-all ${
                    nowSel
                        ? 'selected bg-primary text-on-primary border-primary shadow-sm'
                        : 'bg-surface text-on-surface-variant border-outline-variant/50 hover:border-secondary'
                }`;
            };
        });
    }

    const updateAvatarUI = (photoUrl, nameStr) => {
        if (photoUrl && avatarImg) {
            avatarImg.src = photoUrl;
            avatarImg.classList.remove('hidden');
            if (avatarFallback) avatarFallback.classList.add('hidden');
            if (removePhotoBtn) removePhotoBtn.classList.remove('hidden');
        } else {
            if (avatarImg) {
                avatarImg.src = '';
                avatarImg.classList.add('hidden');
            }
            if (avatarFallback) {
                avatarFallback.textContent = (nameStr || 'F').trim().charAt(0).toUpperCase();
                avatarFallback.classList.remove('hidden');
            }
            if (removePhotoBtn) removePhotoBtn.classList.add('hidden');
        }
    };

    updateAvatarUI(p.photoUrl, p.name);

    const photoInput = document.getElementById('settings-photo-input');
    const uploadPhotoBtn = document.getElementById('settings-upload-photo-btn');
    if (uploadPhotoBtn && photoInput) {
        uploadPhotoBtn.onclick = () => photoInput.click();
        photoInput.onchange = (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = new Image();
                img.onload = () => {
                    const maxDim = 256;
                    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                    const compressed = canvas.toDataURL('image/jpeg', 0.82);
                    AppState.profile.photoUrl = compressed;
                    saveState();
                    updateAvatarUI(compressed, AppState.profile.name);
                    if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();
                    if (window.AgriMitraAPI && window.AgriMitraAPI.auth && window.AgriMitraAPI.auth.isLoggedIn()) {
                        window.AgriMitraAPI.auth.updateProfile({ photoUrl: compressed })
                            .then((res) => {
                                if (res && res.success) {
                                    showToast('Profile picture saved to database!', 'photo_camera');
                                } else {
                                    showToast((res && res.message) || 'Could not save photo to server', 'warning');
                                }
                            })
                            .catch(() => showToast('Saved locally; server unreachable right now.', 'warning'));
                    } else {
                        showToast('Profile picture updated!', 'photo_camera');
                    }
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        };
    }

    if (removePhotoBtn) {
        removePhotoBtn.onclick = () => {
            AppState.profile.photoUrl = '';
            saveState();
            updateAvatarUI('', AppState.profile.name);
            if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();
            if (window.AgriMitraAPI && window.AgriMitraAPI.auth && window.AgriMitraAPI.auth.isLoggedIn()) {
                window.AgriMitraAPI.auth.updateProfile({ photoUrl: '' }).catch(() => {});
            }
            showToast('Profile picture removed', 'delete');
        };
    }

    const gpsBtn = document.getElementById('settings-gps-btn');
    if (gpsBtn) {
        gpsBtn.onclick = () => {
            if (!navigator.geolocation) {
                showToast('GPS is not supported by this browser.', 'error');
                return;
            }
            gpsBtn.disabled = true;
            gpsBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[14px]">progress_activity</span> Detecting...';
            navigator.geolocation.getCurrentPosition(
                async (pos) => {
                    const lat = pos.coords.latitude;
                    const lng = pos.coords.longitude;
                    let detectedArea = '';
                    let detectedPin = '';
                    try {
                        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
                        if (r.ok) {
                            const d = await r.json();
                            const a = d.address || {};
                            const loc = a.village || a.town || a.city || a.county || '';
                            detectedArea = [loc, a.state || ''].filter(Boolean).join(', ');
                            detectedPin = (a.postcode || '').replace(/\s+/g, '').slice(0, 6);
                        }
                    } catch (_) {}
                    if (!detectedArea) detectedArea = `GPS: ${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
                    if (areaInput) areaInput.value = detectedArea;
                    if (pincodeInput && detectedPin) pincodeInput.value = detectedPin;
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = '<span class="material-symbols-outlined text-[14px]">check</span> GPS Detected';
                    showToast(`GPS detected: ${detectedArea}`, 'location_on');
                },
                () => {
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = '<span class="material-symbols-outlined text-[14px]">my_location</span> <span data-i18n="detectGps">Detect GPS</span>';
                    showToast('Unable to detect GPS location.', 'error');
                },
                { enableHighAccuracy: true, timeout: 10000 }
            );
        };
    }

    const saveBtn = document.getElementById('settings-save-btn');
    if (saveBtn) {
        saveBtn.onclick = async () => {
            const name = nameInput ? nameInput.value.trim() : '';
            const age = ageInput ? parseInt(ageInput.value, 10) : 0;
            const pincode = pincodeInput ? pincodeInput.value.trim() : '';
            const area = areaInput ? areaInput.value.trim() : '';
            const landSize = landInput ? parseFloat(landInput.value) : 0;
            const soilType = soilSelect ? soilSelect.value : 'Alluvial Loam';
            const cropStage = stageSelect ? stageSelect.value : (AppState.profile.cropStage || 'Sowing Stage');
            const chosenLang = langSelect ? langSelect.value : AppState.currentLanguage;
            const selectedCrops = cropsGrid
                ? Array.from(cropsGrid.querySelectorAll('.settings-crop-chip.selected')).map(b => b.getAttribute('data-crop')).filter(Boolean)
                : (AppState.profile.crops || []);

            if (!name || name.length < 2) {
                showToast('Please enter your full name', 'error');
                return;
            }
            if (!age || age < 18 || age > 100) {
                showToast('Please enter a valid age (18 - 100)', 'error');
                return;
            }
            if (!pincode || pincode.length < 6) {
                showToast('Please enter a valid 6-digit pincode', 'error');
                return;
            }
            if (!area) {
                showToast('Please enter your area / village', 'error');
                return;
            }
            if (!landSize || landSize <= 0) {
                showToast('Please enter a valid land size in acres', 'error');
                return;
            }

            AppState.profile.name = name;
            AppState.profile.age = age;
            AppState.profile.pincode = pincode;
            AppState.profile.area = area;
            AppState.profile.location = area;
            AppState.profile.landSize = landSize;
            AppState.profile.soilType = soilType;
            AppState.profile.cropStage = cropStage;
            if (selectedCrops.length > 0) {
                AppState.profile.crops = selectedCrops;
                AppState.profile.primaryCrop = selectedCrops[0];
            }
            if (chosenLang && chosenLang !== AppState.currentLanguage && typeof setLanguage === 'function') {
                setLanguage(chosenLang, false);
            }
            saveState();

            if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();

            const origHtml = saveBtn.innerHTML;
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Saving...';

            try {
                if (window.AgriMitraAPI && window.AgriMitraAPI.auth.isLoggedIn()) {
                    await window.AgriMitraAPI.auth.updateProfile({
                        name,
                        age,
                        area,
                        pincode,
                        landSize,
                        soilType,
                        crops: AppState.profile.crops,
                        primaryCrop: AppState.profile.primaryCrop,
                        cropStage,
                        location: area,
                        language: chosenLang || AppState.currentLanguage,
                        photoUrl: AppState.profile.photoUrl || '',
                    });
                }
            } catch (_) {}
            finally {
                saveBtn.disabled = false;
                saveBtn.innerHTML = origHtml;
            }

            showToast('Farmer profile updated successfully!', 'check_circle');

            const dialog = document.getElementById('settings-save-success-modal');
            const dialogMsg = document.getElementById('settings-save-dialog-msg');
            const dialogOk = document.getElementById('settings-save-dialog-ok');
            if (dialog) {
                if (dialogMsg) {
                    dialogMsg.textContent = `${name}'s profile details and photo have been saved successfully.`;
                }
                dialog.classList.remove('hidden');
                if (dialogOk) {
                    dialogOk.onclick = () => dialog.classList.add('hidden');
                }
            }
        };
    }
}
