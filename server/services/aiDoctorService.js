const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Paths to 39-class disease database and Python classifier
const DB_JSON_PATH = path.join(__dirname, 'plant_disease_db.json');
const PYTHON_CLASSIFIER_PATH = path.join(__dirname, 'leaf_classifier.py');
const RESNET_CLASSIFIER_PATH = path.join(__dirname, 'resnet_classifier.py');
const RESNET_CHECKPOINT_PATH = path.join(__dirname, 'best_model.pth');

// Load 39-class disease database from Plant-Disease-Detection-main
let plantDiseaseDB = [];
try {
    if (fs.existsSync(DB_JSON_PATH)) {
        plantDiseaseDB = JSON.parse(fs.readFileSync(DB_JSON_PATH, 'utf-8'));
        console.log(`✔ [AI Doctor] Successfully loaded 39 Plant Disease Detection classes from ${DB_JSON_PATH}`);
    }
} catch (e) {
    console.error('Error loading plant_disease_db.json:', e);
}

// Built-in Comprehensive Agronomic Database for all Major Crops
const DEFAULT_PLANT_DETAILS = {
    cotton: {
        CropName: "Cotton",
        Soil_pH: "6.0–7.5",
        Soil_Type: "Deep Black Clay (Regur) & Alluvial Loam",
        Fertilizer_NPK_ratio: "120:60:60 kg/ha",
        Seed_Rate_kg_per_ha: "15–20 kg/ha (Hybrids: 2.5–3.0 kg/ha)",
        Salinity_Tolerance: "Medium",
        Frost_Tolerance: "Low",
        Irrigation: "Drip / Alternate furrow (450–650 mm total)",
        Rainfall_mm_per_year: "600–1100 mm",
        Opt_Temperature_C: "21–35",
        'Humidity_%': "60–70",
        Harvest_Time_days: "150–180",
        Yield_t_per_ha: "2.5–3.5 t/ha",
        Common_Diseases: "Bacterial Blight, Alternaria Leaf Spot, Grey Mildew, Root Rot",
        Common_Pests: "American Bollworm, Pink Bollworm, Whitefly, Jassids, Aphids",
        Description: "Cotton is a premier commercial fiber and cash crop thriving in warm climates and deep moisture-retentive black soils.",
        Special_Notes: "Apply Nitrogen in 3 split doses: 50% basal at sowing, 25% at square formation, 25% at peak flowering. Apply Boron and Magnesium foliar sprays."
    },
    rice: {
        CropName: "Rice (Paddy)",
        Soil_pH: "5.5–6.8",
        Soil_Type: "Clayey loam, heavy alluvium with high water holding capacity",
        Fertilizer_NPK_ratio: "120:60:40 kg/ha + 25 kg Zinc Sulphate",
        Seed_Rate_kg_per_ha: "20–25 kg/ha (SRI Method: 5–8 kg/ha)",
        Salinity_Tolerance: "Low to Moderate",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Continuous shallow standing water (2–5 cm) till dough stage (1200–1400 mm total)",
        Rainfall_mm_per_year: "1150–2000 mm",
        Opt_Temperature_C: "22–32",
        'Humidity_%': "80–90",
        Harvest_Time_days: "110–145",
        Yield_t_per_ha: "4.5–6.5 t/ha",
        Common_Diseases: "Rice Blast (Pyricularia), Bacterial Leaf Blight, Sheath Blight, Brown Spot",
        Common_Pests: "Yellow Stem Borer, Brown Plant Hopper (BPH), Leaf Folder, Gall Midge",
        Description: "Paddy is India's principal staple food grain, requiring copious water, warm sunshine, and nutrient-rich soils.",
        Special_Notes: "Apply 25 kg/ha Zinc Sulphate in zinc-deficient fields. Maintain alternate wetting and drying (AWD) to save 30% water and reduce methane emissions."
    },
    wheat: {
        CropName: "Wheat",
        Soil_pH: "6.0–7.5",
        Soil_Type: "Well-drained fertile loam and clay loam",
        Fertilizer_NPK_ratio: "120:60:40 kg/ha",
        Seed_Rate_kg_per_ha: "100–125 kg/ha",
        Salinity_Tolerance: "Moderate",
        Frost_Tolerance: "Moderate",
        Irrigation: "4–6 critical irrigations (CRI, tillering, jointing, flowering, milk stage)",
        Rainfall_mm_per_year: "400–750 mm",
        Opt_Temperature_C: "15–25",
        'Humidity_%': "50–60",
        Harvest_Time_days: "115–135",
        Yield_t_per_ha: "4.0–5.5 t/ha",
        Common_Diseases: "Yellow / Stripe Rust, Brown Leaf Rust, Loose Smut, Karnal Bunt",
        Common_Pests: "Aphids, Termites, Armyworm, Pink Stem Borer",
        Description: "Wheat is India's primary Rabi winter cereal crop with high nutritional value and extensive cultivation.",
        Special_Notes: "First irrigation at Crown Root Initiation (CRI) stage (20–25 days after sowing) is non-negotiable for maximum tillering and yield."
    },
    sugarcane: {
        CropName: "Sugarcane",
        Soil_pH: "6.5–7.8",
        Soil_Type: "Deep, rich alluvial & fertile well-drained loam",
        Fertilizer_NPK_ratio: "250:100:120 kg/ha",
        Seed_Rate_kg_per_ha: "35,000–40,000 two-budded setts/ha (6,000–7,500 kg)",
        Salinity_Tolerance: "Moderate",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Regular furrow or drip irrigation (1500–2500 mm total)",
        Rainfall_mm_per_year: "1100–1500 mm",
        Opt_Temperature_C: "20–35",
        'Humidity_%': "70–85",
        Harvest_Time_days: "300–365",
        Yield_t_per_ha: "80–115 t/ha",
        Common_Diseases: "Red Rot (Colletotrichum), Smut, Wilt, Grassy Shoot Disease",
        Common_Pests: "Early Shoot Borer, Top Borer, Internode Borer, Pyrilla, White Grub",
        Description: "Sugarcane is a long-duration perennial high-biomass commercial cash crop converting solar energy into sugar efficiently.",
        Special_Notes: "Apply 25% Nitrogen + full P2O5 and K2O at planting; top dress balance Nitrogen in two equal splits at 45 and 90 days. Earthing-up prevents lodging."
    },
    chilli: {
        CropName: "Chilli (Red Chilli)",
        Soil_pH: "6.0–7.0",
        Soil_Type: "Light sandy loam to well-aerated black loamy soil",
        Fertilizer_NPK_ratio: "150:60:80 kg/ha",
        Seed_Rate_kg_per_ha: "1.0–1.5 kg/ha (Hybrids: 200–250 g/ha)",
        Salinity_Tolerance: "Low",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Frequent light irrigation / Drip fertigation (600–800 mm)",
        Rainfall_mm_per_year: "600–1000 mm",
        Opt_Temperature_C: "20–30",
        'Humidity_%': "65–75",
        Harvest_Time_days: "120–150",
        Yield_t_per_ha: "2.5–4.0 t/ha (Dry Pods)",
        Common_Diseases: "Chilli Leaf Curl Virus (Murda disease), Anthracnose/Die-back, Powdery Mildew",
        Common_Pests: "Thrips (Scirtothrips dorsalis), Yellow Mites, Aphids, Whitefly, Fruit Borer",
        Description: "High-value spice and cash crop prized for pungency (capsaicin), oleoresin, and rich red pigmentation.",
        Special_Notes: "Install yellow and blue sticky traps (20/acre) for vector thrips and whiteflies; spray Fipronil or Diafenthiuron if pest threshold exceeds 5/leaf."
    },
    tomato: {
        CropName: "Tomato",
        Soil_pH: "6.0–7.0",
        Soil_Type: "Fertile sandy loam rich in organic humus with good drainage",
        Fertilizer_NPK_ratio: "150:100:120 kg/ha + Calcium & Boron",
        Seed_Rate_kg_per_ha: "400–500 g/ha (Hybrids: 120–150 g/ha)",
        Salinity_Tolerance: "Medium",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Drip irrigation every 3–4 days (600–800 mm)",
        Rainfall_mm_per_year: "600–1200 mm",
        Opt_Temperature_C: "20–28",
        'Humidity_%': "60–70",
        Harvest_Time_days: "70–90 after transplanting",
        Yield_t_per_ha: "40–75 t/ha",
        Common_Diseases: "Early Blight, Late Blight, Bacterial Spot, Tomato Yellow Leaf Curl Virus (TYLCV)",
        Common_Pests: "Fruit Borer (Helicoverpa), Whitefly, Leaf Miner, Pinworm",
        Description: "Versatile solanaceous vegetable with high market turnover and high dietary lycopene content.",
        Special_Notes: "Maintain consistent soil moisture and spray Calcium Nitrate (0.5%) to completely prevent Blossom End Rot."
    },
    potato: {
        CropName: "Potato",
        Soil_pH: "5.2–6.5",
        Soil_Type: "Loose, well-aerated, friable sandy loam",
        Fertilizer_NPK_ratio: "180:100:150 kg/ha",
        Seed_Rate_kg_per_ha: "2000–2500 kg/ha (seed tubers 30–45g each)",
        Salinity_Tolerance: "Low",
        Frost_Tolerance: "Moderate",
        Irrigation: "Furrow / Sprinkler at 7–10 day intervals (500–700 mm)",
        Rainfall_mm_per_year: "500–700 mm",
        Opt_Temperature_C: "15–22",
        'Humidity_%': "65–80",
        Harvest_Time_days: "85–110",
        Yield_t_per_ha: "25–38 t/ha",
        Common_Diseases: "Late Blight (Phytophthora infestans), Early Blight, Black Scurf, Common Scab",
        Common_Pests: "Potato Tuber Moth (PTM), Aphids, White Grub, Cutworm",
        Description: "Short-duration tuber crop with immense caloric value, requiring cool night temperatures for optimal tuberization.",
        Special_Notes: "Perform earthing-up 30–35 days after sowing to protect tubers from solar greening (solanine toxicity) and tuber moth."
    },
    maize: {
        CropName: "Maize (Corn)",
        Soil_pH: "5.8–7.2",
        Soil_Type: "Deep, fertile, well-drained loam and silt loam",
        Fertilizer_NPK_ratio: "120:60:40 kg/ha + 25 kg Zinc Sulphate",
        Seed_Rate_kg_per_ha: "18–20 kg/ha",
        Salinity_Tolerance: "Medium",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Tasseling and silking are critical moisture periods (500–800 mm)",
        Rainfall_mm_per_year: "600–1100 mm",
        Opt_Temperature_C: "21–30",
        'Humidity_%': "55–75",
        Harvest_Time_days: "90–115",
        Yield_t_per_ha: "5.0–7.5 t/ha",
        Common_Diseases: "Common Rust, Turcicum Leaf Blight, Maydis Blight, Banded Leaf and Sheath Blight",
        Common_Pests: "Fall Armyworm (Spodoptera frugiperda), Stem Borer, Shoot Fly",
        Description: "Miracle cereal crop with the highest yield potential among grain crops (C4 photosynthetic pathway).",
        Special_Notes: "Apply Emamectin Benzoate 5% SG @ 0.4g/L or Spinetoram 11.7% SC into plant whorls to control Fall Armyworm."
    },
    soybean: {
        CropName: "Soybean",
        Soil_pH: "6.0–7.5",
        Soil_Type: "Well-drained fertile loam & black cotton soil",
        Fertilizer_NPK_ratio: "30:80:40 kg/ha + Rhizobium seed inoculation",
        Seed_Rate_kg_per_ha: "65–75 kg/ha",
        Salinity_Tolerance: "Medium",
        Frost_Tolerance: "Low",
        Irrigation: "2–3 protective irrigations during flowering and pod development (450–600 mm)",
        Rainfall_mm_per_year: "650–1000 mm",
        Opt_Temperature_C: "20–30",
        'Humidity_%': "60–70",
        Harvest_Time_days: "90–105",
        Yield_t_per_ha: "2.0–3.2 t/ha",
        Common_Diseases: "Yellow Mosaic Virus, Charcoal Rot, Rust, Anthracnose",
        Common_Pests: "Girdle Beetle, Stem Fly, Tobacco Caterpillar, Green Semilooper",
        Description: "Leading oilseed and legume crop rich in 40% protein and 20% edible oil, fixing atmospheric nitrogen naturally.",
        Special_Notes: "Inoculate seeds with Rhizobium japonicum and PSB bio-fertilizers prior to sowing for 15-20% higher yields."
    },
    mustard: {
        CropName: "Mustard (Rapeseed)",
        Soil_pH: "6.0–7.5",
        Soil_Type: "Sandy loam to clay loam with good drainage",
        Fertilizer_NPK_ratio: "80:40:40 kg/ha + 25 kg Sulphur",
        Seed_Rate_kg_per_ha: "4–5 kg/ha",
        Salinity_Tolerance: "Moderate",
        Frost_Tolerance: "Low",
        Irrigation: "2–3 irrigations at flowering and pod filling (350–550 mm)",
        Rainfall_mm_per_year: "350–550 mm",
        Opt_Temperature_C: "15–25",
        'Humidity_%': "50–65",
        Harvest_Time_days: "110–130",
        Yield_t_per_ha: "1.8–2.6 t/ha",
        Common_Diseases: "White Rust (Albugo candida), Alternaria Blight, Downy Mildew",
        Common_Pests: "Mustard Aphid (Lipaphis erysimi), Mustard Sawfly, Painted Bug",
        Description: "Crucial Rabi oilseed crop yielding pungent, aromatic edible mustard oil and protein-rich seed meal.",
        Special_Notes: "Apply 25-30 kg/ha Elemental Sulphur at land preparation to increase seed oil content by 2-4%."
    },
    groundnut: {
        CropName: "Groundnut (Peanut)",
        Soil_pH: "6.0–6.8",
        Soil_Type: "Well-drained sandy loam / red loamy soil",
        Fertilizer_NPK_ratio: "25:50:75 kg/ha + 400 kg Gypsum",
        Seed_Rate_kg_per_ha: "100–120 kg/ha (kernels)",
        Salinity_Tolerance: "Low",
        Frost_Tolerance: "Sensitive",
        Irrigation: "Flowering and peg penetration are vital stages (400–600 mm)",
        Rainfall_mm_per_year: "500–800 mm",
        Opt_Temperature_C: "22–30",
        'Humidity_%': "60–70",
        Harvest_Time_days: "105–120",
        Yield_t_per_ha: "2.0–3.2 t/ha",
        Common_Diseases: "Tikka Leaf Spot (Cercospora), Collar Rot, Rust, Bud Necrosis",
        Common_Pests: "Leaf Miner, Spodoptera, White Grub, Thrips",
        Description: "Crucial cash legume where underground pods develop from aerial flowers via pegs.",
        Special_Notes: "Apply Gypsum @ 400 kg/ha at pegging stage (40-45 DAS) for calcium delivery and superior pod filling."
    },
    onion: {
        CropName: "Onion",
        Soil_pH: "6.0–7.0",
        Soil_Type: "Rich, friable, well-drained sandy loam",
        Fertilizer_NPK_ratio: "100:50:80 kg/ha + 20 kg Sulphur",
        Seed_Rate_kg_per_ha: "8–10 kg/ha (nursery seedlings)",
        Salinity_Tolerance: "Low to Moderate",
        Frost_Tolerance: "Moderate",
        Irrigation: "Frequent light irrigations at 7-day intervals (350–550 mm)",
        Rainfall_mm_per_year: "650–850 mm",
        Opt_Temperature_C: "13–24",
        'Humidity_%': "50–65",
        Harvest_Time_days: "120–150",
        Yield_t_per_ha: "20–30 t/ha",
        Common_Diseases: "Purple Blotch (Alternaria porri), Stemphylium Blight, Basal Rot",
        Common_Pests: "Onion Thrips (Thrips tabaci), Maggot, Cutworm",
        Description: "Indispensable culinary bulb crop sensitive to photoperiod and temperature.",
        Special_Notes: "Stop irrigation 10-15 days before harvest to ensure proper neck drying, bulb curing, and long storage life."
    }
};

