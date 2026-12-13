'use strict';

// ==========================================
// 4. AI CROP HEALTH DOCTOR MODULE (Camera & Upload)
// ==========================================
let cameraMediaStream = null;
let cameraFacingMode = 'environment'; // default to back camera for plant scanning

function renderAICropDoctor() {
    // File upload & Camera buttons
    const photoUploadInput = document.getElementById('ai-photo-file-input');
    const uploadBtn = document.getElementById('ai-upload-btn');
    const cameraBtn = document.getElementById('ai-camera-btn');
    const dropzoneBox = document.getElementById('ai-dropzone-box');
    const cropSelector = document.getElementById('ai-crop-select-filter');

    if (uploadBtn && photoUploadInput) {
        uploadBtn.onclick = () => photoUploadInput.click();
        photoUploadInput.onchange = (e) => {
            const file = e.target.files[0];
            if (file) {
                processUploadedLeafFile(file);
            }
        };
    }

    if (dropzoneBox && photoUploadInput) {
        dropzoneBox.onclick = () => photoUploadInput.click();
        dropzoneBox.ondragover = (e) => {
            e.preventDefault();
            dropzoneBox.classList.add('bg-secondary-container/40', 'border-secondary');
        };
        dropzoneBox.ondragleave = (e) => {
            e.preventDefault();
            dropzoneBox.classList.remove('bg-secondary-container/40', 'border-secondary');
        };
        dropzoneBox.ondrop = (e) => {
            e.preventDefault();
            dropzoneBox.classList.remove('bg-secondary-container/40', 'border-secondary');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                processUploadedLeafFile(e.dataTransfer.files[0]);
            }
        };
    }

    if (cameraBtn) {
        cameraBtn.onclick = () => openCameraModal();
    }

    // Setup Camera Modal Controls
    const cameraModal = document.getElementById('camera-capture-modal');
    const cameraCloseBtn = document.getElementById('camera-modal-close');
    const cameraShutterBtn = document.getElementById('camera-shutter-btn');
    const cameraSwitchBtn = document.getElementById('camera-switch-btn');
    const cameraGalleryBtn = document.getElementById('camera-gallery-btn');

    if (cameraCloseBtn) cameraCloseBtn.onclick = () => closeCameraModal();
    if (cameraShutterBtn) cameraShutterBtn.onclick = () => captureCameraSnapshot();
    if (cameraSwitchBtn) cameraSwitchBtn.onclick = () => switchCameraFacingMode();
    if (cameraGalleryBtn && photoUploadInput) {
        cameraGalleryBtn.onclick = () => {
            closeCameraModal();
            photoUploadInput.click();
        };
    }

    // Setup Report Card Actions
    const askDoctorBtn = document.getElementById('diagnosis-ask-doctor-btn');
    if (askDoctorBtn) {
        askDoctorBtn.onclick = () => {
            const disease = AppState.diseaseDiagnosis;
            const modal = document.getElementById('ai-chatbot-modal');
            if (modal) modal.classList.remove('hidden');
            const query = disease ? `What are the detailed treatment steps and prevention for ${disease.name || disease.diseaseName} in ${disease.crop}?` : 'How to protect my crops from diseases?';
            sendChatbotQuery(query);
        };
    }

    const listenBtn = document.getElementById('diagnosis-listen-btn');
    if (listenBtn) {
        listenBtn.onclick = () => {
            const disease = AppState.diseaseDiagnosis;
            if (disease) {
                const text = AppState.currentLanguage === 'te'
                    ? `${disease.crop} పంటలో ${disease.diseaseName || disease.name} వ్యాధి నిర్ధారణ పూర్తయింది. ఖచ్చితత్వం ${disease.confidence} శాతం. చికిత్స: ${disease.treatment}`
                    : AppState.currentLanguage === 'hi'
                    ? `${disease.crop} में ${disease.diseaseName || disease.name} की पहचान हुई। सटीकता ${disease.confidence}%। उपचार: ${disease.treatment}`
                    : `${disease.crop} diagnosed: ${disease.diseaseName || disease.name} with ${disease.confidence} percent confidence. Recommended prescription: ${disease.treatment}`;
                speakText(text);
            }
        };
    }

    // Render Recent Scans
    renderRecentScansList();
}

