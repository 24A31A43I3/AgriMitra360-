'use strict';

// 7. "ASK AGRIMITRA" AI FARMING DOCTOR & CHATBOT MODULE
// ==========================================
let quizCurrentScore = 0;
let quizTotalQuestions = 0;
let voiceListeningMode = 'command'; // 'command' | 'chat'

function setupVoiceAssistant() {
    const headerMicBtn = document.getElementById('header-mic-btn');
    const floatingMicBtn = document.getElementById('farmer-floating-mic-btn');
    const voiceModal = document.getElementById('voice-assistant-modal');
    const voiceCloseBtn = document.getElementById('voice-assistant-close-btn');
    const voiceStopBtn = document.getElementById('voice-assistant-stop-btn');
    const voiceRetryBtn = document.getElementById('voice-assistant-retry-btn');
    const chatbotModal = document.getElementById('ai-chatbot-modal');
    const chatbotCloseBtn = document.getElementById('ai-chatbot-modal-close');
    const chatSendBtn = document.getElementById('ai-chat-send-btn');
    const chatMicBtn = document.getElementById('ai-chat-mic-btn');
    const chatInput = document.getElementById('ai-chat-text-input');

    // 1. Farmer Voice Assistant Modal Handlers
    const openVoiceCommandModal = () => {
        if (voiceModal) voiceModal.classList.remove('hidden');
        const transcriptEl = document.getElementById('voice-transcript-text');
        const feedbackEl = document.getElementById('voice-action-feedback');
        const langTag = document.getElementById('voice-assistant-lang-tag');
        if (transcriptEl) transcriptEl.textContent = '"Listening... Speak now..."';
        if (feedbackEl) feedbackEl.classList.add('hidden');
        if (langTag) {
            langTag.textContent = AppState.currentLanguage === 'te'
                ? 'తెలుగులో వింటున్నాను...'
                : AppState.currentLanguage === 'hi'
                ? 'हिंदी में सुन रहा हूँ...'
                : 'Listening in English...';
        }
        startVoiceListening('command');
    };

    const closeVoiceCommandModal = () => {
        stopVoiceListening();
        if (voiceModal) voiceModal.classList.add('hidden');
    };

    if (headerMicBtn) headerMicBtn.onclick = openVoiceCommandModal;
    if (floatingMicBtn) floatingMicBtn.onclick = openVoiceCommandModal;
    if (voiceCloseBtn) voiceCloseBtn.onclick = closeVoiceCommandModal;
    if (voiceStopBtn) voiceStopBtn.onclick = closeVoiceCommandModal;
    if (voiceRetryBtn) voiceRetryBtn.onclick = () => {
        const transcriptEl = document.getElementById('voice-transcript-text');
        const feedbackEl = document.getElementById('voice-action-feedback');
        if (transcriptEl) transcriptEl.textContent = '"Listening... Speak now..."';
        if (feedbackEl) feedbackEl.classList.add('hidden');
        startVoiceListening('command');
    };

    // Voice Command Interactive Suggestion Chips
    document.querySelectorAll('.voice-chip').forEach(chip => {
        chip.onclick = () => {
            const cmd = chip.getAttribute('data-voice-cmd') || chip.innerText.trim();
            const transcriptEl = document.getElementById('voice-transcript-text');
            if (transcriptEl) transcriptEl.textContent = `"${cmd}"`;
            processVoiceCommand(cmd);
        };
    });

    // 2. AI Chatbot Modal Handlers
    if (chatbotCloseBtn && chatbotModal) {
        chatbotCloseBtn.onclick = () => {
            stopVoiceListening();
            chatbotModal.classList.add('hidden');
        };
    }

    // Send chat button
    if (chatSendBtn && chatInput) {
        chatSendBtn.onclick = () => {
            const q = chatInput.value.trim();
            if (q) {
                chatInput.value = '';
                sendChatbotQuery(q);
            }
        };
        chatInput.onkeydown = (e) => {
            if (e.key === 'Enter') {
                const q = chatInput.value.trim();
                if (q) {
                    chatInput.value = '';
                    sendChatbotQuery(q);
                }
            }
        };
    }

    // Chatbot voice mic button
    if (chatMicBtn) {
        chatMicBtn.onclick = () => {
            if (AppState.isListening && voiceListeningMode === 'chat') {
                stopVoiceListening();
            } else {
                startVoiceListening('chat');
            }
        };
    }

    // Quick Prompt Chips in Chatbot
    document.querySelectorAll('.voice-chip-prompt').forEach(chip => {
        chip.onclick = () => {
            const prompt = chip.getAttribute('data-prompt');
            sendChatbotQuery(prompt);
        };
    });

    // 3. Setup Web Speech API SpeechRecognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
        AppState.voiceRecognition = new SpeechRecognition();
        AppState.voiceRecognition.continuous = false;
        AppState.voiceRecognition.interimResults = true;

        AppState.voiceRecognition.onresult = (e) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = e.resultIndex; i < e.results.length; ++i) {
                if (e.results[i].isFinal) {
                    finalTranscript += e.results[i][0].transcript;
                } else {
                    interimTranscript += e.results[i][0].transcript;
                }
            }

            if (voiceListeningMode === 'command') {
                const transcriptEl = document.getElementById('voice-transcript-text');
                if (transcriptEl && (finalTranscript || interimTranscript)) {
                    transcriptEl.textContent = `"${finalTranscript || interimTranscript}"`;
                }
                if (finalTranscript) {
                    stopVoiceListening();
                    processVoiceCommand(finalTranscript);
                }
            } else {
                if (chatInput && (finalTranscript || interimTranscript)) {
                    chatInput.value = finalTranscript || interimTranscript;
                }
                if (finalTranscript) {
                    stopVoiceListening();
                    sendChatbotQuery(finalTranscript);
                }
            }
        };

        AppState.voiceRecognition.onerror = (e) => {
            console.log('Speech recognition notice:', e.error);
            stopVoiceListening();
        };

        AppState.voiceRecognition.onend = () => {
            AppState.isListening = false;
            if (chatMicBtn) chatMicBtn.classList.remove('ring-4', 'ring-secondary');
        };
    }
}