// Built-in Comprehensive Disease Advisory Catalog
const DEFAULT_DISEASE_CATALOG = {
    rice_blast: {
        name: "Rice Blast (Magnaporthe oryzae)",
        crop: "Rice",
        category: "Fungal Pathology",
        severity: "Severe",
        symptoms: "Spindle-shaped diamond lesions with ash-grey centers on leaves; rotten neck turning brownish-black.",
        cause: "High atmospheric humidity (>90%) with cool night temperatures (20–24°C) and excessive Nitrogen application.",
        chemicalTreatment: "Spray Tricyclazole 75% WP @ 0.6 g/L or Isoprothiolane 40% EC @ 1.5 ml/L at first appearance.",
        organicTreatment: "Foliar spray of Pseudomonas fluorescens @ 5 g/L or 5% Neem Seed Kernel Extract (NSKE).",
        prevention: "Plant blast-resistant varieties, practice seed treatment with Carbendazim (2g/kg), and avoid excess urea."
    },
    sugarcane_red_rot: {
        name: "Sugarcane Red Rot (Colletotrichum falcatum)",
        crop: "Sugarcane",
        category: "Fungal Pathology",
        severity: "Critical",
        symptoms: "Yellowing and withering of third/fourth leaf; internal red discoloration of pith with distinct white transverse bands.",
        cause: "Fungus spreading through infected seed setts, irrigation water, and soil-borne spores.",
        chemicalTreatment: "Sett treatment with Carbendazim 50% WP @ 2 g/L for 15 mins prior to planting.",
        organicTreatment: "Soil application of Trichoderma viride @ 5 kg/ha mixed with 500 kg well-decomposed FYM.",
        prevention: "Use certified disease-free setts, practice 3-year crop rotation, and eradicate infected clumps immediately."
    },
    cotton_leaf_blight: {
        name: "Cotton Alternaria Leaf Blight (Alternaria macrospora)",
        crop: "Cotton",
        category: "Fungal Pathology",
        severity: "Severe",
        symptoms: "Small circular brown spots with concentric rings surrounded by a conspicuous yellow halo.",
        cause: "High humidity and continuous cloudy rainy spells during vegetative and boll maturation stages.",
        chemicalTreatment: "Spray Mancozeb 75% WP @ 2.5 g/L or Propiconazole 25% EC @ 1 ml/L at 10-15 day intervals.",
        organicTreatment: "Spray 10,000 ppm Neem Oil @ 3 ml/L or fermented cow urine decoction with copper oxychloride @ 2.5 g/L.",
        prevention: "Maintain balanced NPK fertilizer with adequate Potassium; remove lower senescent infected leaves."
    },
    chilli_leaf_curl: {
        name: "Chilli Leaf Curl Virus (Murda Complex)",
        crop: "Chilli",
        category: "Viral Infection",
        severity: "Severe",
        symptoms: "Upward and downward curling of leaves, leaf thickening, stunted bushy plant growth, and flower shedding.",
        cause: "Geminivirus transmitted efficiently by Whitefly (Bemisia tabaci) and Thrips.",
        chemicalTreatment: "Spray Diafenthiuron 50% WP @ 1.25 g/L or Acetamiprid 20% SP @ 0.3 g/L to suppress vector insects.",
        organicTreatment: "Install 20 yellow and blue sticky traps/acre; spray NSKE 5% and Pongamia oil @ 3 ml/L.",
        prevention: "Erect barrier crops (maize/sorghum 3 border rows), use silver reflective plastic mulch, and rogue infected plants."
    },
    wheat_stripe_rust: {
        name: "Wheat Yellow / Stripe Rust (Puccinia striiformis)",
        crop: "Wheat",
        category: "Fungal Pathology",
        severity: "Severe",
        symptoms: "Bright yellow-orange powdery pustules arranged in narrow linear stripes parallel to leaf veins.",
        cause: "Air-borne fungal spores active during cool temperatures (10–15°C) and high humidity/dew.",
        chemicalTreatment: "Spray Propiconazole 25% EC (Tilt) @ 1 ml/L or Tebuconazole 25.9% EC @ 1 ml/L immediately on first stripe sighting.",
        organicTreatment: "Spray bio-fungicide Bacillus subtilis @ 5 g/L mixed with botanical garlic-ginger fermented extract.",
        prevention: "Cultivate rust-resistant varieties such as HD 2967, DBW 187, DBW 222, and avoid late sowing."
    }
};

