const { plantDetails, diseaseCatalog, plantDiseaseDB } = require('./aiDoctorService');

// Botanical Fun facts from AI-Farming-Chatbot
const funFacts = {
    "tomato": "Tomatoes are technically fruits (berries), not vegetables! 🍅",
    "potato": "Potatoes were the first vegetable ever grown in outer space aboard the Space Shuttle Columbia! 🥔",
    "almond": "Almonds are seeds of a stone fruit, not true botanical nuts! 🌰",
    "banana": "Bananas are botanically berries, but strawberries aren't! 🍌",
    "cardamom": "Cardamom is celebrated worldwide as the 'Queen of Spices' 👑",
    "cherry": "Cherries can be used to extract natural organic dye! 🍒",
    "chilli": "The intense spiciness of chilli comes from the bioactive compound Capsaicin 🌶️",
    "clove": "Clove oil containing eugenol has been used as a natural dental anesthetic for centuries! 🦷",
    "coconut": "Pure coconut water can be used as an emergency intravenous hydration fluid! 🥥",
    "coffee": "Coffee beans are actually the twin seeds inside sweet coffee cherries! ☕",
    "cotton": "Cotton fibers were cultivated along the Indus Valley over 7,000 years ago! 🌿",
    "cucumber": "Cucumbers are over 95% water by weight! 🥒",
    "gram": "Chickpeas (Gram) fix atmospheric nitrogen into the soil, replenishing fertility! 🌱",
    "jowar": "Jowar (Sorghum) is 100% naturally gluten-free and highly drought-resilient! 🌾",
    "jute": "Jute is known as the 'Golden Fiber' due to its golden silk luster and high economic return! 🟡",
    "lemon": "Lemons float in water because their dense rind contains microscopic air pockets! 🍋",
    "maize": "Corn (Maize) produces over 800 kernels per ear, always in an even number of rows! 🌽",
    "mustard": "Mustard greens and oil have natural bio-fumigant properties that suppress soil pests! 🌿",
    "olive": "Olive trees can live, thrive, and bear fruit for over 1,000 years! 🌳",
    "papaya": "Papaya contains the proteolytic enzyme Papain which breaks down tough proteins! 🍈",
    "pearl_millet": "Bajra (Pearl Millet) is one of the most climate-smart, drought-hardy millets on earth! 🌾",
    "pineapple": "Each individual pineapple takes almost 2-3 years to grow to maturity! 🍍",
    "rice": "Rice provides more than 20% of the entire caloric intake of humanity! 🍚",
    "soyabean": "Soybeans are one of the only plant sources containing all 9 essential amino acids! 🌱",
    "sugarcane": "Sugarcane can shoot up to 6 meters tall and converts sunlight into sucrose rapidly! 🍬",
    "sunflower": "Young sunflowers practice heliotropism, tracking the sun from East to West every single day! 🌻",
    "tea": "Tea is the second most consumed beverage on planet Earth after fresh water! 🍵",
    "wheat": "Wheat is cultivated on more land area than any other commercial food crop in history! 🌾"
};

