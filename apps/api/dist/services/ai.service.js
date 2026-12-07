"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiServiceError = void 0;
exports.analyzeReviewWithAI = analyzeReviewWithAI;
exports.reviewCodeStructuredWithAI = reviewCodeStructuredWithAI;
exports.startPRReviewWithAI = startPRReviewWithAI;
exports.getPRReviewStateFromAI = getPRReviewStateFromAI;
exports.resumePRReviewWithAI = resumePRReviewWithAI;
const axios_1 = __importDefault(require("axios"));
class AiServiceError extends Error {
    statusCode;
    constructor(statusCode, publicMessage) {
        super(publicMessage);
        this.name = "AiServiceError";
        this.statusCode = statusCode;
    }
}
exports.AiServiceError = AiServiceError;
function getAiServiceUrl() {
    return (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(/\/+$/, "");
}
function getInternalHeaders() {
    const headers = {
        "Content-Type": "application/json",
    };
    const apiKey = process.env.AI_SERVICE_API_KEY?.trim();
    if (apiKey) {
        headers["X-Internal-API-Key"] = apiKey;
    }
    return headers;
}
function handleAiError(error, fallbackMessage) {
    if (axios_1.default.isAxiosError(error)) {
        const status = error.response?.status;
        console.error("AI service request failed:", {
            status,
            code: error.code,
            detail: error.response?.data?.detail,
            message: error.message,
        });
        if (status && status >= 400 && status < 500) {
            const clientDetail = typeof error.response?.data?.detail === "string"
                ? error.response.data.detail
                : fallbackMessage;
            throw new AiServiceError(status, clientDetail);
        }
        if (error.code === "ECONNABORTED") {
            throw new AiServiceError(504, "AI service timed out while analyzing code. Please try again.");
        }
        throw new AiServiceError(502, "AI service is temporarily unavailable. Please try again.");
    }
    console.error("Unexpected AI service error:", error);
    throw new AiServiceError(502, fallbackMessage);
}
async function analyzeReviewWithAI(payload) {
    try {
        const response = await axios_1.default.post(`${getAiServiceUrl()}/api/reviews/analyze`, payload, {
            timeout: 60_000,
            headers: getInternalHeaders(),
        });
        return response.data;
    }
    catch (error) {
        handleAiError(error, "Failed to analyze code review.");
    }
}
async function reviewCodeStructuredWithAI(payload) {
    try {
        const response = await axios_1.default.post(`${getAiServiceUrl()}/api/review-code`, payload, {
            timeout: 60_000,
            headers: getInternalHeaders(),
        });
        return response.data;
    }
    catch (error) {
        handleAiError(error, "Failed to run structured code review.");
    }
}
async function startPRReviewWithAI(payload) {
    try {
        const response = await axios_1.default.post(`${getAiServiceUrl()}/api/agent/review-pr`, payload, {
            timeout: 90_000,
            headers: getInternalHeaders(),
        });
        return response.data;
    }
    catch (error) {
        handleAiError(error, "Failed to initiate autonomous PR review.");
    }
}
async function getPRReviewStateFromAI(threadId) {
    try {
        const response = await axios_1.default.get(`${getAiServiceUrl()}/api/agent/review-pr/${encodeURIComponent(threadId)}/state`, {
            timeout: 30_000,
            headers: getInternalHeaders(),
        });
        return response.data;
    }
    catch (error) {
        handleAiError(error, "Failed to retrieve PR review state.");
    }
}
async function resumePRReviewWithAI(threadId, payload) {
    try {
        const response = await axios_1.default.post(`${getAiServiceUrl()}/api/agent/review-pr/${encodeURIComponent(threadId)}/resume`, payload, {
            timeout: 90_000,
            headers: getInternalHeaders(),
        });
        return response.data;
    }
    catch (error) {
        handleAiError(error, "Failed to resume PR review.");
    }
}
