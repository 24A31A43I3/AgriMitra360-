const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const secret = process.env.JWT_SECRET || 'agrishield_360_secure_jwt_token_key_2026_farm_shield';
            
            const decoded = jwt.verify(token, secret);

            // Fetch user from DB if DB is connected
            let user = null;
            try {
                user = await User.findById(decoded.id);
            } catch (dbErr) {
                // If DB query fails or in-memory token
                user = null;
            }

            if (!user) {
                // Attach decoded payload as user fallback
                req.user = {
                    _id: decoded.id,
                    phone: decoded.phone,
                    role: decoded.role || 'farmer',
                };
            } else {
                req.user = user;
            }

            return next();
        } catch (error) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized: Invalid or expired token',
                error: error.message,
            });
        }
    }

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized: No Bearer token provided in Authorization header',
        });
    }
};

module.exports = { protect };