function startVoiceListening(mode = 'command') {
    voiceListeningMode = mode;
    const chatMicBtn = document.getElementById('ai-chat-mic-btn');
    const langCode = AppState.currentLanguage === 'te' ? 'te-IN' : AppState.currentLanguage === 'hi' ? 'hi-IN' : 'en-IN';

    if (mode === 'chat' && chatMicBtn) {
        chatMicBtn.classList.add('ring-4', 'ring-secondary');
    }
    showToast('Listening to your voice...', 'mic');

    if (AppState.voiceRecognition) {
        try {
            AppState.voiceRecognition.lang = langCode;
            AppState.voiceRecognition.start();
            AppState.isListening = true;
        } catch (e) {
            // Already started or resetting
        }
    }
}

function stopVoiceListening() {
    const chatMicBtn = document.getElementById('ai-chat-mic-btn');
    if (chatMicBtn) chatMicBtn.classList.remove('ring-4', 'ring-secondary');
    if (AppState.voiceRecognition && AppState.isListening) {
        try {
            AppState.voiceRecognition.stop();
        } catch (e) {}
        AppState.isListening = false;
    }
}

async function sendChatbotQuery(userText) {
    if (!userText || !userText.trim()) return;

    const stream = document.getElementById('ai-chat-dialogue-stream');
    if (!stream) return;

    // 1. Append User Message Bubble
    const userMsgEl = document.createElement('div');
    userMsgEl.className = 'flex items-start justify-end gap-2.5';
    userMsgEl.innerHTML = `
        <div class="p-3 bg-secondary-container text-on-secondary-container rounded-2xl rounded-tr-none space-y-1 font-medium max-w-[85%]">
            <p>${escapeHtml(userText)}</p>
        </div>
        <div class="w-7 h-7 rounded-full bg-secondary text-on-secondary flex items-center justify-center shrink-0 font-bold text-[10px]">YOU</div>
    `;
    stream.appendChild(userMsgEl);
    stream.scrollTop = stream.scrollHeight;

    // 2. Append Typing Indicator
    const typingEl = document.createElement('div');
    typingEl.id = 'ai-chat-typing-indicator';
    typingEl.className = 'flex items-start gap-2.5';
    typingEl.innerHTML = `
        <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
        <div class="p-3 bg-surface-container rounded-2xl rounded-tl-none flex items-center gap-1.5 text-on-surface-variant">
            <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-secondary animate-bounce [animation-delay:0.2s]"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:0.4s]"></span>
            <span class="text-[11px] ml-1">Consulting Agronomy Engine...</span>
        </div>
    `;
    stream.appendChild(typingEl);
    stream.scrollTop = stream.scrollHeight;

    // Check if query is also an IoT / Navigation action command
    checkAndExecuteVoiceCommand(userText);

    try {
        // Call Backend AI Chatbot API
        let replyData = null;
        if (window.AgriMitraAPI && window.AgriMitraAPI.ai) {
            const res = await window.AgriMitraAPI.ai.askChatbot(userText, AppState.currentLanguage);
            if (res && res.success) {
                replyData = res;
            }
        }

        // Fallback response
        if (!replyData) {
            replyData = {
                reply: "I am connected to your farm! Optimal cotton soil pH is 5.5–7.5 with NPK ratio 10:10:10. Ask me about leaf diseases or take a quiz!",
                type: 'general'
            };
        }

        // Remove typing indicator
        const typing = document.getElementById('ai-chat-typing-indicator');
        if (typing) typing.remove();

        // Render Response
        const botMsgEl = document.createElement('div');
        botMsgEl.className = 'flex items-start gap-2.5';

        if (replyData.type === 'quiz' && replyData.quizData) {
            // Interactive MCQ Quiz Card
            botMsgEl.innerHTML = `
                <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
                <div class="p-3.5 bg-surface-container rounded-2xl rounded-tl-none space-y-2.5 text-primary max-w-[90%] w-full border border-secondary/30">
                    <div class="flex justify-between items-center">
                        <span class="text-[10px] uppercase font-bold text-secondary tracking-wider">🌱 Agri Farming Quiz</span>
                        <span class="text-[10px] font-bold text-primary">Score: ${quizCurrentScore}</span>
                    </div>
                    <p class="font-bold text-xs sm:text-sm text-primary leading-snug">${replyData.quizData.question}</p>
                    <div class="space-y-1.5 quiz-options-container" data-answer="${replyData.quizData.answerIndex}" data-explanation="${escapeHtml(replyData.quizData.explanation)}">
                        ${replyData.quizData.options.map((opt, idx) => `
                            <button type="button" class="quiz-option-btn w-full p-2.5 rounded-xl bg-surface hover:bg-secondary-container/40 text-left text-xs font-bold text-primary border border-surface-variant transition-all flex items-center justify-between" data-idx="${idx}">
                                <span>${idx + 1}. ${opt}</span>
                                <span class="material-symbols-outlined text-[16px] text-on-surface-variant option-icon">radio_button_unchecked</span>
                            </button>
                        `).join('')}
                    </div>
                    <div class="quiz-feedback-box hidden p-2.5 rounded-xl text-xs font-medium space-y-1"></div>
                </div>
            `;
            stream.appendChild(botMsgEl);

            // Setup Quiz Options Listeners
            const container = botMsgEl.querySelector('.quiz-options-container');
            const feedback = botMsgEl.querySelector('.quiz-feedback-box');
            const correctIdx = parseInt(container.getAttribute('data-answer'));
            const explanation = container.getAttribute('data-explanation');

            botMsgEl.querySelectorAll('.quiz-option-btn').forEach(btn => {
                btn.onclick = () => {
                    const chosenIdx = parseInt(btn.getAttribute('data-idx'));
                    const allBtns = botMsgEl.querySelectorAll('.quiz-option-btn');
                    allBtns.forEach(b => b.disabled = true);

                    quizTotalQuestions++;
                    if (chosenIdx === correctIdx) {
                        quizCurrentScore++;
                        btn.classList.add('bg-secondary', 'text-on-secondary', 'border-secondary');
                        btn.querySelector('.option-icon').textContent = 'check_circle';
                        feedback.className = 'quiz-feedback-box p-2.5 rounded-xl text-xs font-medium space-y-1 bg-secondary-container text-on-secondary-container border border-secondary';
                        feedback.innerHTML = `<strong>✅ Correct!</strong> ${explanation}`;
                        feedback.classList.remove('hidden');
                        speakText('Correct answer! ' + explanation);
                    } else {
                        btn.classList.add('bg-error', 'text-on-error', 'border-error');
                        btn.querySelector('.option-icon').textContent = 'cancel';
                        allBtns[correctIdx].classList.add('bg-secondary/40', 'border-secondary');
                        feedback.className = 'quiz-feedback-box p-2.5 rounded-xl text-xs font-medium space-y-1 bg-error-container text-on-error-container border border-error';
                        feedback.innerHTML = `<strong>❌ Incorrect.</strong> Correct answer is <strong>${replyData.quizData.options[correctIdx]}</strong>.<br>${explanation}`;
                        feedback.classList.remove('hidden');
                        speakText(`Incorrect. The correct answer is ${replyData.quizData.options[correctIdx]}.`);
                    }
                    stream.scrollTop = stream.scrollHeight;
                };
            });

        } else {
            // Formatted Bot Text Message
            const formattedText = formatMarkdownToHtml(replyData.reply);
            botMsgEl.innerHTML = `
                <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 font-bold text-[10px]">AI</div>
                <div class="p-3 bg-surface-container rounded-2xl rounded-tl-none space-y-1 text-primary max-w-[85%] leading-relaxed">
                    <div class="text-xs">${formattedText}</div>
                </div>
            `;
            stream.appendChild(botMsgEl);

            // Speak reply if voice enabled
            if (AppState.voiceNarrationEnabled) {
                const cleanSpeech = replyData.reply.replace(/[*#•]/g, '').replace(/https?:\/\/\S+/g, '');
                speakText(cleanSpeech);
            }
        }

        stream.scrollTop = stream.scrollHeight;

    } catch (err) {
        console.error('Chatbot request error:', err);
        const typing = document.getElementById('ai-chat-typing-indicator');
        if (typing) typing.remove();
    }
}

function checkAndExecuteVoiceCommand(rawText) {
    const text = (rawText || '').toLowerCase().trim();
    const field = AppState.fields[0];
    if (!field) return;

    // Pump command check
    if ((text.includes('pump') || text.includes('motor') || text.includes('water')) && (text.includes('start') || text.includes('on') || text.includes('চালू') || text.includes('ఆన్'))) {
        toggleFieldPump(field.id, true);
    } else if ((text.includes('pump') || text.includes('motor')) && (text.includes('stop') || text.includes('off') || text.includes('बंद') || text.includes('ఆపు'))) {
        toggleFieldPump(field.id, false);
    }
}

function formatMarkdownToHtml(text) {
    if (!text) return '';
    let html = escapeHtml(text);
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
    html = html.replace(/\n• /g, '<br>• ');
    html = html.replace(/\n\n/g, '<br><br>');
    html = html.replace(/\n/g, '<br>');
    return html;
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
}

function processVoiceCommand(rawText) {
    if (!rawText) return;
    const text = rawText.toLowerCase().trim();
    const voiceFeedback = document.getElementById('voice-action-feedback');
    const voiceTranscript = document.getElementById('voice-transcript-text');
    const field = AppState.fields[0];

    let replyMsg = "";
    let actionCallback = null;

    if (voiceFeedback) {
        voiceFeedback.classList.remove('hidden');
        voiceFeedback.textContent = "⚡ Executing command...";
    }

    // =========================================================================
    // 1. PUMP CONTROL COMMANDS (On / Off / Status)
    // =========================================================================
    const isPumpWord = text.includes('pump') || text.includes('motor') || text.includes('water') || text.includes('మోటార్') || text.includes('పంప్') || text.includes('నీరు') || text.includes('పంపు') || text.includes('पंप') || text.includes('मोटर') || text.includes('पानी');
    const isOffWord = text.includes('off') || text.includes('stop') || text.includes('shut') || text.includes('close') || text.includes('ఆపు') || text.includes('ఆపేయ్') || text.includes('ఆపండి') || text.includes('ఆఫ్') || text.includes('बंद') || text.includes('रोक') || text.includes('रोकें');
    const isOnWord = text.includes('on') || text.includes('start') || text.includes('begin') || text.includes('run') || text.includes('ఆన్') || text.includes('స్టార్ట్') || text.includes('పెట్టు') || text.includes('వెయ్యి') || text.includes('चालू') || text.includes('शुरू') || text.includes('ऑन');

    if (isPumpWord) {
        if (isOffWord) {
            replyMsg = AppState.currentLanguage === 'te'
                ? "మోటార్ పంప్ ఆఫ్ చేయబడింది."
                : AppState.currentLanguage === 'hi'
                ? "पंप बंद कर दिया गया है।"
                : "Smart irrigation pump turned OFF.";
            actionCallback = () => {
                toggleFieldPump(field.id, false);
            };
        } else if (isOnWord || text.includes('water now') || text.includes('నీరు పెట్టు')) {
            replyMsg = AppState.currentLanguage === 'te'
                ? "మోటార్ పంప్ ఆన్ చేయబడింది. నీటిపారుదల ప్రారంభమైంది."
                : AppState.currentLanguage === 'hi'
                ? "पंप चालू कर दिया गया है। खेत में सिंचाई शुरू हो गई है।"
                : "Smart irrigation pump turned ON. Water is now flowing to the field.";
            actionCallback = () => {
                toggleFieldPump(field.id, true);
                if (AppState.currentView !== 'home' && AppState.currentView !== 'field') {
                    navigateTo('home');
                }
            };
        }
    }

    // 1B. IOT IRRIGATION MODE COMMANDS ("ai mode", "auto mode", "manual mode")
    else if (text.includes('ai mode') || text.includes('auto mode') || text.includes('manual mode')) {
        const field = AppState.fields[0] || {};
        const cmd = text.includes('ai mode') ? 'AI_MODE' : text.includes('auto mode') ? 'AUTO' : 'MANUAL';
        replyMsg = cmd === 'AI_MODE'
            ? 'Switched irrigation to AI Smart Mode.'
            : cmd === 'AUTO'
            ? 'Switched irrigation to AUTO threshold mode.'
            : 'Switched irrigation to MANUAL mode.';
        actionCallback = () => {
            field.autoEnabled = (cmd === 'AI_MODE' || cmd === 'AUTO');
            saveState();
            if (window.AgriMitraAPI && window.AgriMitraAPI.iot) {
                window.AgriMitraAPI.iot.sendControl(cmd, {
                    crop: field.crop,
                    stage: field.stage,
                    rainForecast: Boolean(field.rainForecast)
                }).catch(() => {});
            }
            if (AppState.currentView === 'home') renderHomeDashboard();
            if (AppState.currentView === 'field') renderSmartField();
        };
    }

    // =========================================================================
    // 2. MANDI NEGOTIATION & SELLING COMMANDS (e.g., "negotiate rice for 20 quintals")
    // =========================================================================
    else if (text.includes('negotiat') || text.includes('bargain') || text.includes('mandi') || text.includes('sell') || text.includes('rate') || text.includes('price') || text.includes('rice') || text.includes('cotton') || text.includes('wheat') || text.includes('బేరం') || text.includes('బేరసారాలు') || text.includes('వరి') || text.includes('పత్తి') || text.includes('ధర') || text.includes('అమ్ము') || text.includes('మండీ') || text.includes('మార్కెట్') || text.includes('मोलभाव') || text.includes('सौदा') || text.includes('चावल') || text.includes('कपास') || text.includes('गेहूं') || text.includes('मंडी') || text.includes('भाव') || text.includes('बेचो')) {
        
        // Extract crop name if mentioned
        let targetCrop = "Cotton (Hybrid)";
        if (text.includes('rice') || text.includes('paddy') || text.includes('వరి') || text.includes('ధాన్యం') || text.includes('चावल') || text.includes('धान')) {
            targetCrop = "Paddy / Rice (Basmati)";
        } else if (text.includes('wheat') || text.includes('గోధుమ') || text.includes('गेहूं')) {
            targetCrop = "Wheat (Sharbati)";
        }

        // Extract quantity if mentioned (e.g. 20, 50, 100 quintals)
        const numberMatch = text.match(/\d+/);
        const quantityVal = numberMatch ? numberMatch[0] : "24";

        replyMsg = AppState.currentLanguage === 'te'
            ? `మండీలో ${targetCrop} ${quantityVal} క్వింటాళ్లకు AI బేరసారాలు ప్రారంభించబడ్డాయి.`
            : AppState.currentLanguage === 'hi'
            ? `मंडी में ${targetCrop} ${quantityVal} क्विंटल के लिए एआई मोलभाव शुरू किया गया है।`
            : `Initiating AI Mandi price negotiation for ${quantityVal} quintals of ${targetCrop}.`;

        actionCallback = () => {
            navigateTo('sell');
            const cropSelect = document.getElementById('nego-crop-select');
            const qtyInput = document.getElementById('nego-quantity-input');
            if (cropSelect) {
                for (let i = 0; i < cropSelect.options.length; i++) {
                    if (cropSelect.options[i].text.toLowerCase().includes(targetCrop.split(' ')[0].toLowerCase())) {
                        cropSelect.selectedIndex = i;
                        break;
                    }
                }
            }
            if (qtyInput) qtyInput.value = quantityVal;
            startAiBargainingSimulation();
        };
    }

    // =========================================================================
    // 3. AI CROP HEALTH & DISEASE SCAN COMMANDS
    // =========================================================================
    else if (text.includes('scan') || text.includes('disease') || text.includes('doctor') || text.includes('leaf') || text.includes('pest') || text.includes('blight') || text.includes('health') || text.includes('ఆకు') || text.includes('తెగులు') || text.includes('డాక్టర్') || text.includes('వ్యాధి') || text.includes('పురుగు') || text.includes('పరీక్ష') || text.includes('पत्ती') || text.includes('बीमारी') || text.includes('डॉक्टर') || text.includes('रोग') || text.includes('कीट')) {
        replyMsg = AppState.currentLanguage === 'te'
            ? "AI పంట డాక్టర్ ఓపెన్ చేయబడింది. ఆకు స్కాన్ చేసి తెగులు నిర్ధారణ చేయబడుతోంది."
            : AppState.currentLanguage === 'hi'
            ? "एआई क्रॉप डॉक्टर खोला गया। पत्ती की जांच और बीमारी की पहचान की जा रही है।"
            : "Opening AI Crop Doctor. Running diagnostic leaf health scan.";
        actionCallback = () => {
            navigateTo('ai');
            triggerSampleDiagnosis('cotton-leaf-blight');
        };
    }

    // =========================================================================
    // 4. SOIL MOISTURE & SENSOR INQUIRY COMMANDS
    // =========================================================================
    else if (text.includes('moisture') || text.includes('temperature') || text.includes('humidity') || text.includes('weather') || text.includes('sensor') || text.includes('status') || text.includes('తేమ') || text.includes('వాతావరణం') || text.includes('ఉష్ణోగ్రత') || text.includes('నమి') || text.includes('नमी') || text.includes('मौसम') || text.includes('तापमान')) {
        replyMsg = AppState.currentLanguage === 'te'
            ? `ప్రస్తుతం నేల తేమ ${field.moisture} శాతం, ఉష్ణోగ్రత ${field.temp} డిగ్రీల సెల్సియస్, వాతావరణం స్వచ్ఛంగా ఉంది.`
            : AppState.currentLanguage === 'hi'
            ? `वर्तमान में मिट्टी की नमी ${field.moisture} प्रतिशत और तापमान ${field.temp} डिग्री सेल्सियस है।`
            : `Current soil moisture in Field 01 is ${field.moisture} percent, temperature is ${field.temp} degrees, and weather is clear.`;
        actionCallback = () => {
            navigateTo('home');
        };
    }

    // =========================================================================
    // 5. CROP CYCLE COMMANDS (Advance / Status)
    // =========================================================================
    else if (text.includes('crop cycle') || text.includes('next stage') || text.includes('advance') || text.includes('stage') || text.includes('cycle') || text.includes('కాలచక్రం') || text.includes('తదుపరి దశ') || text.includes('స్టేజ్') || text.includes('फसल चक्र') || text.includes('अगला चरण')) {
        const cycle = field.cropCycle;
        const stages = cycle.stages || [];
        if (cycle.currentStageIndex < stages.length - 1) {
            cycle.currentStageIndex++;
            cycle.currentDay = Math.min(cycle.totalDays, cycle.currentDay + 20);
            field.stage = stages[cycle.currentStageIndex].name;
            saveState();
        }
        const stgName = AppState.currentLanguage === 'te' && stages[cycle.currentStageIndex].teName ? stages[cycle.currentStageIndex].teName : stages[cycle.currentStageIndex].name;

        replyMsg = AppState.currentLanguage === 'te'
            ? `పంట కాలచక్రం తదుపరి దశకు మార్చబడింది: ${stgName}.`
            : AppState.currentLanguage === 'hi'
            ? `फसल चक्र अगले चरण में बढ़ा दिया गया है: ${stgName}।`
            : `Crop cycle advanced to stage: ${stgName}.`;

        actionCallback = () => {
            navigateTo('field');
        };
    }

    // =========================================================================
    // 6. GENERAL NAVIGATION (Home, Market, Field, Sell, Doctor)
    // =========================================================================
    else if (text.includes('home') || text.includes('dashboard') || text.includes('హోమ్') || text.includes('ముఖ్య పేజీ') || text.includes('होम')) {
        replyMsg = AppState.currentLanguage === 'te' ? "హోమ్ డ్యాష్‌బోర్డ్ తెరవబడింది." : "Opening Home Dashboard.";
        actionCallback = () => navigateTo('home');
    } else if (text.includes('market') || text.includes('fertilizer') || text.includes('buy') || text.includes('shop') || text.includes('మార్కెట్') || text.includes('ఎరువులు') || text.includes('దుకాణం') || text.includes('बाज़ार') || text.includes('खाद') || text.includes('दुकान')) {
        replyMsg = AppState.currentLanguage === 'te' ? "అగ్రి మార్కెట్‌ప్లేస్ తెరవబడింది." : "Opening Agri Marketplace.";
        actionCallback = () => navigateTo('market');
    } else if (text.includes('field') || text.includes('plot') || text.includes('farm') || text.includes('పొలం') || text.includes('చేను') || text.includes('खेत')) {
        replyMsg = AppState.currentLanguage === 'te' ? "స్మార్ట్ ఫీల్డ్ సమాచారం తెరవబడింది." : "Opening Smart Field Telemetry.";
        actionCallback = () => navigateTo('field');
    } else if (text.includes('transport') || text.includes('truck') || text.includes('రవాణా') || text.includes('లారీ') || text.includes('गाड़ी') || text.includes('ट्रांसपोर्ट')) {
        replyMsg = AppState.currentLanguage === 'te' ? "మండీ రవాణా బుకింగ్ తెరవబడింది." : "Opening Mandi transport booking.";
        actionCallback = () => {
            navigateTo('sell');
            openTransportModal();
        };
    }

    // =========================================================================
    // 7. UNRECOGNIZED / FALLBACK SUGGESTION
    // =========================================================================
    else {
        replyMsg = AppState.currentLanguage === 'te'
            ? `మీరు చెప్పినది: "${rawText}". ఇలా చెప్పండి: మోటార్ ఆన్ చేయి, లేదా వరి బేరం చేయి.`
            : AppState.currentLanguage === 'hi'
            ? `आपने कहा: "${rawText}"। आप कह सकते हैं: पंप चालू करो, या चावल का मोलभाव करो।`
            : `I heard: "${rawText}". You can say: "Turn on pump" or "Negotiate rice price".`;
    }

    // Display feedback text in modal
    if (voiceTranscript) {
        voiceTranscript.textContent = `"${rawText}"`;
    }
    if (voiceFeedback) {
        voiceFeedback.textContent = replyMsg;
    }

    // Voice speech synthesis feedback
    speakText(replyMsg, { force: true });

    // Auto close modal and execute target action
    if (actionCallback) {
        setTimeout(() => {
            const modal = document.getElementById('voice-assistant-modal');
            if (modal) modal.classList.add('hidden');
            stopVoiceListening();
            actionCallback();
        }, 1800);
    }
}

// ==========================================
// 8. NOTIFICATIONS MODULE
// ==========================================
function renderNotifications() {
    const list = document.getElementById('notifications-list');
    if (!list) return;

    if (!AppState.notifications.length) {
        list.innerHTML = `<p class="text-sm text-on-surface-variant text-center py-8">No notifications yet.</p>`;
        return;
    }

    list.innerHTML = AppState.notifications.map(n => `
        <div class="p-3 bg-surface rounded-xl border ${n.unread ? 'border-secondary/60 bg-secondary-container/10' : 'border-surface-variant'} flex items-start gap-3">
            <span class="material-symbols-outlined text-secondary mt-0.5">${n.icon || (n.unread ? 'mark_chat_unread' : 'notifications')}</span>
            <div class="flex-1 min-w-0">
                <div class="flex justify-between items-start gap-2">
                    <h4 class="font-bold text-[14px] text-primary truncate">${n.title}</h4>
                    <span class="text-[11px] text-on-surface-variant shrink-0">${n.time}</span>
                </div>
                <p class="text-on-surface-variant text-[13px] mt-0.5 break-words">${n.desc}</p>
            </div>
        </div>
    `).join('');
}

// ==========================================
// 9. SIDEBAR, DRAWERS & DEMO HELPERS
// ==========================================
function openLeftSidebar() {
    if (typeof syncSidebarProfileCard === 'function') syncSidebarProfileCard();
    const sidebar = document.getElementById('slide-sidebar-drawer');
    if (!sidebar) return;
    sidebar.classList.remove('hidden');
    setTimeout(() => {
        const slide = sidebar.querySelector('.drawer-slide-left');
        if (slide) slide.classList.remove('-translate-x-full');
    }, 10);
}

function closeLeftSidebar() {
    const sidebar = document.getElementById('slide-sidebar-drawer');
    if (!sidebar) return;
    const slide = sidebar.querySelector('.drawer-slide-left');
    if (slide) slide.classList.add('-translate-x-full');
    setTimeout(() => {
        sidebar.classList.add('hidden');
    }, 320);
}

function openRightDrawer() {
    const drawer = document.getElementById('right-side-nav-drawer');
    if (!drawer) return;
    drawer.classList.remove('hidden');
    setTimeout(() => {
        const slide = drawer.querySelector('.drawer-slide-right');
        if (slide) slide.classList.remove('translate-x-full');
    }, 10);
}

function closeRightDrawer() {
    const drawer = document.getElementById('right-side-nav-drawer');
    if (!drawer) return;
    const slide = drawer.querySelector('.drawer-slide-right');
    if (slide) slide.classList.add('translate-x-full');
    setTimeout(() => {
        drawer.classList.add('hidden');
    }, 320);
}

function quickDemoLogin() {
    const mobileInput = document.getElementById('mobile-number-input');
    if (mobileInput) mobileInput.value = '9876543210';
    AppState.profile.mobile = '9876543210';
    showToast('Auto-filling demo credentials...', 'bolt');
    
    setTimeout(() => {
        document.getElementById('auth-step-phone')?.classList.add('hidden');
        document.getElementById('auth-step-otp')?.classList.remove('hidden');
        const phoneDisplay = document.getElementById('otp-sent-phone-display');
        if (phoneDisplay) phoneDisplay.textContent = '+91 98765 43210';
        
        const otpInputs = document.querySelectorAll('.otp-digit-input');
        const demoCode = ['4', '3', '2', '1'];
        otpInputs.forEach((input, i) => {
            input.value = demoCode[i] || '';
        });
        
        const verifyOtpBtn = document.getElementById('verify-otp-btn');
        if (verifyOtpBtn) verifyOtpBtn.disabled = false;
        
        setTimeout(() => {
            showToast('OTP verified! Proceeding...', 'verified_user');
            navigateTo('onboarding-farm');
        }, 600);
    }, 400);
}

// Initialize application when DOM is ready
