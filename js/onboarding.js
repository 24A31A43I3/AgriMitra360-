'use strict';

// ==========================================
// 1. ONBOARDING FLOW MODULE
// ==========================================
function setupOnboardingListeners() {
    // Splash auto advance
    setTimeout(() => {
        if (AppState.currentView === 'splash') {
            if (localStorage.getItem('agrimitra_onboarding_completed') === 'true') {
                navigateTo('home');
            } else {
                navigateTo('onboarding-lang');
            }
        }
    }, 2200);

    // Step 1: Language selection cards
    document.querySelectorAll('.lang-select-card').forEach(card => {
        card.addEventListener('click', () => {
            const lang = card.getAttribute('data-lang');
            if (lang) setLanguage(lang, false);
        });
    });

    // Step 1 Continue button
    const langNextBtn = document.getElementById('onboard-lang-next-btn');
    if (langNextBtn) {
        langNextBtn.addEventListener('click', () => {
            navigateTo('onboarding-auth');
        });
    }

    // Step 2: Auth & OTP Verification (Connected to Node.js Backend, Twilio & MongoDB)
    const mobileForm = document.getElementById('mobile-login-form');
    const otpContainer = document.getElementById('otp-inputs-container');
    const getOtpBtn = document.getElementById('get-otp-btn');
    const verifyOtpBtn = document.getElementById('verify-otp-btn');
    const mobileInput = document.getElementById('mobile-number-input');
    const resendBtn = document.getElementById('otp-resend-btn');

    // Check Backend Health & Twilio status on load
    async function checkBackendStatus() {
        const statusDot = document.getElementById('backend-status-dot');
        const statusText = document.getElementById('backend-status-text');
        const twilioBadge = document.getElementById('twilio-status-badge');
        if (!statusDot || !statusText) return;

        try {
            if (window.AgriMitraAPI) {
                const health = await window.AgriMitraAPI.system.checkHealth();
                if (health.status === 'online') {
                    statusDot.className = 'w-2.5 h-2.5 rounded-full bg-green-500';
                    const dbName = health.database?.databaseName || 'agrimitra360';
                    const isDbUp = health.database?.isConnected;
                    statusText.textContent = isDbUp ? `Node API + MongoDB (${dbName})` : 'Node API Online (DB Initializing)';
                    
                    if (twilioBadge) {
                        if (health.twilio?.configured) {
                            twilioBadge.textContent = 'Twilio SMS Live';
                            twilioBadge.className = 'px-2 py-0.5 rounded-md bg-green-100 text-green-800 text-[10px] font-bold uppercase tracking-wider';
                        } else {
                            twilioBadge.textContent = 'Twilio Dev Mode';
                            twilioBadge.className = 'px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wider';
                        }
                    }
                }
            }
        } catch (err) {
            statusDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500';
            statusText.textContent = 'Backend: Offline (Port 5000)';
        }
    }
    checkBackendStatus();

    if (getOtpBtn && mobileInput) {
        getOtpBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const phone = mobileInput.value.trim();
            if (phone.length < 10) {
                showToast('Please enter a valid 10-digit mobile number', 'error');
                return;
            }

            // Loading State
            const originalBtnContent = getOtpBtn.innerHTML;
            getOtpBtn.disabled = true;
            getOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Sending OTP via Twilio...';

            try {
                AppState.profile.mobile = phone;
                let apiResult = null;

                if (window.AgriMitraAPI) {
                    apiResult = await window.AgriMitraAPI.auth.sendOtp(phone);
                }

                if (apiResult && apiResult.success) {
                    if (apiResult.isDevMode) {
                        showToast(`Enter 123456 (or Twilio OTP) for +91 ${phone}`, 'sms');
                    } else {
                        showToast(`OTP sent via Twilio SMS to ${apiResult.phone || '+91 ' + phone}`, 'sms');
                    }

                    // Always start with empty OTP inputs (no prefill)
                    const otpInputs = document.querySelectorAll('.otp-digit-input');
                    otpInputs.forEach(inp => { inp.value = ''; });
                    if (verifyOtpBtn) verifyOtpBtn.disabled = true;

                    document.getElementById('auth-step-phone').classList.add('hidden');
                    document.getElementById('auth-step-otp').classList.remove('hidden');
                    document.getElementById('otp-sent-phone-display').textContent = apiResult.phone || `+91 ${phone}`;

                    // Auto focus first OTP digit
                    const firstOtpInput = document.querySelector('.otp-digit-input');
                    if (firstOtpInput) firstOtpInput.focus();

                    // Start 30s Countdown
                    startOtpTimer();
                } else {
                    // If API failed or server not running, fallback with informative toast
                    const errMsg = apiResult?.message || 'Failed to dispatch OTP. Please check backend server.';
                    showToast(errMsg, 'error');
                    
                    // Fallback transition for uninterrupted demo
                    setTimeout(() => {
                        const otpInputs = document.querySelectorAll('.otp-digit-input');
                        otpInputs.forEach(inp => { inp.value = ''; });
                        if (verifyOtpBtn) verifyOtpBtn.disabled = true;
                        document.getElementById('auth-step-phone').classList.add('hidden');
                        document.getElementById('auth-step-otp').classList.remove('hidden');
                        document.getElementById('otp-sent-phone-display').textContent = `+91 ${phone}`;
                        startOtpTimer();
                    }, 800);
                }
            } catch (err) {
                console.error('Error sending OTP:', err);
                showToast('Network error while requesting OTP', 'error');
            } finally {
                getOtpBtn.disabled = false;
                getOtpBtn.innerHTML = originalBtnContent;
            }
        });
    }

    // Resend OTP Button Handler
    if (resendBtn && mobileInput) {
        resendBtn.addEventListener('click', async () => {
            const phone = mobileInput.value.trim();
            if (!phone) return;
            showToast('Resending OTP code...', 'refresh');
            if (window.AgriMitraAPI) {
                const res = await window.AgriMitraAPI.auth.sendOtp(phone, 'sms');
                if (res.success) {
                    showToast(res.isDevMode ? 'New OTP requested (enter 123456 or Twilio OTP)' : 'New OTP sent via SMS', 'sms');
                    const otpInputs = document.querySelectorAll('.otp-digit-input');
                    otpInputs.forEach(inp => { inp.value = ''; });
                    if (verifyOtpBtn) verifyOtpBtn.disabled = true;
                    if (otpInputs[0]) otpInputs[0].focus();
                }
            }
            startOtpTimer();
        });
    }

    // Voice Call OTP Button Handler (bypasses India SMS DLT carrier filtering)
    const voiceCallOtpBtn = document.getElementById('otp-voice-call-btn');
    if (voiceCallOtpBtn && mobileInput) {
        voiceCallOtpBtn.addEventListener('click', async () => {
            const phone = mobileInput.value.trim() || AppState.profile.mobile;
            if (!phone) {
                showToast('Please enter your mobile number first', 'error');
                return;
            }
            const origHtml = voiceCallOtpBtn.innerHTML;
            voiceCallOtpBtn.disabled = true;
            voiceCallOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[15px]">progress_activity</span> Calling...';
            try {
                if (window.AgriMitraAPI) {
                    const res = await window.AgriMitraAPI.auth.sendOtp(phone, 'call');
                    if (res.success) {
                        const devOtp = res.devCode || res.devOtp;
                        if (res.isDevMode && devOtp) {
                            showToast(res.message || `[Dev Mode] OTP: ${devOtp}`, 'call');
                        } else {
                            showToast(`📞 Calling ${res.phone || '+91 ' + phone} with your 6-digit OTP!`, 'call', 6000);
                        }
                    } else {
                        showToast(res.message || 'Could not initiate voice call OTP', 'error');
                    }
                }
            } catch (err) {
                showToast('Network error while initiating voice call OTP', 'error');
            } finally {
                voiceCallOtpBtn.disabled = false;
                voiceCallOtpBtn.innerHTML = origHtml;
            }
        });
    }

    // OTP Auto-advance inputs and paste handler (Supports 4 to 6-digit Twilio codes)
    const otpInputs = document.querySelectorAll('.otp-digit-input');
    otpInputs.forEach((input, idx) => {
        input.addEventListener('input', (e) => {
            const val = e.target.value;
            input.classList.remove('otp-digit-error', 'otp-digit-verified', 'otp-digit-pop');
            if (val.length >= 1) {
                input.value = val.slice(-1);
                void input.offsetWidth;
                input.classList.add('otp-digit-pop');
                if (idx < otpInputs.length - 1) {
                    otpInputs[idx + 1].focus();
                }
            }
            const enteredCount = Array.from(otpInputs).filter(i => i.value.length === 1).length;
            if (verifyOtpBtn) verifyOtpBtn.disabled = enteredCount < 4;
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace') {
                if (!input.value && idx > 0) {
                    otpInputs[idx - 1].focus();
                }
            } else if (e.key === 'ArrowLeft' && idx > 0) {
                otpInputs[idx - 1].focus();
            } else if (e.key === 'ArrowRight' && idx < otpInputs.length - 1) {
                otpInputs[idx + 1].focus();
            }
        });

        input.addEventListener('paste', (e) => {
            e.preventDefault();
            const pasteData = (e.clipboardData || window.clipboardData).getData('text').trim();
            const digits = pasteData.replace(/\D/g, '').split('');
            digits.forEach((digit, dIdx) => {
                if (otpInputs[dIdx]) {
                    otpInputs[dIdx].value = digit;
                }
            });
            const nextEmpty = Array.from(otpInputs).findIndex(i => !i.value);
            if (nextEmpty !== -1) {
                otpInputs[nextEmpty].focus();
            } else if (otpInputs.length > 0) {
                otpInputs[otpInputs.length - 1].focus();
            }
            if (verifyOtpBtn) verifyOtpBtn.disabled = digits.length < 4;
        });
    });

    if (verifyOtpBtn) {
        const otpContainer = document.getElementById('otp-inputs-container');
        const animStatus = document.getElementById('otp-anim-status');
        const animRing = document.getElementById('otp-anim-ring');
        const animIcon = document.getElementById('otp-anim-icon');
        const animTitle = document.getElementById('otp-anim-title');
        const animBar = document.getElementById('otp-anim-bar');

        const setOtpAnimState = (state, msg) => {
            if (!animStatus) return;
            if (state === 'hidden') {
                animStatus.classList.add('hidden');
                return;
            }
            animStatus.classList.remove('hidden');
            const orbit = animRing ? animRing.querySelector('.otp-orbit-ring') : null;
            if (state === 'verifying') {
                animStatus.className = 'rounded-2xl p-3.5 bg-secondary-container/35 border border-secondary/30 flex items-center justify-center gap-3 transition-all';
                if (orbit) orbit.classList.remove('hidden');
                if (animIcon) {
                    animIcon.textContent = 'verified_user';
                    animIcon.className = 'material-symbols-outlined text-[20px] text-secondary';
                }
                if (animTitle) animTitle.textContent = msg || 'Verifying OTP code...';
                if (animBar) animBar.className = 'h-full bg-secondary rounded-full otp-sweep-bar';
            } else if (state === 'success') {
                animStatus.className = 'rounded-2xl p-3.5 bg-secondary-container border border-secondary flex items-center justify-center gap-3 transition-all otp-verified-pop';
                if (orbit) orbit.classList.add('hidden');
                if (animIcon) {
                    animIcon.textContent = 'check_circle';
                    animIcon.className = 'material-symbols-outlined text-[26px] text-secondary otp-verified-pop';
                }
                if (animTitle) animTitle.textContent = msg || 'OTP Verified! Opening your farm...';
                if (animBar) {
                    animBar.className = 'h-full bg-secondary rounded-full transition-all duration-300';
                    animBar.style.width = '100%';
                }
            }
        };

        const playOtpSuccessAnimation = async (message) => {
            setOtpAnimState('success', message);
            otpInputs.forEach((inp, i) => {
                if (inp.value) {
                    setTimeout(() => inp.classList.add('otp-digit-verified'), i * 55);
                }
            });
            await new Promise(r => setTimeout(r, 650));
        };

        const playOtpErrorAnimation = () => {
            setOtpAnimState('hidden');
            if (otpContainer) {
                otpContainer.classList.remove('otp-shake');
                void otpContainer.offsetWidth;
                otpContainer.classList.add('otp-shake');
            }
            otpInputs.forEach(inp => inp.classList.add('otp-digit-error'));
        };

        verifyOtpBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const code = Array.from(otpInputs).map(i => i.value).join('').trim();
            const phone = mobileInput ? mobileInput.value.trim() : AppState.profile.mobile;

            if (code.length < 4) {
                playOtpErrorAnimation();
                showToast('Please enter the OTP verification code', 'error');
                return;
            }

            // Animated Loading State
            const originalBtnContent = verifyOtpBtn.innerHTML;
            verifyOtpBtn.disabled = true;
            verifyOtpBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Verifying OTP...';
            setOtpAnimState('verifying', 'Verifying OTP code...');

            try {
                let verifyResult = null;
                if (window.AgriMitraAPI) {
                    verifyResult = await window.AgriMitraAPI.auth.verifyOtp(phone, code);
                }

                if (verifyResult && verifyResult.success) {
                    const u = verifyResult.user;
                    const isRegistered = Boolean(verifyResult.onboardingCompleted || (u && u.onboardingCompleted));

                    if (isRegistered && u) {
                        AppState.profile.mobile = u.phone || phone;
                        AppState.profile.name = u.name || AppState.profile.name;
                        AppState.profile.age = u.age || AppState.profile.age;
                        AppState.profile.area = u.area || AppState.profile.area;
                        AppState.profile.pincode = u.pincode || AppState.profile.pincode;
                        AppState.profile.language = u.language || AppState.profile.language;
                        AppState.profile.landSize = u.landSize || AppState.profile.landSize;
                        AppState.profile.soilType = u.soilType || AppState.profile.soilType;
                        AppState.profile.location = u.location || u.area || AppState.profile.location;
                        AppState.profile.crops = Array.isArray(u.crops) && u.crops.length ? u.crops : AppState.profile.crops;
                        AppState.profile.primaryCrop = u.primaryCrop || (AppState.profile.crops && AppState.profile.crops[0]) || AppState.profile.primaryCrop;
                        AppState.profile.cropStage = u.cropStage || AppState.profile.cropStage;
                        AppState.profile.photoUrl = u.photoUrl || AppState.profile.photoUrl || '';
                        AppState.profile.approvalStatus = u.approvalStatus || 'APPROVED';
                        AppState.profile.rejectionReason = u.rejectionReason || '';
                        AppState.profile.onboardingCompleted = true;

                        syncFieldsWithUserProfile();
                        localStorage.setItem('agrimitra_onboarding_completed', 'true');
                        saveState();
                        await playOtpSuccessAnimation(`Verified! Welcome back, ${AppState.profile.name}`);
                        if (AppState.profile.approvalStatus !== 'APPROVED') {
                            showToast('Your account is waiting for Admin approval.', 'hourglass_top');
                            navigateTo('onboarding-pending');
                        } else {
                            showToast(`Welcome back, ${AppState.profile.name}!`, 'check_circle');
                            navigateTo('home');
                        }
                    } else {
                        // New farmer: clear all prefilled profile & form fields
                        AppState.profile.mobile = (u && u.phone) || phone;
                        AppState.profile.name = '';
                        AppState.profile.age = '';
                        AppState.profile.area = '';
                        AppState.profile.pincode = '';
                        AppState.profile.location = '';
                        AppState.profile.landSize = 1;
                        AppState.profile.crops = [];
                        AppState.profile.primaryCrop = '';
                        AppState.profile.onboardingCompleted = false;
                        AppState.fields = [];
                        localStorage.removeItem('agrimitra_onboarding_completed');
                        localStorage.removeItem('agrimitra_fields');
                        resetOnboardingFormFields();
                        saveState();
                        await playOtpSuccessAnimation('OTP Verified! Setting up your farm...');
                        showToast('Phone verified! Please enter your farm details.', 'check_circle');
                        navigateTo('onboarding-farm');
                    }
                } else if (code === '123456' || code === '4321') {
                    // Demo bypass fallback
                    const savedPhone = (AppState.profile.mobile || '').replace(/\D/g, '').slice(-10);
                    const enteredPhone = (phone || '').replace(/\D/g, '').slice(-10);
                    const hasLocalProfile = localStorage.getItem('agrimitra_onboarding_completed') === 'true' && savedPhone && savedPhone === enteredPhone;
                    await playOtpSuccessAnimation('OTP Verified! Opening AgriMitra...');
                    showToast(`OTP ${code} verified (Demo Mode)`, 'check_circle');
                    navigateTo(hasLocalProfile ? 'home' : 'onboarding-farm');
                } else {
                    playOtpErrorAnimation();
                    showToast(verifyResult?.message || 'Invalid or expired OTP code', 'error');
                }
            } catch (err) {
                console.error('Error verifying OTP:', err);
                playOtpErrorAnimation();
                showToast('Network error during verification', 'error');
            } finally {
                verifyOtpBtn.disabled = false;
                verifyOtpBtn.innerHTML = originalBtnContent;
            }
        });
    }

    // Step 3: Farmer Personal & Farm Details
    const nameInput = document.getElementById('farmer-name-input');
    const ageInput = document.getElementById('farmer-age-input');
    const areaInput = document.getElementById('farmer-area-input');
    const pincodeInput = document.getElementById('farmer-pincode-input');
    const landInput = document.getElementById('farm-land-size-input');
    const soilSelect = document.getElementById('farm-soil-select');
    const decBtn = document.getElementById('farm-land-dec');
    const incBtn = document.getElementById('farm-land-inc');
    const farmNextBtn = document.getElementById('onboard-farm-next-btn');

    // Helper to clear onboarding form inputs for a fresh farmer registration
    function resetOnboardingFormFields() {
        if (nameInput) nameInput.value = '';
        if (ageInput) ageInput.value = '';
        if (areaInput) areaInput.value = '';
        if (pincodeInput) pincodeInput.value = '';
        if (landInput) landInput.value = '';
        if (soilSelect) soilSelect.selectedIndex = 0;
        const gpsBtnEl = document.getElementById('gps-detect-btn');
        if (gpsBtnEl) {
            gpsBtnEl.innerHTML = '<span class="material-symbols-outlined text-[14px]">my_location</span> <span data-i18n="detectGps">Detect GPS</span>';
        }
        document.querySelectorAll('.crop-select-card').forEach(c => c.classList.remove('selected'));
    }

    if (decBtn && landInput) {
        decBtn.addEventListener('click', () => {
            let val = parseInt(landInput.value) || 5;
            if (val > 1) landInput.value = val - 1;
        });
    }
    if (incBtn && landInput) {
        incBtn.addEventListener('click', () => {
            let val = parseInt(landInput.value) || 5;
            landInput.value = val + 1;
        });
    }

    document.querySelectorAll('.quick-acre-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const acres = btn.getAttribute('data-acres');
            if (landInput) landInput.value = acres;
        });
    });

    // Real Browser GPS Location Detection + Reverse Geocoding
    const gpsBtn = document.getElementById('gps-detect-btn');
    if (gpsBtn) {
        gpsBtn.addEventListener('click', () => {
            if (!navigator.geolocation) {
                showToast('GPS is not supported by this browser. Please enter your area manually.', 'error');
                return;
            }

            const defaultBtnHtml = '<span class="material-symbols-outlined text-[14px]">my_location</span> <span data-i18n="detectGps">Detect GPS</span>';
            gpsBtn.disabled = true;
            gpsBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[14px]">progress_activity</span> Detecting...';

            navigator.geolocation.getCurrentPosition(
                async (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    AppState.profile.lat = lat;
                    AppState.profile.lng = lng;

                    let detectedArea = '';
                    let detectedPincode = '';

                    try {
                        const nomRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, {
                            headers: { 'Accept': 'application/json' }
                        });
                        if (nomRes.ok) {
                            const nomData = await nomRes.json();
                            const addr = nomData.address || {};
                            const locality = addr.village || addr.town || addr.city || addr.suburb || addr.county || addr.state_district || '';
                            const state = addr.state || '';
                            detectedArea = [locality, state].filter(Boolean).join(', ');
                            detectedPincode = (addr.postcode || '').replace(/\s+/g, '').slice(0, 6);
                        }
                    } catch (nomErr) {
                        console.warn('Nominatim reverse geocode failed, trying fallback:', nomErr.message);
                    }

                    if (!detectedArea) {
                        try {
                            const bdcRes = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`);
                            if (bdcRes.ok) {
                                const bdcData = await bdcRes.json();
                                const locality = bdcData.locality || bdcData.city || '';
                                const state = bdcData.principalSubdivision || '';
                                detectedArea = [locality, state].filter(Boolean).join(', ');
                                if (!detectedPincode && bdcData.postcode) {
                                    detectedPincode = bdcData.postcode.replace(/\s+/g, '').slice(0, 6);
                                }
                            }
                        } catch (bdcErr) {
                            console.warn('BigDataCloud reverse geocode failed:', bdcErr.message);
                        }
                    }

                    if (!detectedArea) {
                        detectedArea = `GPS: ${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
                    }

                    if (areaInput) areaInput.value = detectedArea;
                    if (pincodeInput && detectedPincode) pincodeInput.value = detectedPincode;

                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = '<span class="material-symbols-outlined text-[14px]">check</span> GPS Detected';
                    showToast(
                        detectedPincode
                            ? `GPS detected: ${detectedArea} (${detectedPincode})`
                            : `GPS detected: ${detectedArea}`,
                        'location_on'
                    );
                },
                (error) => {
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = defaultBtnHtml;
                    let msg = 'Unable to detect GPS location. Please enter your area manually.';
                    if (error.code === error.PERMISSION_DENIED) {
                        msg = 'Location permission denied. Please allow location access in your browser.';
                    } else if (error.code === error.POSITION_UNAVAILABLE) {
                        msg = 'Location information is unavailable on this device.';
                    } else if (error.code === error.TIMEOUT) {
                        msg = 'GPS detection timed out. Please try again.';
                    }
                    showToast(msg, 'error');
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
            );
        });
    }

    // Validate and proceed to Crop Selection
    if (farmNextBtn) {
        farmNextBtn.addEventListener('click', () => {
            const name = nameInput ? nameInput.value.trim() : '';
            const age = ageInput ? parseInt(ageInput.value) : 0;
            const area = areaInput ? areaInput.value.trim() : '';
            const pincode = pincodeInput ? pincodeInput.value.trim() : '';

            if (!name || name.length < 2) {
                showToast('Please enter your full name', 'error');
                if (nameInput) nameInput.focus();
                return;
            }
            if (!age || age < 18 || age > 100) {
                showToast('Please enter a valid age (18 - 100)', 'error');
                if (ageInput) ageInput.focus();
                return;
            }
            if (!pincode || pincode.length < 6) {
                showToast('Please enter a valid 6-digit postal pincode', 'error');
                if (pincodeInput) pincodeInput.focus();
                return;
            }
            if (!area || area.length < 2) {
                showToast('Please enter your farm area or village', 'error');
                if (areaInput) areaInput.focus();
                return;
            }

            // Save to local AppState
            AppState.profile.name = name;
            AppState.profile.age = age;
            AppState.profile.area = area;
            AppState.profile.location = area;
            AppState.profile.pincode = pincode;
            if (landInput) AppState.profile.landSize = parseInt(landInput.value) || 5;
            if (soilSelect) AppState.profile.soilType = soilSelect.value;

            saveState();
            showToast(`Details saved for ${name}! Now select your crops.`, 'check_circle');
            navigateTo('onboarding-crops');
        });
    }

    // Step 4: Crop Multi-Select & Stage
    document.querySelectorAll('.crop-select-card').forEach(card => {
        card.addEventListener('click', () => {
            card.classList.toggle('selected');
        });
    });

    document.querySelectorAll('.stage-select-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.stage-select-chip').forEach(c => {
                c.classList.remove('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
                c.classList.add('bg-surface', 'text-on-surface-variant');
            });
            chip.classList.add('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
            AppState.profile.cropStage = chip.getAttribute('data-stage') || 'Flowering Stage';
        });
    });

    // Final Onboarding Completion -> Save to MongoDB Atlas!
    const completeOnboardingBtn = document.getElementById('complete-onboarding-btn');
    if (completeOnboardingBtn) {
        completeOnboardingBtn.addEventListener('click', async () => {
            const selectedCrops = [];
            document.querySelectorAll('.crop-select-card.selected').forEach(c => {
                selectedCrops.push(c.getAttribute('data-crop'));
            });

            if (selectedCrops.length === 0) {
                selectedCrops.push('Rice / Paddy');
            }

            AppState.profile.crops = selectedCrops;
            AppState.profile.primaryCrop = selectedCrops[0];
            if (!AppState.profile.cropStage) {
                const selectedChip = document.querySelector('.stage-select-chip.bg-secondary-container');
                AppState.profile.cropStage = selectedChip ? (selectedChip.getAttribute('data-stage') || 'Flowering Stage') : 'Flowering Stage';
            }
            
            // Synchronize field models, acreages, and IoT telemetry with user's crops & land size
            syncFieldsWithUserProfile();
            localStorage.setItem('agrimitra_onboarding_completed', 'true');
            saveState();

            // Button loading state
            const originalBtnText = completeOnboardingBtn.innerHTML;
            completeOnboardingBtn.disabled = true;
            completeOnboardingBtn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span> Saving Profile...';

            let savedApproval = 'PENDING';
            try {
                // Asynchronously save complete profile (Name, Age, Area, Pincode, Crops) to MongoDB Atlas
                if (window.AgriMitraAPI && window.AgriMitraAPI.auth.isLoggedIn()) {
                    const res = await window.AgriMitraAPI.auth.updateProfile({
                        name: AppState.profile.name,
                        age: AppState.profile.age,
                        area: AppState.profile.area,
                        pincode: AppState.profile.pincode,
                        language: AppState.profile.language || AppState.currentLanguage,
                        landSize: AppState.profile.landSize,
                        soilType: AppState.profile.soilType,
                        location: AppState.profile.area || AppState.profile.location,
                        crops: AppState.profile.crops,
                        primaryCrop: AppState.profile.primaryCrop,
                        cropStage: AppState.profile.cropStage,
                    });
                    if (res && res.user && res.user.approvalStatus) {
                        savedApproval = res.user.approvalStatus;
                    }
                    console.log('MongoDB Atlas update response:', res);
                }
            } catch (saveErr) {
                console.warn('MongoDB Atlas profile sync notice:', saveErr.message);
            } finally {
                completeOnboardingBtn.disabled = false;
                completeOnboardingBtn.innerHTML = originalBtnText;
            }

            AppState.profile.approvalStatus = savedApproval;
            saveState();

            if (savedApproval === 'APPROVED') {
                showToast(`Welcome ${AppState.profile.name}! All details & crops saved in MongoDB Atlas.`, 'verified');
                navigateTo('home');
            } else {
                showToast(`Registration submitted for ${AppState.profile.name}! Waiting for Admin approval.`, 'hourglass_top');
                navigateTo('onboarding-pending');
            }
        });
    }
}

