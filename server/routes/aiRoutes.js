const express = require('express');
const router = express.Router();
const { diagnoseLeaf, getSampleLeaves, plantDetails } = require('../services/aiDoctorService');
const { handleFarmerQuery, quizQuestions, funFacts } = require('../services/aiChatService');

/**
 * @route   POST /api/ai/diagnose
 * @desc    Diagnose a crop leaf photo (camera snapshot or uploaded file)
 * @access  Public
 */
router.post('/diagnose', async (req, res) => {
    try {
        const { image, imageBase64, cropHint, language = 'en' } = req.body;
        const imgInput = image || imageBase64 || '';
        const report = await diagnoseLeaf(imgInput, cropHint, language);
        return res.status(200).json(report);
    } catch (err) {
        console.error('Error diagnosing leaf image:', err);
        return res.status(500).json({ success: false, message: 'Diagnosis failed', error: err.message });
    }
});

/**
 * @route   POST /api/ai/chat
 * @desc    Natural Language Farming Chatbot query
 * @access  Public
 */
router.post('/chat', async (req, res) => {
    try {
        const { message, language = 'en' } = req.body;
        const result = await handleFarmerQuery(message, language);
        return res.status(200).json({ success: true, ...result });
    } catch (err) {
        console.error('Error in AI Chatbot query:', err);
        return res.status(500).json({ success: false, message: 'Chatbot query failed', error: err.message });
    }
});

/**
 * @route   GET /api/ai/tts
 * @desc    Audio TTS proxy fallback (ensures EN/HI/TE voice always works)
 * @access  Public
 */
router.get('/tts', async (req, res) => {
    try {
        const text = String(req.query.text || '').trim().slice(0, 200);
        const lang = ['en', 'hi', 'te'].includes(req.query.lang) ? req.query.lang : 'en';
        if (!text) return res.status(400).json({ success: false, message: 'Missing text' });

        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(text)}`;
        const upstream = await fetch(ttsUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (!upstream.ok) {
            return res.status(502).json({ success: false, message: 'TTS upstream unavailable' });
        }
        const arrayBuf = await upstream.arrayBuffer();
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(Buffer.from(arrayBuf));
    } catch (err) {
        return res.status(500).json({ success: false, message: 'TTS failed', error: err.message });
    }
});

/**
 * @route   GET /api/ai/sample-leaves
 * @desc    Get sample leaf presets for fast testing
 * @access  Public
 */
router.get('/sample-leaves', (req, res) => {
    try {
        const samples = getSampleLeaves();
        return res.status(200).json({ success: true, samples });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @route   GET /api/ai/crops-info
 * @desc    Get complete agronomy encyclopedia
 * @access  Public
 */
router.get('/crops-info', (req, res) => {
    try {
        return res.status(200).json({ success: true, count: Object.keys(plantDetails).length, crops: plantDetails });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @route   GET /api/ai/quiz
 * @desc    Get an interactive farming quiz question
 * @access  Public
 */
router.get('/quiz', (req, res) => {
    try {
        const randomQ = quizQuestions[Math.floor(Math.random() * quizQuestions.length)];
        return res.status(200).json({ success: true, quiz: randomQ });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @route   GET /api/ai/fun-fact
 * @desc    Get a botanical fun fact
 * @access  Public
 */
router.get('/fun-fact', (req, res) => {
    try {
        const keys = Object.keys(funFacts);
        const randomKey = keys[Math.floor(Math.random() * keys.length)];
        return res.status(200).json({ success: true, crop: randomKey, fact: funFacts[randomKey] });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