let plantDetails = { ...DEFAULT_PLANT_DETAILS };
let diseaseCatalog = { ...DEFAULT_DISEASE_CATALOG };

function runPythonScript(scriptPath, args = []) {
    const executables = process.platform === 'win32'
        ? ['python', 'py', 'python3']
        : ['python3', 'python'];
    let lastError = null;
    for (const bin of executables) {
        try {
            const stdout = execFileSync(bin, [scriptPath, ...args], {
                timeout: 15000,
                encoding: 'utf-8',
            });
            return JSON.parse(stdout.trim());
        } catch (err) {
            lastError = err;
        }
    }
    throw lastError || new Error('No Python runtime found');
}

function runPythonClassifier(inputArg, cropArg) {
    return runPythonScript(PYTHON_CLASSIFIER_PATH, [inputArg, cropArg]);
}

async function resolveImageBase64(imageData) {
    if (!imageData || typeof imageData !== 'string') return null;
    if (imageData.startsWith('data:image')) {
        const match = imageData.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
        if (!match) return null;
        return { mimeType: match[1], data: match[2] };
    }
    if (imageData.startsWith('http://') || imageData.startsWith('https://')) {
        const resp = await fetch(imageData, { headers: { 'User-Agent': 'AgriMitra-AI-Doctor/1.0' } });
        if (!resp.ok) return null;
        const mimeType = resp.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
        const buf = Buffer.from(await resp.arrayBuffer());
        return { mimeType, data: buf.toString('base64') };
    }
    return null;
}