function renderPendingApprovalView() {
    const p = AppState.profile || {};
    const status = p.approvalStatus || 'PENDING';
    const isRejected = status === 'REJECTED';

    const iconWrap = document.getElementById('pending-status-icon-wrap');
    const iconEl = document.getElementById('pending-status-icon');
    const titleEl = document.getElementById('pending-status-title');
    const subEl = document.getElementById('pending-status-subtitle');

    if (iconWrap) {
        iconWrap.className = isRejected
            ? 'w-16 h-16 rounded-full bg-error-container text-error mx-auto flex items-center justify-center shadow-sm'
            : 'w-16 h-16 rounded-full bg-tertiary-container text-on-tertiary-container mx-auto flex items-center justify-center shadow-sm';
    }
    if (iconEl) {
        iconEl.textContent = isRejected ? 'cancel' : 'hourglass_top';
        iconEl.classList.toggle('animate-pulse', !isRejected);
    }
    if (titleEl) {
        titleEl.textContent = isRejected ? 'Registration Not Approved' : 'Waiting for Admin Approval';
    }
    if (subEl) {
        subEl.textContent = isRejected
            ? (p.rejectionReason ? `Reason: ${p.rejectionReason}` : 'Your registration was rejected by AgriMitra Admin.')
            : 'Your farmer registration and farm details have been submitted. Once an AgriMitra Admin approves your account, you can access the full Smart Farm portal.';
    }

    const nEl = document.getElementById('pending-farmer-name');
    const mEl = document.getElementById('pending-farmer-mobile');
    const lEl = document.getElementById('pending-farmer-location');
    const cEl = document.getElementById('pending-farmer-crops');
    if (nEl) nEl.textContent = p.name || '--';
    if (mEl) mEl.textContent = p.mobile || p.phone || '--';
    if (lEl) lEl.textContent = p.location || p.area || '--';
    if (cEl) cEl.textContent = (Array.isArray(p.crops) && p.crops.length ? p.crops.join(', ') : p.primaryCrop) || '--';

    const checkBtn = document.getElementById('pending-check-status-btn');
    if (checkBtn) {
        checkBtn.onclick = async () => {
            if (!window.AgriMitraAPI || !window.AgriMitraAPI.auth) return;
            checkBtn.disabled = true;
            try {
                const me = await window.AgriMitraAPI.auth.getProfile();
                const u = me && me.user;
                if (u && u.approvalStatus === 'APPROVED') {
                    AppState.profile.approvalStatus = 'APPROVED';
                    saveState();
                    showToast('Account approved by Admin! Welcome to AgriMitra 360°.', 'check_circle');
                    navigateTo('home');
                } else {
                    if (u && u.approvalStatus) {
                        AppState.profile.approvalStatus = u.approvalStatus;
                        AppState.profile.rejectionReason = u.rejectionReason || '';
                        saveState();
                        renderPendingApprovalView();
                    }
                    showToast(u && u.approvalStatus === 'REJECTED' ? 'Registration was rejected by Admin.' : 'Still waiting for Admin approval.', 'hourglass_top');
                }
            } catch (_) {
                showToast('Unable to check status right now.', 'error');
            } finally {
                checkBtn.disabled = false;
            }
        };
    }

    const logoutBtn = document.getElementById('pending-logout-btn');
    if (logoutBtn) {
        logoutBtn.onclick = () => {
            if (typeof window.logoutFarmer === 'function') window.logoutFarmer();
        };
    }
}

let otpTimerInterval = null;
function startOtpTimer() {
    clearInterval(otpTimerInterval);
    let seconds = 30;
    const timerEl = document.getElementById('otp-timer-display');
    const resendBtn = document.getElementById('otp-resend-btn');
    if (resendBtn) resendBtn.disabled = true;

    otpTimerInterval = setInterval(() => {
        seconds--;
        if (timerEl) timerEl.textContent = `00:${seconds < 10 ? '0' + seconds : seconds}`;
        if (seconds <= 0) {
            clearInterval(otpTimerInterval);
            if (resendBtn) resendBtn.disabled = false;
            if (timerEl) timerEl.textContent = 'Code expired. Tap Resend.';
        }
    }, 1000);
}

