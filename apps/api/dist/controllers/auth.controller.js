"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerController = registerController;
exports.loginController = loginController;
exports.getCurrentUserController = getCurrentUserController;
exports.updateCurrentUserController = updateCurrentUserController;
exports.logoutController = logoutController;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const User_model_1 = require("../models/User.model");
const auth_cookie_1 = require("../utils/auth-cookie");
const generate_token_1 = require("../utils/generate-token");
const auth_validation_1 = require("../validations/auth.validation");
async function registerController(req, res) {
    try {
        const validation = auth_validation_1.registerSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
        }
        const { name, email, password } = validation.data;
        const existingUser = await User_model_1.UserModel.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "User with this email already exists",
            });
        }
        const hashedPassword = await bcryptjs_1.default.hash(password, 12);
        const user = await User_model_1.UserModel.create({
            name,
            email,
            password: hashedPassword,
        });
        const token = (0, generate_token_1.generateToken)(String(user._id));
        (0, auth_cookie_1.setAuthCookie)(res, token);
        return res.status(201).json({
            success: true,
            message: "User registered successfully",
            user: {
                id: String(user._id),
                name: user.name,
                email: user.email,
                role: user.role,
            },
        });
    }
    catch (error) {
        if (typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "User with this email already exists",
            });
        }
        console.error("Register error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to register user",
        });
    }
}
async function loginController(req, res) {
    try {
        const validation = auth_validation_1.loginSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
        }
        const { email, password } = validation.data;
        const user = await User_model_1.UserModel.findOne({ email }).select("+password");
        if (!user || !user.password) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }
        const isPasswordCorrect = await bcryptjs_1.default.compare(password, user.password);
        if (!isPasswordCorrect) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }
        const token = (0, generate_token_1.generateToken)(String(user._id));
        (0, auth_cookie_1.setAuthCookie)(res, token);
        return res.status(200).json({
            success: true,
            message: "Login successful",
            user: {
                id: String(user._id),
                name: user.name,
                email: user.email,
                role: user.role,
            },
        });
    }
    catch (error) {
        console.error("Login error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to login user",
        });
    }
}
async function getCurrentUserController(req, res) {
    return res.status(200).json({
        success: true,
        user: req.user,
    });
}
async function updateCurrentUserController(req, res) {
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Not authorized",
            });
        }
        const validation = auth_validation_1.updateProfileSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
        }
        const updateDoc = {};
        if (validation.data.name !== undefined) {
            updateDoc.name = validation.data.name;
        }
        if (validation.data.preferences) {
            if (validation.data.preferences.seniorExplanations !== undefined) {
                updateDoc["preferences.seniorExplanations"] =
                    validation.data.preferences.seniorExplanations;
            }
            if (validation.data.preferences.synthesizeCodeFixes !== undefined) {
                updateDoc["preferences.synthesizeCodeFixes"] =
                    validation.data.preferences.synthesizeCodeFixes;
            }
        }
        const updatedUser = await User_model_1.UserModel.findByIdAndUpdate(userId, { $set: updateDoc }, { new: true, runValidators: true }).select("_id name email role preferences");
        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }
        return res.status(200).json({
            success: true,
            message: "Profile settings updated successfully",
            user: {
                id: String(updatedUser._id),
                name: updatedUser.name,
                email: updatedUser.email,
                role: updatedUser.role,
                preferences: {
                    seniorExplanations: updatedUser.preferences?.seniorExplanations ?? true,
                    synthesizeCodeFixes: updatedUser.preferences?.synthesizeCodeFixes ?? true,
                },
            },
        });
    }
    catch (error) {
        console.error("Update profile error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update profile settings",
        });
    }
}
async function logoutController(_req, res) {
    (0, auth_cookie_1.clearAuthCookie)(res);
    return res.status(200).json({
        success: true,
        message: "Logged out successfully",
    });
}