// Interactive Quiz Questions from AI-Farming-Chatbot
const quizQuestions = [
    {
        id: 1,
        question: "Which plant is globally celebrated as the 'Queen of Spices'?",
        options: ["Cinnamon", "Nutmeg", "Clove", "Cardamom"],
        answerIndex: 3,
        explanation: "Cardamom (Elettaria cardamomum) is revered as the Queen of Spices due to its rich aroma and value."
    },
    {
        id: 2,
        question: "Which crop is naturally 100% gluten-free and highly drought-resistant?",
        options: ["Wheat", "Jowar (Sorghum)", "Barley", "Rye"],
        answerIndex: 1,
        explanation: "Jowar (Sorghum) is a powerhouse millet that is naturally gluten-free and requires minimal water."
    },
    {
        id: 3,
        question: "Which natural fiber is famously known as the 'Golden Fiber'?",
        options: ["Cotton", "Hemp", "Jute", "Flax"],
        answerIndex: 2,
        explanation: "Jute is nicknamed Golden Fiber because of its golden color and enormous export value."
    },
    {
        id: 4,
        question: "Which plant tracks the sun's trajectory across the sky throughout the day?",
        options: ["Rose", "Sunflower", "Daisy", "Tulip"],
        answerIndex: 1,
        explanation: "Sunflowers exhibit heliotropism, turning their flower heads to face the sun from east to west."
    },
    {
        id: 5,
        question: "Which enzyme present in papaya tenderizes proteins?",
        options: ["Protease", "Papain", "Lipase", "Amylase"],
        answerIndex: 1,
        explanation: "Papain in papaya breaks down tough protein fibers and aids human digestion."
    },
    {
        id: 6,
        question: "Which was the first vegetable crop ever grown in outer space?",
        options: ["Tomato", "Potato", "Wheat", "Corn"],
        answerIndex: 1,
        explanation: "Potatoes were successfully grown in space aboard NASA's Space Shuttle in 1995."
    },
    {
        id: 7,
        question: "Which major disease causes concentric target-board rings on cotton leaves?",
        options: ["Alternaria Leaf Blight", "Rust", "Powdery Mildew", "Root Rot"],
        answerIndex: 0,
        explanation: "Alternaria macrospora causes distinct concentric circular rings with yellow halos on cotton."
    },
    {
        id: 8,
        question: "Which bio-agent is recommended for organic biocontrol of cotton bollworms?",
        options: ["Bacillus thuringiensis (Bt)", "Urea", "DDT", "Salt Solution"],
        answerIndex: 0,
        explanation: "Bacillus thuringiensis (Bt) and NSKE neem extract are powerful organic bio-agents against bollworms."
    },
    {
        id: 9,
        question: "What is the optimal soil pH range for most high-yield cereal and fiber crops?",
        options: ["3.0 - 4.5", "6.0 - 7.5", "9.0 - 11.0", "1.0 - 2.5"],
        answerIndex: 1,
        explanation: "A neutral to slightly acidic pH between 6.0 and 7.5 provides optimal nutrient availability."
    },
    {
        id: 10,
        question: "Which vector insect is responsible for transmitting the Cotton Leaf Curl Virus (CLCuV)?",
        options: ["Whitefly (Bemisia tabaci)", "Grasshopper", "Honeybee", "Earthworm"],
        answerIndex: 0,
        explanation: "Whiteflies transmit the destructive Cotton Leaf Curl Virus during feeding."
    }
];

async function askGeminiChat(query, language = 'en') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'your_gemini_api_key_here') return null;

    const langNames = { en: 'English', hi: 'Hindi (हिंदी)', te: 'Telugu (తెలుగు)' };
    const targetLang = langNames[language] || 'English';

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{
                parts: [{
                    text: `You are AgriMitra AI Crop Doctor, a helpful, practical agronomist for farmers.
Answer the farmer's question clearly and concisely (under 150 words, using bullet points where helpful) in ${targetLang}.
Question: ${query}`,
                }],
            }],
            generationConfig: { temperature: 0.4 },
        }),
    });

    if (!response.ok) return null;
    const payload = await response.json();
    return payload?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

/**
 * Handles NLP conversational questions using Gemini (when configured) with local fallback
 */