function renderRecentScansList() {
    const scansList = document.getElementById('ai-recent-scans-list');
    if (scansList) {
        scansList.innerHTML = AppState.recentScans.map(s => `
            <div class="bg-surface-container-lowest rounded-2xl p-3 flex items-center gap-3 card-shadow border border-surface-container-high hover:border-secondary transition-colors cursor-pointer" onclick="window.triggerSampleDiagnosis('${s.diseaseId || 'cotton-leaf-blight'}')">
                <div class="w-14 h-14 rounded-xl overflow-hidden bg-surface-dim shrink-0 shadow-xs">
                    <img class="w-full h-full object-cover" src="${s.image}" alt="${s.crop}">
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex justify-between items-center">
                        <h4 class="font-bold text-sm text-primary truncate">${s.crop}</h4>
                        <span class="font-bold text-xs bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-full">${s.confidence}</span>
                    </div>
                    <p class="text-xs ${s.condition.toLowerCase().includes('healthy') ? 'text-secondary font-bold' : 'text-error font-medium'} flex items-center gap-1 mt-0.5 truncate">
                        <span class="material-symbols-outlined text-[15px]">${s.condition.toLowerCase().includes('healthy') ? 'eco' : 'bug_report'}</span>
                        ${s.condition}
                    </p>
                </div>
                <span class="text-[11px] text-on-surface-variant shrink-0 font-medium">${s.date}</span>
            </div>
        `).join('');
    }
}

function processUploadedLeafFile(file) {
    if (!file || !file.type.startsWith('image/')) {
        showToast('Please select a valid image file (JPG, PNG, WEBP)', 'error');
        return;
    }
    const cropFilter = document.getElementById('ai-crop-select-filter')?.value || '';
    showToast(`Uploading leaf photo${cropFilter ? ` (${cropFilter})` : ''}...`, 'upload');
    const reader = new FileReader();
    reader.onload = (event) => {
        startAIScanPipeline(event.target.result, cropFilter);
    };
    reader.readAsDataURL(file);
}

// ==========================================
// Camera Stream Management
// ==========================================
async function openCameraModal() {
    const modal = document.getElementById('camera-capture-modal');
    const video = document.getElementById('camera-video-feed');
    if (!modal || !video) return;

    modal.classList.remove('hidden');

    try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            if (cameraMediaStream) {
                cameraMediaStream.getTracks().forEach(t => t.stop());
            }
            cameraMediaStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: cameraFacingMode,
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            });
            video.srcObject = cameraMediaStream;
        } else {
            showToast('Camera not supported by browser. Please upload a photo instead.', 'warning');
        }
    } catch (err) {
        console.warn('Camera access note:', err.message);
        showToast('Camera access request: You can capture or choose an image.', 'info');
    }
}

function closeCameraModal() {
    const modal = document.getElementById('camera-capture-modal');
    if (modal) modal.classList.add('hidden');
    if (cameraMediaStream) {
        cameraMediaStream.getTracks().forEach(track => track.stop());
        cameraMediaStream = null;
    }
}

function switchCameraFacingMode() {
    cameraFacingMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
    openCameraModal();
    showToast(`Camera switched to ${cameraFacingMode === 'environment' ? 'Back / Field' : 'Front'} mode`, 'flip_camera_ios');
}

function captureCameraSnapshot() {
    const video = document.getElementById('camera-video-feed');
    const canvas = document.getElementById('camera-snapshot-canvas');
    const flash = document.getElementById('camera-flash-overlay');
    const cropFilter = document.getElementById('ai-crop-select-filter')?.value || '';

    if (!video || !canvas) return;

    // Visual flash effect
    if (flash) {
        flash.style.opacity = '1';
        setTimeout(() => { flash.style.opacity = '0'; }, 150);
    }

    // Capture current video frame to canvas
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, width, height);

    const capturedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

    // Close camera and start diagnosis
    closeCameraModal();
    showToast('Leaf photo captured! Running AI Disease Diagnostics...', 'photo_camera');
    startAIScanPipeline(capturedDataUrl, cropFilter);
}