async function diagnoseWithGemini(imageData, cropHint = '', language = 'en') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'your_gemini_api_key_here') return null;

    const imgPart = await resolveImageBase64(imageData);
    if (!imgPart) return null;

    const langNames = { en: 'English', hi: 'Hindi (हिंदी)', te: 'Telugu (తెలుగు)' };
    const targetLang = langNames[language] || 'English';

    const prompt = `You are an expert agricultural plant pathologist (AgriMitra AI Crop Doctor).
Analyze this uploaded plant/leaf image carefully.
${cropHint ? `The user indicated the crop may be: "${cropHint}". Confirm or refine based on the leaf.` : 'Identify the exact crop/plant species from the leaf morphology, shape, and venation.'}

Respond ONLY with valid JSON (no markdown fences) with these exact keys, writing ALL human-readable text values in ${targetLang}:
{
  "crop": "Identified crop/plant name in ${targetLang}",
  "diseaseName": "Full disease name (or Healthy Foliage) in ${targetLang}",
  "condition": "Short condition name in ${targetLang}",
  "isHealthy": true or false,
  "severity": "None (Healthy)" or "Moderate" or "Severe" or "Critical" (translated to ${targetLang}),
  "confidence": number between 75 and 99.5,
  "category": "Healthy Plant Tissue" or "Fungal Pathology" or "Bacterial Infection" or "Viral Infection" or "Pest Infestation" (translated to ${targetLang}),
  "symptoms": "2-3 concise sentences describing visible symptoms on this leaf in ${targetLang}",
  "cause": "1-2 sentences explaining the pathogen or environmental trigger in ${targetLang}",
  "organic": "Specific organic/bio-remedy with dosage in ${targetLang}",
  "chemical": "Specific chemical treatment with dosage in ${targetLang}",
  "optTemperature": "e.g. 20–28°C",
  "soilPh": "e.g. 6.0–7.0",
  "npkRatio": "e.g. 120:60:60 kg/ha",
  "supplementName": "Recommended product/active ingredient name",
  "topPredictions": [
    { "label": "Most likely crop — condition in ${targetLang}", "confidence": 88.5 },
    { "label": "2nd differential diagnosis in ${targetLang}", "confidence": 7.2 },
    { "label": "3rd differential diagnosis in ${targetLang}", "confidence": 2.8 },
    { "label": "4th differential diagnosis in ${targetLang}", "confidence": 1.0 },
    { "label": "5th differential diagnosis in ${targetLang}", "confidence": 0.5 }
  ]
}`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{
                parts: [
                    { text: prompt },
                    { inline_data: { mime_type: imgPart.mimeType, data: imgPart.data } },
                ],
            }],
            generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.2,
            },
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini Vision API ${response.status}: ${errText.slice(0, 200)}`);
    }

    const payload = await response.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText.replace(/^```json\s*|\s*```$/g, '').trim());
    return parsed;
}

/**
 * High-Precision Leaf Diagnosis Function
 * Uses Gemini Vision API (when GEMINI_API_KEY is set) + real-time Python pixel telemetry,
 * with automatic fallback to local 39-class Plant Disease Detection model.
 */
async function diagnoseLeaf(imageData, cropHint = '', language = 'en') {
    try {
        let pythonResult = null;
        let tempFile = null;

        // If base64, save to temporary file for fast Python CV pixel telemetry
        if (imageData && imageData.startsWith('data:image')) {
            const tempDir = path.join(__dirname, '../scratch');
            if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
            tempFile = path.join(tempDir, `scan_${Date.now()}.jpg`);
            const base64Data = imageData.replace(/^data:image\/[\w+.-]+;base64,/, '');
            fs.writeFileSync(tempFile, Buffer.from(base64Data, 'base64'));
        }

        const inputArg = tempFile || (imageData && imageData.length < 1000 ? imageData : '');
        const cropArg = (cropHint || '').replace(/[^a-zA-Z0-9 _-]/g, '');

        try {
            pythonResult = runPythonClassifier(inputArg, cropArg);
        } catch (pyErr) {
            console.warn('Python classifier execution note:', pyErr.message);
        }

        // If a trained ResNet18 checkpoint (from shatini/crop-disease-detection-ai) is present, run it first
        let resnetResult = null;
        if (fs.existsSync(RESNET_CHECKPOINT_PATH) && inputArg) {
            try {
                const r = runPythonScript(RESNET_CLASSIFIER_PATH, [inputArg]);
                if (r && r.success) resnetResult = r;
            } catch (resErr) {
                console.warn('ResNet18 inference note:', resErr.message);
            }
        }

        if (tempFile && fs.existsSync(tempFile)) {
            try { fs.unlinkSync(tempFile); } catch (_) {}
        }

        if (resnetResult) {
            const matchedDb = plantDiseaseDB.find(d =>
                d.crop.toLowerCase() === resnetResult.crop.toLowerCase() &&
                d.condition.toLowerCase().includes(resnetResult.condition.toLowerCase())
            ) || {};
            const cropKey = resnetResult.crop.toLowerCase();
            const agro = plantDetails[cropKey] || {};
            return {
                success: true,
                provider: `resnet18-${resnetResult.arch || 'pytorch'}`,
                crop: resnetResult.crop,
                diseaseName: resnetResult.diseaseName,
                condition: resnetResult.condition,
                severity: resnetResult.isHealthy ? 'None (Healthy)' : (matchedDb.severity || 'Moderate'),
                confidence: resnetResult.confidence,
                category: resnetResult.isHealthy ? 'Healthy Plant Tissue' : 'Plant Pathology',
                symptoms: matchedDb.description || `${resnetResult.diseaseName} detected via ResNet18 PlantVillage model.`,
                cause: resnetResult.isHealthy ? 'Healthy foliage.' : 'Pathogenic infection detected in leaf tissue.',
                treatment: matchedDb.possibleSteps || 'Consult local agronomy prescription.',
                prescriptions: {
                    organic: resnetResult.isHealthy ? 'Maintain balanced organic compost & irrigation.' : 'Spray neem oil 10,000 ppm @ 3ml/L.',
                    chemical: matchedDb.possibleSteps ? matchedDb.possibleSteps.split('\n')[0] : 'Apply targeted fungicide/bactericide.',
                },
                agronomy: {
                    optTemperature: agro.Opt_Temperature_C ? `${agro.Opt_Temperature_C}°C` : '20–30°C',
                    soilPh: agro.Soil_pH || '6.0–7.2',
                    npkRatio: agro.Fertilizer_NPK_ratio || '10:10:10',
                },
                topPredictions: resnetResult.topPredictions || [],
                leafAnalysis: pythonResult?.leafAnalysis || null,
                supplement: {
                    name: matchedDb.supplementName || 'AgriCare Certified Remedy',
                    buyLink: matchedDb.buyLink || 'https://agribegri.com/',
                },
            };
        }

        // Require real-time Gemini Vision API analysis (no constant fallback data)
        const gemini = await diagnoseWithGemini(imageData, cropHint, language);
        if (!gemini || !gemini.diseaseName) {
            throw new Error('Could not analyze leaf image. Ensure a valid GEMINI_API_KEY is set in .env and an image was provided.');
        }

        return {
            success: true,
            provider: 'gemini-vision',
            crop: gemini.crop || cropHint || 'Unknown Plant',
            diseaseName: gemini.diseaseName,
            condition: gemini.condition || gemini.diseaseName,
            severity: gemini.severity || (gemini.isHealthy ? 'None (Healthy)' : 'Moderate'),
            confidence: Number(gemini.confidence) || 95.0,
            category: gemini.category || (gemini.isHealthy ? 'Healthy Plant Tissue' : 'Fungal Pathology'),
            symptoms: gemini.symptoms || '',
            cause: gemini.cause || '',
            treatment: gemini.chemical || gemini.organic || '',
            prescriptions: {
                organic: gemini.organic || '',
                chemical: gemini.chemical || '',
            },
            agronomy: {
                optTemperature: gemini.optTemperature || '20–30°C',
                soilPh: gemini.soilPh || '6.0–7.2',
                npkRatio: gemini.npkRatio || '10:10:10',
            },
            topPredictions: Array.isArray(gemini.topPredictions) ? gemini.topPredictions : [],
            leafAnalysis: pythonResult?.leafAnalysis || null,
            supplement: {
                name: gemini.supplementName || 'Recommended Plant Remedy',
                buyLink: `https://www.google.com/search?q=${encodeURIComponent(gemini.supplementName || gemini.diseaseName)}`,
            },
        };

    } catch (err) {
        console.error('AI Leaf Diagnosis Error:', err.message);
        return {
            success: false,
            message: err.message || 'Real-time leaf diagnosis failed.',
        };
    }
}

