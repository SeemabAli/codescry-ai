"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authMiddleware = authMiddleware;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const User_model_1 = require("../models/User.model");
const auth_cookie_1 = require("../utils/auth-cookie");
async function authMiddleware(req, res, next) {
    const cookieToken = (0, auth_cookie_1.getCookieValue)(req, auth_cookie_1.AUTH_COOKIE_NAME);
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null;
    const token = cookieToken || bearerToken;
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Not authorized. No token provided.",
        });
    }
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        console.error("Auth error: JWT_SECRET is missing in environment variables");
        return res.status(500).json({
            success: false,
            message: "Server authentication configuration error.",
        });
    }
    let decoded;
    try {
        decoded = jsonwebtoken_1.default.verify(token, jwtSecret);
    }
    catch {
        return res.status(401).json({
            success: false,
            message: "Not authorized. Invalid or expired token.",
        });
    }
    if (!decoded.userId) {
        return res.status(401).json({
            success: false,
            message: "Invalid token payload.",
        });
    }
    try {
        const user = await User_model_1.UserModel.findById(decoded.userId).select("_id name email role preferences");
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User not found.",
            });
        }
        req.user = {
            id: String(user._id),
            name: user.name,
            email: user.email,
            role: user.role,
            preferences: {
                seniorExplanations: user.preferences?.seniorExplanations ?? true,
                synthesizeCodeFixes: user.preferences?.synthesizeCodeFixes ?? true,
            },
        };
        next();
    }
    catch (error) {
        console.error("Auth DB lookup error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to verify user session.",
        });
    }
}