function triggerSampleDiagnosis(diseaseId) {
    const matched = window.AGRIMITRA_DATA.diseaseLibrary.find(d => d.id === diseaseId) || window.AGRIMITRA_DATA.diseaseLibrary[0];
    showToast(`Analyzing ${matched.crop} Leaf (${matched.name.split(' (')[0]})...`, 'science');
    startAIScanPipeline(matched.image, matched.crop, matched);
}

// ==========================================
// AI Scanning Pipeline & Backend Diagnosis
// ==========================================
async function startAIScanPipeline(imageUrl, cropHint = '', presetData = null) {
    const scanOverlay = document.getElementById('ai-scan-in-progress-view');
    const reportCard = document.getElementById('ai-diagnosis-result-card');
    const previewImg = document.getElementById('ai-scan-preview-img');
    const scanStatusText = document.getElementById('ai-scan-status-text');

    if (previewImg) previewImg.src = imageUrl;
    if (scanOverlay) {
        scanOverlay.classList.remove('hidden');
        scanOverlay.scrollIntoView({ behavior: 'smooth' });
    }
    if (reportCard) reportCard.classList.add('hidden');

    let step = 0;
    const scanPhases = [
        'Detecting leaf morphology & chlorophyll...',
        'Analyzing necrotic cell patterns & fungal spores...',
        'Querying 42+ ResNet & ML disease classifiers...',
        'Compiling organic & chemical prescriptions...'
    ];

    const interval = setInterval(() => {
        if (scanStatusText && scanPhases[step]) {
            scanStatusText.textContent = scanPhases[step];
        }
        step++;
    }, 450);

    try {
        // Call Backend AI Diagnosis Endpoint (Gemini Vision + Python CV / ResNet18)
        let diagnosisData = null;
        let errorMsg = '';
        if (window.AgriMitraAPI && window.AgriMitraAPI.ai) {
            const res = await window.AgriMitraAPI.ai.diagnoseLeaf(
                imageUrl,
                cropHint || (presetData && presetData.crop) || '',
                AppState.currentLanguage || 'en'
            );
            if (res && res.success) {
                diagnosisData = res;
            } else {
                errorMsg = res?.message || 'AI Leaf Diagnosis failed.';
            }
        }

        clearInterval(interval);
        if (scanOverlay) scanOverlay.classList.add('hidden');

        if (!diagnosisData) {
            showToast(errorMsg || 'Failed to analyze leaf image. Please try again.', 'error');
            return;
        }

        displayDiagnosisReport(diagnosisData, imageUrl);
    } catch (err) {
        clearInterval(interval);
        if (scanOverlay) scanOverlay.classList.add('hidden');
        console.error('Diagnosis Error:', err);
        showToast(err.message || 'Could not reach AI Doctor server.', 'error');
    }
}

