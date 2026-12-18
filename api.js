/**
 * AgriMitra 360° - Frontend API Client
 * Connects frontend to the Node.js Express Backend & MongoDB/Twilio Services
 */
const AgriMitraAPI = (() => {
    // Detect Backend API Base URL
    const getBaseUrl = () => {
        if (window.location.protocol === 'file:') {
            return 'http://localhost:5000/api';
        }
        return '/api';
    };

    const API_BASE = getBaseUrl();
    const TOKEN_KEY = 'agrimitra_auth_token';
    const USER_KEY = 'agrimitra_user_data';

    // Token Management
    const getToken = () => localStorage.getItem(TOKEN_KEY);
    const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
    const clearToken = () => {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    };

    // User Profile Cache
    const getUser = () => {
        try {
            return JSON.parse(localStorage.getItem(USER_KEY));
        } catch (e) {
            return null;
        }
    };
    const saveUser = (user) => {
        if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    };

    // Generic Request Helper
    async function request(endpoint, options = {}) {
        const url = `${API_BASE}${endpoint}`;
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        };

        const token = getToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        try {
            const res = await fetch(url, {
                ...options,
                headers,
            });

            const data = await res.json();
            return {
                ok: res.ok,
                status: res.status,
                ...data,
            };
        } catch (err) {
            console.warn(`[AgriMitra API Error] ${endpoint}:`, err.message);
            return {
                ok: false,
                success: false,
                message: 'Could not connect to backend server. Make sure node server is running at http://localhost:5000',
                isNetworkError: true,
                error: err.message,
            };
        }
    }

    return {
        // Auth Endpoints
        auth: {
            /**
             * Send OTP via Twilio SMS to Farmer's Phone Number
             */
            sendOtp: async (phone, channel = 'sms') => {
                return await request('/auth/send-otp', {
                    method: 'POST',
                    body: JSON.stringify({ phone, channel }),
                });
            },

            /**
             * Verify OTP Code & Log in
             */
            verifyOtp: async (phone, otp) => {
                const res = await request('/auth/verify-otp', {
                    method: 'POST',
                    body: JSON.stringify({ phone, otp }),
                });

                if (res.success && res.token) {
                    setToken(res.token);
                    if (res.user) saveUser(res.user);
                }
                return res;
            },

            /**
             * Fetch Authenticated Farmer Profile
             */
            getProfile: async () => {
                return await request('/auth/me', {
                    method: 'GET',
                });
            },

            /**
             * Update Farm Details & Onboarding Settings in MongoDB
             */
            updateProfile: async (profileData) => {
                const res = await request('/auth/update-profile', {
                    method: 'POST',
                    body: JSON.stringify(profileData),
                });
                if (res.success && res.user) {
                    saveUser(res.user);
                }
                return res;
            },

            logout: () => {
                clearToken();
            },

            isLoggedIn: () => !!getToken(),
            getUser,
            getToken,
        },

        // AI Crop Health Doctor & AI Farming Chatbot
        ai: {
            /**
             * Diagnose Leaf Image from camera capture or upload
             */
            diagnoseLeaf: async (imageBase64, cropHint = '', language = 'en') => {
                return await request('/ai/diagnose', {
                    method: 'POST',
                    body: JSON.stringify({ imageBase64, cropHint, language }),
                });
            },

            /**
             * Audio TTS proxy URL (EN/HI/TE)
             */
            getTtsAudioUrl: (text, language = 'en') => {
                return `${API_BASE}/ai/tts?lang=${encodeURIComponent(language)}&text=${encodeURIComponent(text)}`;
            },

            /**
             * Ask AI Farming Chatbot a question
             */
            askChatbot: async (message, language = 'en') => {
                return await request('/ai/chat', {
                    method: 'POST',
                    body: JSON.stringify({ message, language }),
                });
            },

            /**
             * Get Sample Leaf Presets for testing
             */
            getSampleLeaves: async () => {
                return await request('/ai/sample-leaves', { method: 'GET' });
            },

            /**
             * Get complete Agronomy Encyclopedia from Plant_Details.csv
             */
            getCropsInfo: async () => {
                return await request('/ai/crops-info', { method: 'GET' });
            },

            /**
             * Get Random Farming Quiz Question
             */
            getQuiz: async () => {
                return await request('/ai/quiz', { method: 'GET' });
            },

            /**
             * Get Botanical Fun Fact
             */
            getFunFact: async () => {
                return await request('/ai/fun-fact', { method: 'GET' });
            },
        },

        // IoT Smart Irrigation & Hardware Controller
        iot: {
            /**
             * Fetch Real-Time Telemetry & Hardware Connection Status from ESP32
             */
            getStatus: async () => {
                return await request('/status', { method: 'GET' });
            },

            /**
             * Send Command to ESP32 / Arduino UNO (PUMP_ON, PUMP_OFF, AUTO, AI_MODE, MANUAL, SET_THRESHOLD)
             */
            sendControl: async (command, extra = {}) => {
                return await request('/control', {
                    method: 'POST',
                    body: JSON.stringify({ command, ...extra }),
                });
            },

            /**
             * Update IoT Auto-Threshold, Rain Shield & Mode Config
             */
            updateConfig: async (configData) => {
                return await request('/iot/config', {
                    method: 'POST',
                    body: JSON.stringify(configData || {}),
                });
            },

            /**
             * Fetch Historical Telemetry Logs
             */
            getHistory: async (limit = 50) => {
                return await request(`/iot/history?limit=${limit}`, { method: 'GET' });
            },
        },

        // Health Check
        system: {
            checkHealth: async () => {
                return await request('/health', { method: 'GET' });
            },
        },

        // AgriMarketplace (Catalog, Cart, Wishlist, Checkout, Orders, Reviews, AI Assistant)
        marketplace: {
            getCategories: async () => request('/marketplace/categories', { method: 'GET' }),
            getSellers: async () => request('/marketplace/sellers', { method: 'GET' }),
            getProducts: async (params = {}) => {
                const qs = new URLSearchParams();
                Object.entries(params).forEach(([k, v]) => {
                    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
                });
                return await request(`/marketplace/products?${qs.toString()}`, { method: 'GET' });
            },
            getProduct: async (idOrSku) => request(`/marketplace/products/${encodeURIComponent(idOrSku)}`, { method: 'GET' }),
            compare: async (productIds) => request('/marketplace/compare', {
                method: 'POST',
                body: JSON.stringify({ productIds }),
            }),
            assistant: async (query) => request('/marketplace/assistant', {
                method: 'POST',
                body: JSON.stringify({ query }),
            }),
            getCart: async () => request('/marketplace/cart', { method: 'GET' }),
            addToCart: async (productId, quantity = 1) => request('/marketplace/cart/add', {
                method: 'POST',
                body: JSON.stringify({ productId, quantity }),
            }),
            updateCartItem: async (productId, quantity) => request('/marketplace/cart/item', {
                method: 'PATCH',
                body: JSON.stringify({ productId, quantity }),
            }),
            removeCartItem: async (productId) => request(`/marketplace/cart/item/${encodeURIComponent(productId)}`, {
                method: 'DELETE',
            }),
            syncCart: async (items) => request('/marketplace/cart/sync', {
                method: 'POST',
                body: JSON.stringify({ items }),
            }),
            getWishlist: async () => request('/marketplace/wishlist', { method: 'GET' }),
            toggleWishlist: async (productId) => request('/marketplace/wishlist/toggle', {
                method: 'POST',
                body: JSON.stringify({ productId }),
            }),
            moveWishlistToCart: async (productId) => request('/marketplace/wishlist/move-to-cart', {
                method: 'POST',
                body: JSON.stringify({ productId }),
            }),
            createRazorpayOrder: async () => request('/marketplace/checkout/create-razorpay-order', { method: 'POST' }),
            placeOrder: async (payload) => request('/marketplace/orders', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
            getOrders: async () => request('/marketplace/orders', { method: 'GET' }),
            cancelOrder: async (orderId) => request(`/marketplace/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }),
            reorder: async (orderId) => request(`/marketplace/orders/${encodeURIComponent(orderId)}/reorder`, { method: 'POST' }),
            createReview: async (productId, payload) => request(`/marketplace/products/${encodeURIComponent(productId)}/reviews`, {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        },
    };
})();

// Expose globally
window.AgriMitraAPI = AgriMitraAPI;