async function handleFarmerQuery(query, language = 'en') {
    const rawText = (query || '').trim();
    const text = rawText.toLowerCase();

    if (!text) {
        return {
            reply: language === 'te' 
                ? 'నమస్కారం! నేను మీ అగ్రిమిత్ర AI క్రాప్ డాక్టర్. మీ పంట, వ్యాధులు, లేదా ఎరువుల గురించి అడగండి.'
                : language === 'hi'
                ? 'नमस्ते! मैं आपका एग्रीमित्र एआई डॉक्टर हूँ। फसल, बीमारी, उर्वरक या मिट्टी के बारे में पूछें।'
                : "Hello! I am your AgriMitra AI Doctor. Ask me about crop care, leaf diseases, NPK fertilizers, soil pH, or start a quiz! 🌱",
            type: 'greeting'
        };
    }

    // 1. Quiz Mode Check
    if (text.includes('quiz') || text.includes('question') || text.includes('గేమ్') || text.includes('क्विज')) {
        const randomQ = quizQuestions[Math.floor(Math.random() * quizQuestions.length)];
        return {
            reply: language === 'te'
                ? `🌱 వ్యవసాయ క్విజ్ ప్రశ్న:\n${randomQ.question}`
                : language === 'hi'
                ? `🌱 कृषि क्विज़ प्रश्न:\n${randomQ.question}`
                : `🌱 Agri Quiz Question:\n${randomQ.question}`,
            type: 'quiz',
            quizData: randomQ
        };
    }

    // 2. Fun Fact Check
    if (text.includes('fact') || text.includes('fun') || text.includes('వింత') || text.includes('रोचक')) {
        const keys = Object.keys(funFacts);
        const randomKey = keys[Math.floor(Math.random() * keys.length)];
        return {
            reply: `💡 ${funFacts[randomKey]}`,
            type: 'fun_fact'
        };
    }

    // 2.5. Try Gemini AI for rich, accurate multilingual agronomy & disease answers
    try {
        const geminiReply = await askGeminiChat(rawText, language);
        if (geminiReply) {
            return { reply: geminiReply, type: 'gemini_chat' };
        }
    } catch (err) {
        console.warn('Gemini Chat fallback:', err.message);
    }

    // 3. Match against Plant_Details.csv (Crop Care, NPK, Soil, Temperature, Irrigation)
    for (const [cropKey, data] of Object.entries(plantDetails)) {
        if (text.includes(cropKey) || (cropKey === 'rice' && (text.includes('paddy') || text.includes('వరి') || text.includes('धान')))
            || (cropKey === 'cotton' && (text.includes('పత్తి') || text.includes('कपास')))
            || (cropKey === 'wheat' && (text.includes('గోధుమ') || text.includes('गेहूं')))
            || (cropKey === 'sugarcane' && (text.includes('చెరకు') || text.includes('गन्ना')))
            || (cropKey === 'chilli' && (text.includes('మిర్చి') || text.includes('मिर्च')))
            || (cropKey === 'tomato' && (text.includes('టమాటా') || text.includes('टमाटर')))
            || (cropKey === 'potato' && (text.includes('బంగాళదుంప') || text.includes('आलू')))) {
            
            // Check specific attributes
            if (text.includes('npk') || text.includes('fertilizer') || text.includes('ఎరువు') || text.includes('खाद')) {
                const reply = language === 'te'
                    ? `🌾 **${data.CropName} ఎరువుల సలహా**:\n• **సిఫార్సు చేసిన NPK నిష్పత్తి**: ${data.Fertilizer_NPK_ratio}\n• **విత్తన మోతాదు**: ${data.Seed_Rate_kg_per_ha}\n• **ప్రత్యేక సూచన**: ${data.Special_Notes}`
                    : language === 'hi'
                    ? `🌾 **${data.CropName} उर्वरक सलाह**:\n• **अनुशंसित NPK अनुपात**: ${data.Fertilizer_NPK_ratio}\n• **बीज दर**: ${data.Seed_Rate_kg_per_ha}\n• **विशेष नोट**: ${data.Special_Notes}`
                    : `🌾 **${data.CropName} Fertilizer Advisory**:\n• **Recommended NPK Ratio**: ${data.Fertilizer_NPK_ratio}\n• **Seed Rate**: ${data.Seed_Rate_kg_per_ha} kg/ha\n• **Special Note**: ${data.Special_Notes}`;
                return { reply, type: 'agronomy', crop: data.CropName };
            }
            if (text.includes('ph') || text.includes('soil') || text.includes('నేల') || text.includes('मिट्टी')) {
                const reply = language === 'te'
                    ? `🌱 **${data.CropName} నేల & pH వివరాలు**:\n• **సరైన నేల pH**: ${data.Soil_pH}\n• **నేల రకం**: ${data.Soil_Type}\n• **లవణీయత సహనం**: ${data.Salinity_Tolerance}`
                    : language === 'hi'
                    ? `🌱 **${data.CropName} मिट्टी और pH प्रोफ़ाइल**:\n• **आदर्श मिट्टी pH**: ${data.Soil_pH}\n• **मिट्टी का प्रकार**: ${data.Soil_Type}\n• **लवणता सहनशीलता**: ${data.Salinity_Tolerance}`
                    : `🌱 **${data.CropName} Soil & pH Profile**:\n• **Ideal Soil pH**: ${data.Soil_pH}\n• **Optimal Soil Type**: ${data.Soil_Type}\n• **Salinity Tolerance**: ${data.Salinity_Tolerance}\n• **Frost Tolerance**: ${data.Frost_Tolerance}`;
                return { reply, type: 'agronomy', crop: data.CropName };
            }
            if (text.includes('water') || text.includes('irrigation') || text.includes('నీరు') || text.includes('सिंचाई')) {
                const reply = language === 'te'
                    ? `💧 **${data.CropName} నీటిపారుదల & వాతావరణం**:\n• **నీటి అవసరం**: ${data.Irrigation}\n• **సరైన ఉష్ణోగ్రత**: ${data.Opt_Temperature_C}°C\n• **తేమ**: ${data['Humidity_%']}%`
                    : language === 'hi'
                    ? `💧 **${data.CropName} सिंचाई और जलवायु**:\n• **पानी की आवश्यकता**: ${data.Irrigation}\n• **आदर्श तापमान**: ${data.Opt_Temperature_C}°C\n• **नमी**: ${data['Humidity_%']}%`
                    : `💧 **${data.CropName} Irrigation & Climate**:\n• **Water Needs**: ${data.Irrigation}\n• **Annual Rainfall**: ${data.Rainfall_mm_per_year} mm\n• **Optimal Temperature**: ${data.Opt_Temperature_C}°C\n• **Humidity**: ${data['Humidity_%']}%`;
                return { reply, type: 'agronomy', crop: data.CropName };
            }

            // General Complete Crop Summary (if not asking specifically about disease/treatment)
            if (!text.includes('disease') && !text.includes('treatment') && !text.includes('blight') && !text.includes('rust') && !text.includes('rot') && !text.includes('cure') && !text.includes('వ్యాధి') && !text.includes('उपचार')) {
                const reply = language === 'te'
                    ? `🌾 **${data.CropName} వ్యవసాయ వివరాలు**:\n• **ఉష్ణోగ్రత**: ${data.Opt_Temperature_C}°C\n• **నేల pH**: ${data.Soil_pH}\n• **NPK నిష్పత్తి**: ${data.Fertilizer_NPK_ratio}\n• **పంట కాలం**: ${data.Harvest_Time_days} రోజులు\n• **సాధారణ వ్యాధులు**: ${data.Common_Diseases}`
                    : language === 'hi'
                    ? `🌾 **${data.CropName} कृषि विवरण**:\n• **आदर्श तापमान**: ${data.Opt_Temperature_C}°C\n• **मिट्टी pH**: ${data.Soil_pH}\n• **NPK अनुपात**: ${data.Fertilizer_NPK_ratio}\n• **कटाई समय**: ${data.Harvest_Time_days} दिन\n• **प्रमुख रोग**: ${data.Common_Diseases}`
                    : `🌾 **${data.CropName} Agronomy Details**:\n${data.Description}\n\n• **Opt. Temperature**: ${data.Opt_Temperature_C}°C\n• **Soil Type & pH**: ${data.Soil_Type} (pH ${data.Soil_pH})\n• **NPK Ratio**: ${data.Fertilizer_NPK_ratio}\n• **Harvest Time**: ${data.Harvest_Time_days} days\n• **Expected Yield**: ${data.Yield_t_per_ha} t/ha\n• **Key Diseases**: ${data.Common_Diseases}\n• **Pests**: ${data.Common_Pests}`;
                return { reply, type: 'crop_info', crop: data.CropName, data };
            }
        }
    }

    // 4. Match against Disease Catalog & 39-class plantDiseaseDB
    for (const [dKey, dis] of Object.entries(diseaseCatalog)) {
        const dNameLower = dis.name.toLowerCase();
        if (text.includes(dKey) || text.includes(dis.crop.toLowerCase()) || dNameLower.split(' ').some(w => w.length > 4 && text.includes(w))) {
            const reply = language === 'te'
                ? `🩺 **${dis.name} (${dis.crop}) చికిత్స సలహా**:\n• **తీవ్రత**: ${dis.severity}\n• **లక్షణాలు**: ${dis.symptoms}\n• **💊 రసాయన చికిత్స**: ${dis.chemicalTreatment}\n• **🌿 సేంద్రీయ చికిత్స**: ${dis.organicTreatment}`
                : language === 'hi'
                ? `🩺 **${dis.name} (${dis.crop}) उपचार सलाह**:\n• **गंभीरता**: ${dis.severity}\n• **लक्षण**: ${dis.symptoms}\n• **💊 रासायनिक उपचार**: ${dis.chemicalTreatment}\n• **🌿 जैविक उपचार**: ${dis.organicTreatment}`
                : `🩺 **AI Doctor Advisory for ${dis.name} (${dis.crop})**:\n\n• **Category**: ${dis.category} (Severity: ${dis.severity})\n• **Symptoms**: ${dis.symptoms}\n• **Cause**: ${dis.cause}\n• **💊 Chemical Spray**: ${dis.chemicalTreatment}\n• **🌿 Organic Remedy**: ${dis.organicTreatment}\n• **🛡️ Prevention**: ${dis.prevention}`;
            return { reply, type: 'disease_advice', disease: dis };
        }
    }

    if (Array.isArray(plantDiseaseDB)) {
        const dbMatch = plantDiseaseDB.find(d =>
            (d.diseaseName && text.includes(d.diseaseName.toLowerCase())) ||
            (d.crop && d.condition && text.includes(d.crop.toLowerCase()) && text.includes(d.condition.toLowerCase()))
        );
        if (dbMatch) {
            const steps = (dbMatch.possibleSteps || '').split('\n')[0];
            const reply = language === 'te'
                ? `🩺 **${dbMatch.diseaseName} (${dbMatch.crop}) చికిత్స**:\n• **లక్షణాలు**: ${dbMatch.description.split('\n')[0]}\n• **💊 చికిత్స**: ${steps}\n• **మందు**: ${dbMatch.supplementName || 'AgriCare Remedy'}`
                : language === 'hi'
                ? `🩺 **${dbMatch.diseaseName} (${dbMatch.crop}) उपचार**:\n• **लक्षण**: ${dbMatch.description.split('\n')[0]}\n• **💊 उपचार**: ${steps}\n• **सुझाई गई दवा**: ${dbMatch.supplementName || 'AgriCare Remedy'}`
                : `🩺 **AI Doctor Advisory for ${dbMatch.diseaseName}**:\n• **Symptoms**: ${dbMatch.description.split('\n')[0]}\n• **💊 Treatment**: ${steps}\n• **Recommended Remedy**: ${dbMatch.supplementName || 'AgriCare Remedy'}`;
            return { reply, type: 'disease_advice', disease: dbMatch };
        }
    }

    // 5. Default General Helpful Advice
    return {
        reply: language === 'te'
            ? 'క్షమించండి, మీ ప్రశ్న స్పష్టంగా అర్థం కాలేదు. మీరు పత్తి, వరి, గోధుమ, చెరకు, మిరప పంటల సంరక్షణ, ఎరువుల NPK లేదా ఆకుల వ్యాధుల గురించి అడగవచ్చు.'
            : language === 'hi'
            ? 'माफ़ कीजिए, क्या आप कपास, धान, गेहूं, गन्ना, मिर्च की खेती, खाद NPK या फसल की बीमारियों के बारे में पूछना चाहते हैं?'
            : "I can help with crop diagnostics, optimal soil pH, NPK ratios, irrigation, pest control, and farming quiz! Try asking:\n• *'What is the treatment for Rice Blast?'*\n• *'Tell me about Cotton NPK fertilizer and soil pH'*\n• *'How to prevent Sugarcane Red Rot?'*\n• *'Start agri quiz'*",
        type: 'general_help'
    };
}

module.exports = {
    handleFarmerQuery,
    quizQuestions,
    funFacts
};