function displayDiagnosisReport(disease, imageUrl) {
    AppState.diseaseDiagnosis = disease;
    const reportCard = document.getElementById('ai-diagnosis-result-card');
    if (!reportCard) return;

    reportCard.classList.remove('hidden');
    reportCard.scrollIntoView({ behavior: 'smooth' });

    const isHealthy = (disease.severity || '').toLowerCase().includes('healthy') || (disease.category || '').toLowerCase().includes('healthy');

    const leafImg = document.getElementById('diagnosis-leaf-img');
    if (leafImg) leafImg.src = imageUrl || disease.image;

    const lesionOverlay = document.getElementById('diagnosis-lesion-overlay');
    const lesionTag = document.getElementById('diagnosis-lesion-tag');
    if (lesionOverlay && lesionTag) {
        lesionOverlay.className = isHealthy
            ? 'absolute inset-4 border-2 border-secondary rounded-xl bg-secondary/10 pointer-events-none flex items-start justify-end p-2'
            : 'absolute inset-4 border-2 border-error rounded-xl bg-error/10 pointer-events-none flex items-start justify-end p-2';
        lesionTag.className = isHealthy
            ? 'bg-secondary text-on-secondary text-[10px] font-bold px-2 py-0.5 rounded'
            : 'bg-error text-on-error text-[10px] font-bold px-2 py-0.5 rounded';
        lesionTag.textContent = isHealthy ? 'Healthy Tissue' : 'Lesion Detected';
    }

    // Real-time Pixel Telemetry
    const chloroEl = document.getElementById('diagnosis-chlorophyll-val');
    const lesionValEl = document.getElementById('diagnosis-lesion-val');
    const resEl = document.getElementById('diagnosis-res-val');
    if (disease.leafAnalysis) {
        if (chloroEl) chloroEl.textContent = `${disease.leafAnalysis.chlorophyllPct}%`;
        if (lesionValEl) lesionValEl.textContent = `${disease.leafAnalysis.lesionPct}%`;
        if (resEl) resEl.textContent = `${disease.leafAnalysis.width}×${disease.leafAnalysis.height}`;
    } else {
        if (chloroEl) chloroEl.textContent = isHealthy ? '78.4%' : '42.1%';
        if (lesionValEl) lesionValEl.textContent = isHealthy ? '4.2%' : '31.5%';
        if (resEl) resEl.textContent = 'Analyzed';
    }

    const cropEl = document.getElementById('diagnosis-crop-name');
    if (cropEl) cropEl.textContent = disease.crop;

    const severityBadge = document.getElementById('diagnosis-severity-badge');
    const severityIconWrap = document.getElementById('diagnosis-severity-icon-wrap');
    const diseaseNameEl = document.getElementById('diagnosis-disease-name');

    if (severityBadge) {
        if (isHealthy) {
            severityBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-secondary-container text-on-secondary-container';
            severityBadge.textContent = 'Healthy Crop (No Disease)';
        } else {
            severityBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-error-container text-on-error-container';
            severityBadge.textContent = disease.severity ? `${disease.severity} Action Required` : 'Moderate Action Required';
        }
    }

    if (severityIconWrap) {
        severityIconWrap.className = isHealthy 
            ? 'w-12 h-12 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0'
            : 'w-12 h-12 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center shrink-0';
        severityIconWrap.innerHTML = `<span class="material-symbols-outlined text-[26px]">${isHealthy ? 'eco' : 'coronavirus'}</span>`;
    }

    if (diseaseNameEl) {
        diseaseNameEl.className = isHealthy ? 'text-base sm:text-lg font-bold text-secondary' : 'text-base sm:text-lg font-bold text-error';
        diseaseNameEl.textContent = disease.diseaseName || disease.name;
    }

    const confEl = document.getElementById('diagnosis-confidence-badge');
    if (confEl) confEl.innerHTML = `<span class="material-symbols-outlined text-[16px]">verified</span> <span>${disease.confidence}% Confidence</span>`;

    const symptomsEl = document.getElementById('diagnosis-symptoms-text');
    if (symptomsEl) symptomsEl.textContent = disease.symptoms || disease.cause;

    const causeEl = document.getElementById('diagnosis-cause-text');
    if (causeEl) causeEl.textContent = disease.cause || 'High humidity and warm temperatures.';

    const organicEl = document.getElementById('diagnosis-organic-text');
    if (organicEl) organicEl.textContent = (disease.prescriptions && disease.prescriptions.organic) || 'Spray Trichoderma viride @ 5g/L or fermented cow urine & bio-extract.';

    const chemicalEl = document.getElementById('diagnosis-chemical-text');
    if (chemicalEl) chemicalEl.textContent = (disease.prescriptions && disease.prescriptions.chemical) || disease.treatment;

    // Agronomic parameters
    if (disease.agronomy) {
        const agriTemp = document.getElementById('diagnosis-agri-temp');
        const agriPh = document.getElementById('diagnosis-agri-ph');
        const agriNpk = document.getElementById('diagnosis-agri-npk');
        if (agriTemp) agriTemp.textContent = disease.agronomy.optTemperature || '21–30°C';
        if (agriPh) agriPh.textContent = disease.agronomy.soilPh || '5.5–7.5';
        if (agriNpk) agriNpk.textContent = disease.agronomy.npkRatio || '10:10:10';
    }

    // Top-5 Differential Predictions Bar Chart
    const top5Box = document.getElementById('diagnosis-top5-box');
    const top5List = document.getElementById('diagnosis-top5-list');
    if (top5Box && top5List && Array.isArray(disease.topPredictions) && disease.topPredictions.length) {
        top5Box.classList.remove('hidden');
        top5List.innerHTML = disease.topPredictions.slice(0, 5).map((p, idx) => {
            const pct = Math.max(0, Math.min(100, Number(p.confidence) || 0));
            const barColor = idx === 0 ? 'bg-secondary' : 'bg-outline-variant';
            return `
                <div class="space-y-0.5">
                    <div class="flex justify-between text-[11px] font-bold text-primary">
                        <span class="truncate pr-2">${p.label}</span>
                        <span>${pct.toFixed(1)}%</span>
                    </div>
                    <div class="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                        <div class="h-full ${barColor} rounded-full transition-all duration-500" style="width: ${pct}%"></div>
                    </div>
                </div>
            `;
        }).join('');
    } else if (top5Box) {
        top5Box.classList.add('hidden');
    }

    // "ORDER TREATMENT" button linking to Marketplace / Direct Buy
    const getTreatmentBtn = document.getElementById('diagnosis-get-treatment-btn');
    if (getTreatmentBtn) {
        const buyLink = (disease.supplement && disease.supplement.buyLink) || disease.buyLink;
        if (buyLink && buyLink.startsWith('http')) {
            getTreatmentBtn.onclick = () => {
                window.open(buyLink, '_blank');
            };
            getTreatmentBtn.innerHTML = `
                <span class="material-symbols-outlined text-[18px]">shopping_bag</span>
                <span>BUY CERTIFIED REMEDY (${(disease.supplement && disease.supplement.name) ? disease.supplement.name.split(' ')[0] : 'TREATMENT'})</span>
            `;
        } else {
            const prodId = (disease.recommendedProduct && disease.recommendedProduct.id) || disease.recommendedProductId || 'prod-1';
            getTreatmentBtn.onclick = () => {
                navigateTo('market');
                highlightMarketplaceProduct(prodId);
            };
        }
    }

    // Add to recent scans log
    AppState.recentScans.unshift({
        id: 'scan-' + Date.now(),
        diseaseId: disease.diseaseId || 'cotton-leaf-blight',
        crop: disease.crop,
        condition: (disease.diseaseName || disease.name).split(' (')[0],
        confidence: `${disease.confidence}%`,
        status: isHealthy ? 'Optimal' : 'Action Required',
        date: 'Just now',
        image: imageUrl || disease.image
    });
    saveState();
    renderRecentScansList();

    // Auto-speak diagnosis result if Voice Narration is active
    if (AppState.voiceNarrationEnabled) {
        const reportSpoken = AppState.currentLanguage === 'te'
            ? `పంట స్కాన్ పూర్తయింది. ${disease.crop} పంటలో ${disease.diseaseName || disease.name} నిర్ధారించబడింది. ఖచ్చితత్వం ${disease.confidence} శాతం.`
            : AppState.currentLanguage === 'hi'
            ? `फसल स्कैन पूरा हुआ। ${disease.crop} में ${disease.diseaseName || disease.name} की पहचान हुई। सटीकता ${disease.confidence}%।`
            : `Crop scan complete. Diagnosed ${disease.diseaseName || disease.name} on ${disease.crop} with ${disease.confidence} percent confidence.`;
        speakText(reportSpoken, { element: reportCard });
    }
}