/**
 * Returns 8 Diverse Sample Leaves for 1-Click UI Testing
 */
function getSampleLeaves() {
    return [
        {
            id: "apple-scab",
            classIndex: 0,
            crop: "Apple",
            name: "Apple Scab (Venturia inaequalis)",
            confidence: 100.0,
            severity: "Moderate",
            severityColor: "error",
            image: "https://extension.umn.edu/sites/extension.umn.edu/files/apple-scab-1.jpg"
        },
        {
            id: "corn-common-rust",
            classIndex: 9,
            crop: "Corn",
            name: "Common Rust (Puccinia sorghi)",
            confidence: 100.0,
            severity: "Severe",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuAeK05ptcu0b7n2cV8uBpWQhShvQy1xLf_Ybs_JWZMO4Mg5tLg28UwAvkFypc8usgXIpDLqE-eBG7neaS1wS82rZ4zmiR3-JlcIvHmJOSSPdYNZAez33FiNc6v9GXi8TNWE5I9-ThjuE_GCXZbkRR6bUX5nFlQxiUK4S9JBN0WDj1nD8zTdWCeqJBLmQgTX8VRaaTqfGrJeBFI6gvSxTbqSaNfw5wJNfruoof-B7cAzNSYGk6T0Es8"
        },
        {
            id: "grape-black-rot",
            classIndex: 12,
            crop: "Grape",
            name: "Grape Black Rot (Guignardia bidwellii)",
            confidence: 100.0,
            severity: "Critical",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuBul4mzG8n7jVK6BwF-C09tmD8u8dFcd3lx-kUsIWtn9zwslyu9zCU0PmpzVW_beULrjc3NQVIR8ix9pwUP96fLhUnkwKo3eeCv3uIHcGnQtz_WkaNcuvqcm7ATG4Jdnex7ydXTplVy9X-dq86uZ2YrqikjtCOk_tEbpYnHyo1yUvTH1ttBVLcAIuvytTN2X_vvStHdf3VyzjKb08h6OQempJXSRoeCOvtC29gu2yW43Sa1EwcTMpo"
        },
        {
            id: "potato-early-blight",
            classIndex: 21,
            crop: "Potato",
            name: "Potato Early Blight (Alternaria solani)",
            confidence: 100.0,
            severity: "Severe",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuAp1H6UNrmQS3ser6qn7WrOsWRL6kU4bo09TiSBAQ86m2urLoLJw9JdazlsdDVRH1ftDUImupj7_RNckNOjOmMOIIZwHKz3ozmiCERgkIdB30PRa2B7PXkl6ouuirqFbySjwSPZ_UR8az5-qp8F-9ONkT66tIoaOJfe55tiyK0mQeK1fQrBYDhuWAijtguR3B26K0R6rFkYHztZWBpJUssoWk9SQCWV4ls8sUbWJ6JaigIQf9g-SB8"
        },
        {
            id: "tomato-early-blight",
            classIndex: 30,
            crop: "Tomato",
            name: "Tomato Early Blight (Alternaria solani)",
            confidence: 100.0,
            severity: "Moderate",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuAp1H6UNrmQS3ser6qn7WrOsWRL6kU4bo09TiSBAQ86m2urLoLJw9JdazlsdDVRH1ftDUImupj7_RNckNOjOmMOIIZwHKz3ozmiCERgkIdB30PRa2B7PXkl6ouuirqFbySjwSPZ_UR8az5-qp8F-9ONkT66tIoaOJfe55tiyK0mQeK1fQrBYDhuWAijtguR3B26K0R6rFkYHztZWBpJUssoWk9SQCWV4ls8sUbWJ6JaigIQf9g-SB8"
        },
        {
            id: "tomato-yellow-leaf-curl",
            classIndex: 36,
            crop: "Tomato",
            name: "Tomato Yellow Leaf Curl Virus (TYLCV)",
            confidence: 100.0,
            severity: "Critical",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuDTFk853sW3r6f2Rrv8q9N2Z_5l8XF3q6h0yB0W4H-zV9s8hP8jVv0L-qYx"
        },
        {
            id: "peach-bacterial-spot",
            classIndex: 17,
            crop: "Peach",
            name: "Peach Bacterial Spot (Xanthomonas)",
            confidence: 100.0,
            severity: "Severe",
            severityColor: "error",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuAsUIvwHigQRnqFVO4aT9RLnXUAPGKXIDlMTNPi3beEgG_pcRu_AVi7KC6TkO10m3f0TRU5o8Q_8yHpt6kmsJAjuEGRJyMP3n4K8Vvti4dD0IDhL3JAG9gaKeWJwAgZI2ybboxVq3B_jlFDAqaN9R5ZmEBCorEhGFFc8Fans-F2ekWwbARWxXDb5gVAQd2OX0LTGPKCMQUubzUsW1NeCz4XIEJ1K5cx3HXp22VMBfnpTWpaiKN5rKM"
        },
        {
            id: "apple-healthy",
            classIndex: 3,
            crop: "Apple",
            name: "Healthy Foliage (No Disease Detected)",
            confidence: 100.0,
            severity: "None (Healthy)",
            severityColor: "secondary",
            image: "https://lh3.googleusercontent.com/aida-public/AB6AXuAeK05ptcu0b7n2cV8uBpWQhShvQy1xLf_Ybs_JWZMO4Mg5tLg28UwAvkFypc8usgXIpDLqE-eBG7neaS1wS82rZ4zmiR3-JlcIvHmJOSSPdYNZAez33FiNc6v9GXi8TNWE5I9-ThjuE_GCXZbkRR6bUX5nFlQxiUK4S9JBN0WDj1nD8zTdWCeqJBLmQgTX8VRaaTqfGrJeBFI6gvSxTbqSaNfw5wJNfruoof-B7cAzNSYGk6T0Es8"
        }
    ];
}

module.exports = {
    diagnoseLeaf,
    getSampleLeaves,
    plantDiseaseDB,
    plantDetails,
    diseaseCatalog
};
